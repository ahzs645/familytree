/**
 * Import & export — files coming in on one side, files going out on the other.
 * Whole-tree safety copies live on /backup and part of a tree on /subtree.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { Contact, Download, Link2, Undo2 } from 'lucide-react';
import { DEFAULT_GEDCOM_VERSION, GEDCOM_VERSIONS, downloadGedcom, downloadGedZip } from '../lib/gedcomExport.js';
import { downloadGraphvizDot } from '../lib/graphvizExport.js';
import { downloadBackup, downloadMFTPackage } from '../lib/backup.js';
import { listUndoableMerges, undoMerge } from '../lib/mergeImport.js';
import { contactPickerSupported, importContactEntries, pickContactsViaPicker, readContactsFile } from '../lib/contactImport.js';
import { getActivePrivacyPolicy } from '../lib/appPreferences.js';
import { listAllPersons } from '../lib/treeQuery.js';
import { formatDateTime, formatInteger } from '../lib/i18n.js';
import { cn } from '../lib/utils.js';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import { useActivePerson } from '../contexts/ActivePersonContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { ContactImportSheet } from '../components/ContactImportSheet.jsx';
import { ImportDropZone } from '../components/ImportDropZone.jsx';
import { useFileLock } from '../components/useFileLock.jsx';
import { Button } from '../components/ui/Button.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { SegmentedButtons } from '../components/ui/SegmentedButtons.jsx';
import { Select } from '../components/ui/Select.jsx';

/**
 * `privacy`: whether the format can leave out or shorten living people.
 * `lock`: whether it can be imported again, and so locked with a password.
 * `leavesOut`: for GEDCOM, what stays behind (see exportPage.gedcom.leavesOut).
 */
const FORMATS = [
  { id: 'ged', privacy: true, lock: true, download: downloadGedcom, leavesOut: ['pictures', 'app', 'places', 'sources'] },
  { id: 'gdz', privacy: true, lock: true, download: downloadGedZip, leavesOut: ['app', 'places', 'sources'] },
  { id: 'mftpkg', privacy: false, lock: true, download: downloadMFTPackage },
  { id: 'json', privacy: false, lock: true, download: downloadBackup },
  { id: 'dot', privacy: false, lock: false, download: downloadGraphvizDot },
];

const LIVING = {
  all: { hideLiving: false, hideLivingDetailsOnly: false },
  mask: { hideLiving: true, hideLivingDetailsOnly: true },
  omit: { hideLiving: true, hideLivingDetailsOnly: false },
};

/** Sections that moved to a page of their own; old links still name them here. */
const MOVED = {
  'full-backup': '/backup?focus=create-backup',
  'tree-picker': '/backup?focus=saved-trees',
  'subtree-actions': '/subtree',
};
const SECTION_ALIASES = {
  'gedcom-import': 'import',
  'merge-tree': 'import',
  'contacts-import': 'import',
  'undo-merge': 'import',
  'gedcom-export': 'export',
  mftpkg: 'export',
};

/** The token in a shared-tree link, or a bare token. Null when it is neither. */
export function shareTokenFrom(value) {
  const text = String(value || '').trim();
  return text.match(/^[A-Za-z0-9._-]{16,}$/)?.[0] || text.match(/\/view\/([^#/?]+)/)?.[1] || null;
}

export default function Export() {
  const { t, localization } = useTranslation();
  const { hasData, refresh } = useDatabaseStatus();
  const modal = useModal();
  const navigate = useNavigate();
  const { recordName: activePersonId } = useActivePerson();
  const [searchParams] = useSearchParams();
  const [format, setFormat] = useState('ged');
  const [version, setVersion] = useState(DEFAULT_GEDCOM_VERSION);
  const [living, setLiving] = useState(() => {
    const policy = getActivePrivacyPolicy();
    if (!policy.hideLivingPersons) return 'all';
    return policy.hideLivingDetailsOnly ? 'mask' : 'omit';
  });
  const lock = useFileLock();
  const [busy, setBusy] = useState(false);
  const [persons, setPersons] = useState([]);
  const [contacts, setContacts] = useState(null);
  const [lastMerge, setLastMerge] = useState(null);
  const contactsRef = useRef(null);
  const num = (value) => formatInteger(value, localization);

  const refreshMerges = useCallback(async () => setLastMerge((await listUndoableMerges())[0] || null), []);
  useEffect(() => { refreshMerges(); }, [refreshMerges]);

  const focus = searchParams.get('focus');
  useEffect(() => {
    if (focus) document.getElementById(SECTION_ALIASES[focus] || focus)?.scrollIntoView({ block: 'start' });
  }, [focus]);
  if (MOVED[focus]) return <Navigate to={MOVED[focus]} replace />;

  const run = async (work, failedKey) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      modal.toast(t(failedKey, { message: error?.message || String(error) }), { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const chosen = FORMATS.find((item) => item.id === format);
  const onExport = () => {
    if (chosen.lock && !lock.check()) return;
    run(async () => {
      await chosen.download({
        ...(chosen.privacy ? { ...LIVING[living], version } : {}),
        ...(chosen.lock ? { password: lock.password } : {}),
      });
      modal.toast(t('exportPage.downloaded'), { kind: 'success' });
    }, 'exportPage.failed');
  };

  const reviewContacts = (read) => run(async () => {
    const entries = await read();
    if (!entries.length) {
      modal.toast(t('exportPage.contacts.none'), { kind: 'error' });
      return;
    }
    setPersons(await listAllPersons());
    setContacts(entries);
  }, 'exportPage.status.contactsFailed');

  const onImportContacts = async (choices) => {
    const result = await importContactEntries(contacts, choices);
    setContacts(null);
    await refresh();
    modal.toast(t('exportPage.contacts.imported', { count: result.created, formatted: num(result.created) }), { kind: 'success' });
  };

  const onUndoMerge = async () => {
    if (!(await modal.confirm(t('exportPage.undo.confirm'), {
      title: t('exportPage.undo.title'), okLabel: t('exportPage.undo.action'), destructive: true,
    }))) return;
    run(async () => {
      const undone = await undoMerge(lastMerge.id);
      await refresh();
      await refreshMerges();
      if (!undone) {
        modal.toast(t('exportPage.undo.unavailable'), { kind: 'error' });
        return;
      }
      modal.toast(t('exportPage.undo.done', {
        restored: num(undone.restored), removed: num(undone.removed), reinstated: num(undone.reinstated),
      }), { kind: 'success' });
    }, 'exportPage.failed');
  };

  const onOpenShared = async () => {
    const link = await modal.prompt(t('exportPage.shared.prompt'), '', { title: t('exportPage.shared.title'), okLabel: t('common.open') });
    if (!link) return;
    const token = shareTokenFrom(link);
    if (token) navigate(`/view/${encodeURIComponent(token)}`);
    else modal.alert(t('exportPage.shared.invalid'), { title: t('exportPage.shared.title') });
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('exportPage.title')} />
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
        <div className="mx-auto grid max-w-5xl items-start gap-x-6 gap-y-8 lg:grid-cols-2">
          <section id="import">
            <h2 className="mb-2 text-base font-semibold">{t('common.import')}</h2>
            <ImportDropZone onImported={refreshMerges} />
            <ul className="mt-3 divide-y divide-border rounded-xl bg-card px-4">
              <Row
                icon={Contact}
                title={t('exportPage.contacts.title')}
                body={t('exportPage.contacts.body')}
              >
                <Button size="md" onClick={() => contactsRef.current?.click()} disabled={busy}>
                  {t('exportPage.contacts.choose')}
                </Button>
                {contactPickerSupported() ? (
                  <Button size="md" onClick={() => reviewContacts(pickContactsViaPicker)} disabled={busy}>
                    {t('exportPage.contacts.picker')}
                  </Button>
                ) : null}
                <input
                  ref={contactsRef}
                  type="file"
                  accept=".csv,text/csv,.vcf,.vcard,text/vcard,text/x-vcard"
                  className="hidden"
                  aria-label={t('exportPage.contacts.choose')}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) reviewContacts(() => readContactsFile(file));
                  }}
                />
              </Row>
              <Row icon={Link2} title={t('exportPage.shared.title')} body={t('exportPage.shared.body')}>
                <Button size="md" onClick={onOpenShared}>{t('exportPage.shared.open')}</Button>
              </Row>
              {lastMerge ? (
                <Row
                  icon={Undo2}
                  title={t('exportPage.undo.title')}
                  body={t('exportPage.undo.lastMerge', {
                    source: lastMerge.source || t('common.unknown'),
                    when: formatDateTime(lastMerge.importedAt, localization),
                    count: num(lastMerge.undoSize),
                  })}
                >
                  <Button size="md" onClick={onUndoMerge} disabled={busy}>{t('exportPage.undo.action')}</Button>
                </Row>
              ) : null}
            </ul>
          </section>

          <section id="export">
            <h2 className="mb-2 text-base font-semibold">{t('common.export')}</h2>
            <div className="rounded-xl bg-card p-4">
              <fieldset>
                <legend className="sr-only">{t('exportPage.format')}</legend>
                <div className="-mx-2">
                  {FORMATS.map(({ id }) => (
                    <label
                      key={id}
                      className={cn('flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-2 py-2', format === id ? 'bg-selected' : 'hover:bg-accent')}
                    >
                      <input
                        type="radio"
                        name="export-format"
                        value={id}
                        checked={format === id}
                        onChange={() => setFormat(id)}
                        className="mt-0.5 h-[18px] w-[18px] shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{t(`exportPage.formats.${id}.title`)}</span>
                        <span className="block text-sm text-muted-foreground">{t(`exportPage.formats.${id}.body`)}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {chosen.leavesOut ? (
                <div className="mt-4">
                  <span className="mb-1 block text-sm">{t('exportPage.gedcom.version')}</span>
                  <SegmentedButtons
                    value={version}
                    onChange={setVersion}
                    ariaLabel={t('exportPage.gedcom.version')}
                    options={GEDCOM_VERSIONS.map((id) => ({ value: id, label: id }))}
                  />
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t(version === '7.0' ? 'exportPage.gedcom.v70' : 'exportPage.gedcom.v551')}
                  </p>
                  <h3 className="mt-3 text-sm font-medium">{t('exportPage.gedcom.leavesOut.title')}</h3>
                  <ul className="mt-1 list-disc space-y-0.5 ps-5 text-sm text-muted-foreground">
                    {chosen.leavesOut.map((id) => <li key={id}>{t(`exportPage.gedcom.leavesOut.${id}`)}</li>)}
                  </ul>
                  <p className="mt-2 text-sm text-muted-foreground">{t('exportPage.gedcom.leavesOut.extras')}</p>
                </div>
              ) : null}
              {chosen.privacy ? (
                <label className="mt-4 block">
                  <span className="mb-1 block text-sm">{t('exportPage.living.label')}</span>
                  <Select
                    value={living}
                    onChange={setLiving}
                    ariaLabel={t('exportPage.living.label')}
                    options={['all', 'mask', 'omit'].map((id) => ({ value: id, label: t(`exportPage.living.${id}`) }))}
                  />
                </label>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">{t('exportPage.living.everyone')}</p>
              )}
              {chosen.lock ? lock.field : null}
              <Button variant="primary" size="md" className="mt-4 max-sm:w-full" onClick={onExport} disabled={busy || !hasData}>
                <Download size={16} aria-hidden="true" />
                {t('exportPage.download')}
              </Button>
              {hasData ? null : <p className="mt-2 text-sm text-muted-foreground">{t('exportPage.nothingOpen')}</p>}
            </div>
          </section>
        </div>
      </div>
      {contacts ? (
        <ContactImportSheet
          entries={contacts}
          persons={persons}
          initialAnchorId={activePersonId || ''}
          onImport={(choices) => onImportContacts(choices).catch((error) => {
            modal.toast(t('exportPage.status.contactsFailed', { message: error.message }), { kind: 'error' });
          })}
          onClose={() => setContacts(null)}
        />
      ) : null}
    </div>
  );
}

function Row({ icon: Icon, title, body, children }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
      <Icon size={18} aria-hidden="true" className="shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 basis-48">
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="text-sm text-muted-foreground">{body}</p>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </li>
  );
}
