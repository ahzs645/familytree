/**
 * Change log — what was changed in this tree, newest first. A row opens to the
 * individual fields. Covers both entries written here and ones imported from
 * MacFamilyTree (lib/changeLogQuery.js reads both shapes).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronDown, History, SearchX, Trash2 } from 'lucide-react';
import {
  authorOf,
  changeKindOf,
  entityTypeOf,
  getSubEntriesForEntry,
  listChangeLogEntries,
  loadChangeLogTargets,
  subEntryDescription,
  targetIdOf,
  targetLabelOf,
  timestampMillis,
} from '../lib/changeLogQuery.js';
import { PURGE_WINDOWS, purgeChangeLogForDeletedRecords, purgeChangeLogOlderThan } from '../lib/changeLog.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { deepLinkForRecord } from '../lib/deepLinks.js';
import { formatDateTime, formatInteger } from '../lib/i18n.js';
import { matchesSearchText } from '../lib/i18n.js';
import { recordTitle, recordTypeName } from '../lib/recordText.js';
import { cn } from '../lib/utils.js';
import { useModal } from '../contexts/ModalContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { FiltersMenu } from '../components/lists/FiltersMenu.jsx';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Input } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { Sheet } from '../components/ui/Sheet.jsx';
import { MenuItem, ToolbarOverflow } from '../components/ui/ToolbarOverflow.jsx';

const PAGE_SIZE = 100;
const RECORD_TYPES = ['Person', 'Family', 'PersonEvent', 'FamilyEvent', 'Place', 'Source'];
const KINDS = ['Add', 'Change', 'Delete'];
const KIND_CLASSES = {
  Add: 'text-success-text',
  Delete: 'text-destructive-text',
  ResolvedConflict: 'text-warning-text',
};

export default function ChangeLog() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const [rows, setRows] = useState(null);
  const [type, setType] = useState('');
  const [kind, setKind] = useState('');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE_SIZE);
  const [purging, setPurging] = useState(false);

  const load = useCallback(async () => {
    const entries = await listChangeLogEntries();
    const targets = await loadChangeLogTargets(entries);
    const people = new Map((await getAppDataClient().records.query('Person', { limit: 100000 })).records
      .map((person) => [person.recordName, person]));
    setRows(entries.map((entry) => {
      const id = targetIdOf(entry);
      const target = targets.get(id) || null;
      const recordType = entityTypeOf(entry) || target?.recordType || '';
      return {
        entry,
        id,
        recordType,
        kind: changeKindOf(entry),
        when: timestampMillis(entry),
        author: authorOf(entry),
        // Imported entries keep the name the record had, which is all that is
        // left of a deleted one. Our own summaries ("Created") are not names.
        name: recordTitle(target, { people, t }) || (entry.fields?.objectUniqueID ? targetLabelOf(entry) : ''),
        route: target ? deepLinkForRecord(target.recordType, target.recordName, target) : null,
      };
    }));
  }, [t]);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => (rows || []).filter((row) => (
    (!type || row.recordType === type)
    && (!kind || row.kind === kind)
    && (!query.trim() || matchesSearchText([
      row.name, row.author, row.id, row.entry.fields?.lineageBatch?.value, row.entry.fields?.sourceRecord?.value,
    ].filter(Boolean).join(' '), query, localization))
  )), [rows, type, kind, query, localization]);

  useEffect(() => { setShown(PAGE_SIZE); }, [type, kind, query]);

  const groups = useMemo(() => groupByDay(visible.slice(0, shown)), [visible, shown]);
  const num = (value) => formatInteger(value, localization);
  const filtered = Boolean(type || kind || query.trim());

  const summary = rows == null ? null : filtered
    ? t('lists.rowsOfTotal', { visible: num(visible.length), total: num(rows.length) })
    : t('changeLogPage.count', { count: rows.length, formatted: num(rows.length) });

  const purge = async (window) => {
    setPurging(false);
    const orphans = window === 'orphans';
    const message = orphans
      ? t('changeLogPage.purge.confirmDeleted')
      : t('changeLogPage.purge.confirmOlder', { period: t(`changeLogPage.purge.period.${window.id}`) });
    if (!(await modal.confirm(message, { title: t('changeLogPage.purge.title'), okLabel: t('common.delete'), destructive: true }))) return;
    const { removedEntries } = orphans ? await purgeChangeLogForDeletedRecords() : await purgeChangeLogOlderThan(window.ms);
    modal.toast(t('changeLogPage.purge.done', { count: removedEntries, formatted: num(removedEntries) }), { kind: 'success' });
    await load();
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('nav.changeLog')}
        summary={summary}
        actions={(
          <>
            <FiltersMenu activeCount={Number(Boolean(type)) + Number(Boolean(kind))}>
              <label>
                <span className="text-xs text-muted-foreground">{t('changeLogPage.recordType')}</span>
                <Select
                  value={type}
                  onChange={setType}
                  ariaLabel={t('changeLogPage.recordType')}
                  options={[{ value: '', label: t('common.all') }, ...RECORD_TYPES.map((id) => ({ value: id, label: recordTypeName(t, id) }))]}
                />
              </label>
              <label>
                <span className="text-xs text-muted-foreground">{t('changeLogPage.changeKind')}</span>
                <Select
                  value={kind}
                  onChange={setKind}
                  ariaLabel={t('changeLogPage.changeKind')}
                  options={[{ value: '', label: t('common.all') }, ...KINDS.map((id) => ({ value: id, label: t(`changeLogPage.kind.${id}`) }))]}
                />
              </label>
            </FiltersMenu>
            <ToolbarOverflow label={t('changeLogPage.more')}>
              {({ close }) => (
                <MenuItem icon={Trash2} onClick={() => { close(); setPurging(true); }}>
                  {t('changeLogPage.purge.open')}
                </MenuItem>
              )}
            </ToolbarOverflow>
          </>
        )}
      >
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('changeLogPage.search')}
          aria-label={t('changeLogPage.search')}
          className="min-w-0 max-w-sm flex-1"
        />
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 md:px-6">
        {rows == null ? <p className="py-8 text-sm text-muted-foreground">{t('common.loading')}</p> : null}
        {rows?.length === 0 ? (
          <EmptyState icon={History} title={t('changeLogPage.empty.title')} description={t('changeLogPage.empty.body')} />
        ) : null}
        {rows?.length > 0 && visible.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title={t('changeLogPage.empty.filteredTitle')}
            action={{ label: t('changeLogPage.empty.clear'), onClick: () => { setType(''); setKind(''); setQuery(''); } }}
          />
        ) : null}
        {groups.map((group) => (
          <section key={group.key} className="mb-5">
            <h3 className="mb-1.5 text-sm font-semibold">
              {group.when
                ? formatDateTime(group.when, localization, { dateStyle: 'full' })
                : t('changeLogPage.unknownDate')}
            </h3>
            <ul className="overflow-hidden rounded-xl bg-card">
              {group.rows.map((row) => (
                <ChangeRow key={row.entry.recordName} row={row} t={t} localization={localization} />
              ))}
            </ul>
          </section>
        ))}
        {visible.length > shown ? (
          <div className="flex justify-center">
            <Button size="md" onClick={() => setShown((count) => count + PAGE_SIZE)}>
              {t('changeLogPage.showMore', { shown: num(shown), total: num(visible.length) })}
            </Button>
          </div>
        ) : null}
      </div>

      {purging ? (
        <Sheet
          title={t('changeLogPage.purge.title')}
          subtitle={t('changeLogPage.purge.hint')}
          align="center"
          maxWidth="max-w-sm"
          bodyClassName="p-2"
          footer={<Button size="md" onClick={() => setPurging(false)}>{t('common.cancel')}</Button>}
        >
          {[...PURGE_WINDOWS].reverse().map((window) => (
            <MenuItem key={window.id} onClick={() => purge(window)}>
              {t('changeLogPage.purge.older', { period: t(`changeLogPage.purge.period.${window.id}`) })}
            </MenuItem>
          ))}
          <MenuItem onClick={() => purge('orphans')}>{t('changeLogPage.purge.deleted')}</MenuItem>
        </Sheet>
      ) : null}
    </div>
  );
}

function ChangeRow({ row, t, localization }) {
  const [open, setOpen] = useState(false);
  const [changes, setChanges] = useState(null);
  const name = row.name || t('changeLogPage.unnamed', { type: recordTypeName(t, row.recordType) });
  const meta = [
    row.name ? recordTypeName(t, row.recordType) : null,
    row.when ? formatDateTime(row.when, localization, { timeStyle: 'short' }) : null,
    row.author,
  ].filter(Boolean).join(' · ');

  const toggle = async () => {
    setOpen((value) => !value);
    if (!changes) {
      const list = await getSubEntriesForEntry(row.entry.recordName);
      setChanges(list.sort((a, b) => (a.fields?.changeDate?.value || 0) - (b.fields?.changeDate?.value || 0)));
    }
  };

  return (
    <li className="border-b border-border last:border-b-0">
      <div className="flex min-h-11 items-center gap-2 px-4 py-2">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">
            {row.route
              ? <Link to={row.route} className="hover:underline"><bdi>{name}</bdi></Link>
              : <bdi className="text-muted-foreground">{name}</bdi>}
          </div>
          <div className="truncate text-xs text-muted-foreground">
            {row.kind ? (
              <span className={cn('font-medium', KIND_CLASSES[row.kind])}>{t(`changeLogPage.kind.${row.kind}`)} · </span>
            ) : null}
            {meta}
            {row.route ? null : ` · ${t('changeLogPage.recordMissing')}`}
          </div>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-expanded={open}
          aria-label={t('changeLogPage.toggleDetails', { name })}
          onClick={toggle}
        >
          <ChevronDown size={16} aria-hidden="true" className={cn('transition-transform', open && 'rotate-180')} />
        </Button>
      </div>
      {open && changes ? (
        <ul className="space-y-1 px-4 pb-3 text-sm">
          {changes.length === 0 ? (
            <li className="text-muted-foreground">{t('changeLogPage.noDetails')}</li>
          ) : changes.map((change) => (
            <li key={change.recordName} className="break-words" dir="auto">
              {subEntryDescription(change, row.recordType, t)}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function groupByDay(rows) {
  const groups = [];
  for (const row of rows) {
    const date = row.when ? new Date(row.when) : null;
    const key = date ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}` : 'unknown';
    if (groups.at(-1)?.key !== key) groups.push({ key, when: row.when, rows: [] });
    groups.at(-1).rows.push(row);
  }
  return groups;
}
