import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Plus, Users } from 'lucide-react';
import { ConfigurableListTable } from '../components/lists/ConfigurableListTable.jsx';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { SORT_PROFILES, useSortProfile } from '../components/lists/useSortProfile.js';
import { BulkLabelMenu } from '../components/lists/BulkLabelMenu.jsx';
import { Button } from '../components/ui/Button.jsx';
import { BdiText } from '../components/BdiText.jsx';
import { deleteRecordsWithLog } from '../lib/bulkActions.js';
import { downloadRowsAsCsv } from '../lib/listExport.js';
import { loadMarriageRows } from '../lib/listData.js';
import { dateSortValue, decadeDescriptor, initialDescriptor } from '../lib/listGrouping.js';
import { formatInteger, formatList } from '../lib/i18n.js';
import { createRecordEnvelope, createWithChangeLog } from '../lib/recordWrite.js';
import { useModal } from '../contexts/ModalContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { localizeNoName } from '../lib/personDisplayName.js';
import { isNoName } from '../lib/noName.js';

/** A partner's name to sort and group by: nothing, when no name is recorded. */
export function partnerSortName(name) {
  return isNoName(name) ? '' : name;
}

/** Both partners as one line, in whatever part is known. */
export function partnersLabel(row, t) {
  const names = [row.partner1Name, row.partner2Name].filter(Boolean).map((name) => localizeNoName(name));
  return names.length ? formatList(names) : t('families.partnersUnknown');
}

/** The columns the Families and Marriages tables share. */
export function partnerColumn(key, idKey, label, t) {
  return {
    key,
    label,
    alwaysVisible: key === 'partner1Name',
    sortValue: (row) => partnerSortName(row[key]),
    exportValue: (row) => (row[idKey] ? localizeNoName(row[key]) : ''),
    render: (row) => row[idKey]
      ? <Link to={`/person/${row[idKey]}`} className="text-interactive hover:underline"><BdiText>{localizeNoName(row[key])}</BdiText></Link>
      : <span className="text-muted-foreground">{t('families.unknown')}</span>,
  };
}

export function marriageDateColumn(t) {
  return {
    key: 'marriageDate',
    label: t('families.marriageDate'),
    sortValue: (row) => dateSortValue(row.marriageDate),
    exportValue: (row) => row.marriageDate || '',
    render: (row) => row.formattedMarriageDate || <span className="text-muted-foreground">{t('families.noDate')}</span>,
  };
}

export function marriageDecadeGroup(t) {
  return {
    key: 'marriageDecade',
    label: t('lists.groups.marriageDecade'),
    getGroup: (row) => {
      const decade = decadeDescriptor(row.marriageDate);
      return decade
        ? { key: decade.key, label: t('lists.groups.decade', { year: decade.year }) }
        : { key: 'unknown', label: t('lists.groups.unknownDate') };
    },
  };
}

export default function Families() {
  const { t } = useTranslation();
  const modal = useModal();
  const navigate = useNavigate();
  const [rows, setRows] = useState(null);
  const sortProfile = useSortProfile('families', SORT_PROFILES.Families, 'partner1Name');

  // Create an empty Family and open it in the editor. Families otherwise only
  // came into existence as a side effect of linking spouses/children, leaving
  // no way to start one from this list. The editor lets the user set the
  // partners and children from there.
  const newFamily = useCallback(async () => {
    const record = createRecordEnvelope('Family', 'family');
    await createWithChangeLog(record);
    navigate(`/family/${record.recordName}?new=1`);
  }, [navigate]);

  const reload = useCallback(async () => setRows(await loadMarriageRows()), []);

  useEffect(() => {
    let cancelled = false;
    loadMarriageRows().then((next) => { if (!cancelled) setRows(next); });
    return () => { cancelled = true; };
  }, []);

  const childrenLabel = useCallback(
    (count) => t('families.childrenCount', { count, shown: formatInteger(count) }),
    [t],
  );

  const columns = useMemo(() => [
    partnerColumn('partner1Name', 'partner1Id', t('families.partner1'), t),
    partnerColumn('partner2Name', 'partner2Id', t('families.partner2'), t),
    marriageDateColumn(t),
    {
      key: 'childrenCount',
      label: t('families.children'),
      exportValue: (row) => row.childrenCount,
      render: (row) => (row.childrenCount ? formatInteger(row.childrenCount) : <span className="text-muted-foreground">—</span>),
    },
    {
      key: 'family',
      label: t('families.family'),
      sortable: false,
      export: false,
      render: (row) => <Link to={`/family/${row.id}`} className="text-interactive hover:underline">{t('families.openFamily')}</Link>,
    },
    { key: 'bookmarked', label: t('lists.columnLabels.bookmarked'), defaultVisible: false, sortValue: (row) => !!row.family?.fields?.isBookmarked?.value, exportValue: (row) => !!row.family?.fields?.isBookmarked?.value },
    { key: 'private', label: t('lists.columnLabels.private'), defaultVisible: false, sortValue: (row) => !!row.family?.fields?.isPrivate?.value, exportValue: (row) => !!row.family?.fields?.isPrivate?.value },
    { key: 'id', label: t('families.familyId'), defaultVisible: false },
  ], [t]);

  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    marriageDecadeGroup(t),
    {
      key: 'partnerInitial',
      label: t('lists.groups.partnerInitial'),
      getGroup: (row) => initialDescriptor(partnerSortName(row.partner1Name) || partnerSortName(row.partner2Name)) || t('lists.unknownGroup'),
    },
  ], [t]);

  const scoped = useScopedRows(rows || [], {
    entityType: 'Family',
    rowIds: (row) => row.id,
  });

  const bulkDelete = useCallback(async (ids, clear) => {
    if (!ids.length) return;
    if (!(await modal.confirm(t('lists.deleteConfirm', { count: ids.length }), { title: t('lists.deleteTitle'), okLabel: t('lists.deleteOk'), destructive: true }))) return;
    await deleteRecordsWithLog(ids, 'Family');
    clear();
    await reload();
  }, [modal, reload, t]);

  const renderBulkActions = useCallback((ids, clear) => (
    <>
      <BulkLabelMenu selectedIds={ids} recordType="Family" onAssigned={clear} />
      <Button variant="ghost" onClick={() => downloadRowsAsCsv('families-selected', (rows || []).filter((row) => ids.includes(row.id)), columns)}>
        {t('lists.exportSelected')}
      </Button>
      <Button variant="destructiveOutline" onClick={() => bulkDelete(ids, clear)}>{t('common.delete')}</Button>
    </>
  ), [bulkDelete, columns, rows, t]);

  if (!rows) return <div className="p-10 text-muted-foreground">{t('families.loading')}</div>;

  const createAction = { label: t('families.newFamily'), icon: Plus, onClick: newFamily };

  return (
    <ConfigurableListTable
      listId="families"
      title={t('families.title')}
      total={rows.length}
      rows={scoped.rows}
      columns={columns}
      sortProfile={sortProfile}
      groupOptions={groupOptions}
      filters={<ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} label={t('families.familyScope')} />}
      filterCount={scoped.scopeId ? 1 : 0}
      onResetFilters={() => scoped.setScopeId('')}
      primaryAction={createAction}
      searchPlaceholder={t('families.searchPlaceholder')}
      emptyIcon={Users}
      emptyTitle={t('families.emptyTitle')}
      emptyHint={t('families.emptyHint')}
      emptyAction={createAction}
      rowHref={(row) => `/family/${row.id}`}
      rowTitle={(row) => partnersLabel(row, t)}
      rowSummary={(row) => [
        row.formattedMarriageDate ? t('families.marriedOn', { date: row.formattedMarriageDate }) : '',
        row.childrenCount ? childrenLabel(row.childrenCount) : '',
      ]}
      selectable
      renderBulkActions={renderBulkActions}
    />
  );
}
