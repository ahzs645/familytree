/**
 * Part of the tree — tick the people, then save them as a file, take them out
 * of this tree, or both. Counterpart of MacFamilyTree's Slice sheet.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Download, Scissors, SearchX, Trash2, UserPlus, Users } from 'lucide-react';
import { listAllPersons } from '../lib/treeQuery.js';
import { exportPeopleBackup, removePeople } from '../lib/subtree.js';
import { exportFileBaseName, takeBackupSnapshot } from '../lib/backup.js';
import { compareStrings, formatInteger, matchesSearchText } from '../lib/i18n.js';
import { localizeNoName } from '../lib/personDisplayName.js';
import { isNoName } from '../lib/noName.js';
import { lifeSpanLabel } from '../models/index.js';
import { getActiveTreeName } from '../lib/treeLibrary.js';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { RelativesSelectionSheet } from '../components/editors/RelativesSelectionSheet.jsx';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Input } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { SegmentedButtons } from '../components/ui/SegmentedButtons.jsx';
import { MenuItem, ToolbarOverflow } from '../components/ui/ToolbarOverflow.jsx';

function downloadJson(filename, payload) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 200);
}

export default function SubtreeWizard() {
  const modal = useModal();
  const { refresh } = useDatabaseStatus();
  const { t, localization } = useTranslation();
  const [persons, setPersons] = useState(null);
  const [chosen, setChosen] = useState(() => new Set());
  const [query, setQuery] = useState('');
  const [view, setView] = useState('all');
  const [busy, setBusy] = useState(false);
  const [relativesOpen, setRelativesOpen] = useState(false);
  const num = (value) => formatInteger(value, localization);
  const people = (count) => t('subtreePage.people', { count, formatted: num(count) });

  useEffect(() => { listAllPersons().then(setPersons); }, []);

  const sorted = useMemo(() => (persons || [])
    .map((person) => ({ ...person, label: localizeNoName(person.fullName) }))
    .sort((a, b) => isNoName(a.fullName) - isNoName(b.fullName) || compareStrings(a.label, b.label, localization)), [persons, localization]);
  const visible = sorted.filter((person) => (
    (view === 'all' || chosen.has(person.recordName))
    && (!query.trim() || matchesSearchText(person.label, query, localization))
  ));

  const toggle = (id) => setChosen((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const run = async (work) => {
    setBusy(true);
    try {
      modal.toast(await work(), { kind: 'success' });
    } catch (error) {
      modal.toast(t('subtreePage.failed', { message: error?.message || String(error) }), { kind: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const name = exportFileBaseName({ treeName: (await getActiveTreeName()) || '' });
    downloadJson(`${name}-${t('subtreePage.fileSuffix')}.json`, await exportPeopleBackup([...chosen]));
  };

  const remove = async () => {
    // Kept on the Backup page, so this can be taken back.
    await takeBackupSnapshot({ reason: 'before-remove' });
    const removed = await removePeople([...chosen]);
    setChosen(new Set());
    setView('all');
    setPersons(await listAllPersons());
    await refresh();
    return removed;
  };

  const onSave = () => run(async () => {
    await save();
    return t('subtreePage.saved', { people: people(chosen.size) });
  });

  const confirmRemove = (message, title) => modal.confirm(message, { title, okLabel: t('common.remove'), destructive: true });

  const onRemove = async () => {
    if (!(await confirmRemove(t('subtreePage.removeConfirm', { people: people(chosen.size) }), t('subtreePage.removeTitle')))) return;
    run(async () => t('subtreePage.removed', { people: people(await remove()) }));
  };

  const onSaveAndRemove = async () => {
    if (!(await confirmRemove(t('subtreePage.sliceConfirm', { people: people(chosen.size) }), t('subtreePage.slice')))) return;
    run(async () => {
      await save();
      return t('subtreePage.removed', { people: people(await remove()) });
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title={t('nav.subtree')}
        summary={persons ? t('subtreePage.chosen', { chosen: num(chosen.size), total: num(persons.length) }) : null}
        actions={(
          <>
            <Button variant="primary" size="md" onClick={onSave} disabled={busy || chosen.size === 0}>
              <Download size={16} aria-hidden="true" />
              {t('subtreePage.save')}
            </Button>
            <ToolbarOverflow label={t('changeLogPage.more')} size="md">
              {({ close }) => (
                <>
                  <MenuItem icon={Scissors} disabled={busy || chosen.size === 0} onClick={() => { close(); onSaveAndRemove(); }}>
                    {t('subtreePage.slice')}
                  </MenuItem>
                  <MenuItem icon={Trash2} disabled={busy || chosen.size === 0} onClick={() => { close(); onRemove(); }}>
                    {t('subtreePage.remove')}
                  </MenuItem>
                </>
              )}
            </ToolbarOverflow>
          </>
        )}
      >
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('subtreePage.search')}
          aria-label={t('subtreePage.search')}
          className="min-w-0 max-w-sm flex-1"
        />
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2 px-4 pb-3 md:px-6">
        <SegmentedButtons
          value={view}
          onChange={setView}
          ariaLabel={t('subtreePage.show')}
          options={[
            { value: 'all', label: t('subtreePage.everyone') },
            { value: 'chosen', label: t('subtreePage.chosenOnly') },
          ]}
        />
        <Button size="md" onClick={() => setRelativesOpen(true)}>
          <UserPlus size={16} aria-hidden="true" />
          {t('subtreePage.addRelatives')}
        </Button>
        {chosen.size ? <Button variant="ghost" size="md" onClick={() => setChosen(new Set())}>{t('common.clear')}</Button> : null}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 md:px-6">
        {persons && visible.length === 0 ? (
          view === 'chosen' && !query.trim() ? (
            <EmptyState
              icon={Users}
              title={t('subtreePage.empty.title')}
              description={t('subtreePage.empty.body')}
              action={{ label: t('subtreePage.addRelatives'), onClick: () => setRelativesOpen(true) }}
            />
          ) : (
            <EmptyState icon={SearchX} title={t('subtreePage.noMatch')} action={{ label: t('common.clear'), onClick: () => setQuery('') }} />
          )
        ) : (
          <ul className="overflow-hidden rounded-xl bg-card">
            {visible.map((person) => (
              <li key={person.recordName} className="border-b border-border last:border-b-0 [content-visibility:auto] [contain-intrinsic-size:auto_44px]">
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-1.5 text-sm hover:bg-accent">
                  <input
                    type="checkbox"
                    className="h-[18px] w-[18px] shrink-0"
                    checked={chosen.has(person.recordName)}
                    onChange={() => toggle(person.recordName)}
                  />
                  <span className="min-w-0 flex-1 truncate"><bdi>{person.label}</bdi></span>
                  <span className="shrink-0 text-xs text-muted-foreground">{lifeSpanLabel(person)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      <RelativesSelectionSheet
        open={relativesOpen}
        onClose={() => setRelativesOpen(false)}
        persons={sorted}
        initialPersonId={[...chosen][0] || ''}
        onApply={(ids) => setChosen((current) => new Set([...current, ...ids]))}
      />
    </div>
  );
}
