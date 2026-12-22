/**
 * Search and replace: change the same text in one detail of many records.
 * Nothing changes before the list of changes has been shown.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Undo2 } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { getAppDataClient } from '../../lib/data/AppDataClient.js';
import { useRecords } from '../../lib/data/useRecords.js';
import { formatInteger } from '../../lib/i18n.js';
import { recordTitle } from '../../lib/recordText.js';
import { ENTITY_TYPES } from '../../lib/search.js';
import { hasText, isFilledIn } from '../../lib/searchQuery.js';
import { applySearchReplace, previewSearchReplace, replaceableFields, undoLastSearchReplace } from '../../lib/searchReplace.js';
import { PaneCard, PaneField, PaneGrid } from '../editors/RecordPane.jsx';
import { Button } from '../ui/Button.jsx';
import { Disclosure } from '../ui/Disclosure.jsx';
import { Input } from '../ui/Input.jsx';
import { PageHeader } from '../ui/PageHeader.jsx';
import { Select } from '../ui/Select.jsx';
import { FieldConditions } from './SearchConditions.jsx';

const UNDO_KEY = 'lastSearchReplaceUndo';
const ROWS_SHOWN = 50;

/**
 * Text someone wrote. Copies the app derives from other fields (`cached_…`)
 * would only drift from them, and codes such as gender or an event's type are
 * not text.
 */
function writtenFields(entityType) {
  return replaceableFields(entityType).filter((field) => (
    (field.type === 'text' || field.type === 'date')
    && !field.id.startsWith('cached_')
    && !['eventType', 'conclusionType', 'geonameID', 'infoKey'].includes(field.id)
  ));
}

const KINDS = ENTITY_TYPES.map(({ id }) => id).filter((id) => writtenFields(id).length);
const EMPTY = { findText: '', replacementText: '', matchCase: false, wholeField: false, filters: [], textQuery: '' };

export function ReplaceApp() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const [form, setForm] = useState({ ...EMPTY, entityType: KINDS[0], fieldName: writtenFields(KINDS[0])[0].id });
  const [preview, setPreview] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const { records } = useRecords(form.entityType);
  const byId = useMemo(() => new Map(records.map((record) => [record.recordName, record])), [records]);

  useEffect(() => { getAppDataClient().meta.get(UNDO_KEY).then((last) => setCanUndo(Boolean(last?.records?.length))); }, []);

  // A list of changes belongs to the form as it was; any edit makes it stale.
  const set = (patch) => {
    setForm((current) => ({ ...current, ...patch }));
    setPreview(null);
    setStatus('');
  };
  const run = async (action) => {
    setBusy(true);
    setStatus('');
    try {
      await action();
    } catch (error) {
      console.error('Search and replace failed', error);
      setStatus(t('search.replace.failed'));
    } finally {
      setBusy(false);
    }
  };

  const showChanges = (event) => {
    event.preventDefault();
    run(async () => {
      const text = form.textQuery.trim();
      const found = await previewSearchReplace({ ...form, textQuery: '', filters: form.filters.filter(isFilledIn) });
      const changes = text ? found.changes.filter((change) => hasText(byId.get(change.recordName), text)) : found.changes;
      setPreview({ ...found, changes, total: changes.length });
    });
  };
  const apply = async () => {
    const count = preview.total;
    if (!(await modal.confirm(t('search.replace.confirm', { count, total: number(count) }), { title: t('nav.searchAndReplace'), okLabel: t('search.replace.action') }))) return;
    run(async () => {
      const { changed } = await applySearchReplace(preview);
      setPreview(null);
      setCanUndo(true);
      setStatus(t('search.replace.done', { count: changed, total: number(changed) }));
    });
  };
  const undo = () => run(async () => {
    const { restored } = await undoLastSearchReplace();
    setPreview(null);
    setCanUndo(false);
    setStatus(t('search.replace.undone', { count: restored, total: number(restored) }));
  });

  const number = (value) => formatInteger(value, localization);
  const check = (key, label) => (
    <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm max-md:min-h-11">
      <input type="checkbox" checked={form[key]} onChange={(event) => set({ [key]: event.target.checked })} />{label}
    </label>
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('nav.searchAndReplace')}
        actions={canUndo ? (
          <Button size="md" onClick={undo} disabled={busy} className="max-md:min-h-11"><Undo2 size={16} aria-hidden="true" />{t('search.replace.undo')}</Button>
        ) : null}
      />
      <div className="min-h-0 flex-1 overflow-auto">
        <form onSubmit={showChanges} className="flex max-w-3xl flex-col gap-4 px-4 pb-8 pt-1 md:px-6">
          <PaneCard>
            <PaneGrid>
              <PaneField label={t('search.replace.in')}>
                <Select
                  className="w-full"
                  ariaLabel={t('search.replace.in')}
                  value={form.entityType}
                  onChange={(entityType) => set({ entityType, fieldName: writtenFields(entityType)[0].id, filters: [] })}
                  options={KINDS.map((id) => ({ value: id, label: t(`search.entityType.${id}`) }))}
                />
              </PaneField>
              <PaneField label={t('search.detail')}>
                <Select
                  className="w-full"
                  ariaLabel={t('search.detail')}
                  value={form.fieldName}
                  onChange={(fieldName) => set({ fieldName })}
                  options={writtenFields(form.entityType).map(({ id }) => ({ value: id, label: t(`search.fields.${id}`) }))}
                />
              </PaneField>
              <PaneField label={t('search.replace.find')}>
                <Input dir="auto" value={form.findText} onChange={(event) => set({ findText: event.target.value })} />
              </PaneField>
              <PaneField label={t('search.replace.with')}>
                <Input dir="auto" value={form.replacementText} onChange={(event) => set({ replacementText: event.target.value })} />
              </PaneField>
            </PaneGrid>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
              {check('matchCase', t('search.replace.matchCase'))}
              {check('wholeField', t('search.replace.wholeField'))}
            </div>
            <Button type="submit" variant={preview?.total ? 'secondary' : 'primary'} size="md" className="self-start max-md:min-h-11" disabled={busy || !form.findText}>
              {t('search.replace.preview')}
            </Button>
          </PaneCard>

          {status ? <p role="status" className="text-sm">{status}</p> : null}

          {preview ? (
            <PaneCard title={preview.total ? t('search.replace.count', { count: preview.total, total: number(preview.total) }) : t('search.nothingFound')}>
              {preview.total ? (
                <>
                  <Button variant="primary" size="md" className="self-start max-md:min-h-11" disabled={busy} onClick={apply}>
                    {t('search.replace.apply', { count: preview.total, total: number(preview.total) })}
                  </Button>
                  <ul className="flex flex-col gap-3">
                    {preview.changes.slice(0, ROWS_SHOWN).map((change) => (
                      <li key={change.recordName} className="text-sm">
                        <span className="block truncate text-xs text-muted-foreground"><bdi>{recordTitle(byId.get(change.recordName), { t }) || t('recordPane.unnamed')}</bdi></span>
                        <span className="flex flex-wrap items-center gap-x-2">
                          <bdi className="text-muted-foreground line-through">{String(change.before)}</bdi>
                          <ArrowRight size={14} aria-hidden="true" className="shrink-0 text-muted-foreground rtl:rotate-180" />
                          <bdi className="font-medium">{String(change.after) || t('search.replace.empty')}</bdi>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {preview.total > ROWS_SHOWN ? (
                    <p className="text-sm text-muted-foreground">{t('search.replace.andMore', { count: preview.total - ROWS_SHOWN, total: number(preview.total - ROWS_SHOWN) })}</p>
                  ) : null}
                </>
              ) : <p className="text-sm text-muted-foreground">{t('search.replace.nothingHint')}</p>}
            </PaneCard>
          ) : null}

          <Disclosure title={t('search.replace.only')}>
            <div className="flex flex-col gap-4">
              <PaneField label={t('search.placeholder')}>
                <Input dir="auto" value={form.textQuery} onChange={(event) => set({ textQuery: event.target.value })} />
              </PaneField>
              <FieldConditions entityType={form.entityType} filters={form.filters} onChange={(filters) => set({ filters })} />
            </div>
          </Disclosure>
        </form>
      </div>
    </div>
  );
}
