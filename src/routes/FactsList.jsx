import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { FileText } from 'lucide-react';
import { ConfigurableListTable } from '../components/lists/ConfigurableListTable.jsx';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { FilterField, FilterSelect } from '../components/lists/listFilterFields.jsx';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { useSortProfile } from '../components/lists/useSortProfile.js';
import { BdiText } from '../components/BdiText.jsx';
import { Input } from '../components/ui/Input.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { compareStrings } from '../lib/i18n.js';
import { loadFactRows } from '../lib/listData.js';
import { dateSortValue, yearFromListDate } from '../lib/listGrouping.js';
import { localizeNoName } from '../lib/personDisplayName.js';

export default function FactsList() {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null);
  const [typeFilter, setTypeFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const sortOptions = useMemo(() => [
    { key: 'personName', labelText: t('factsList.person') },
    { key: 'factTypeLabel', labelText: t('factsList.fact') },
    { key: 'date', labelText: t('factsList.date') },
    { key: 'value', labelText: t('factsList.value') },
  ], [t]);
  const sortProfile = useSortProfile('facts', sortOptions, 'personName');

  // `t` changes with the language, and the type names in the rows with it.
  useEffect(() => {
    let cancelled = false;
    loadFactRows().then((next) => { if (!cancelled) setRows(next); });
    return () => { cancelled = true; };
  }, [t]);

  const typeOptions = useMemo(() => {
    const byType = new Map();
    for (const row of rows || []) {
      if (row.factType) byType.set(row.factType, row.factTypeLabel || row.factType);
    }
    return [
      { value: '', label: t('factsList.allTypes') },
      ...[...byType.entries()]
        .map(([value, label]) => ({ value, label }))
        .sort((a, b) => compareStrings(a.label, b.label)),
    ];
  }, [rows, t]);
  const filteredRows = useMemo(() => {
    const date = dateFilter.trim().toLowerCase();
    return (rows || []).filter((row) => {
      if (typeFilter && row.factType !== typeFilter) return false;
      return !date || `${row.date} ${row.formattedDate}`.toLowerCase().includes(date);
    });
  }, [rows, typeFilter, dateFilter]);
  const scoped = useScopedRows(filteredRows, {
    entityType: 'Person',
    rowIds: (row) => row.personId,
  });

  const columns = useMemo(() => [
    {
      key: 'personName',
      label: t('factsList.person'),
      alwaysVisible: true,
      exportValue: (row) => (row.personId ? localizeNoName(row.personName) : ''),
      render: (row) => row.personId
        ? <Link to={`/person/${row.personId}`} className="text-interactive hover:underline"><BdiText>{localizeNoName(row.personName)}</BdiText></Link>
        : <span className="text-muted-foreground">{t('factsList.noLinkedPerson')}</span>,
    },
    { key: 'factTypeLabel', label: t('factsList.fact') },
    {
      key: 'value',
      label: t('factsList.value'),
      render: (row) => row.value ? <BdiText>{row.value}</BdiText> : <span className="text-muted-foreground">{t('factsList.noValue')}</span>,
    },
    {
      key: 'date',
      label: t('factsList.date'),
      sortValue: (row) => dateSortValue(row.date),
      exportValue: (row) => row.date || '',
      render: (row) => row.formattedDate || <span className="text-muted-foreground">{t('factsList.noDate')}</span>,
    },
  ], [t]);
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    { key: 'factType', label: t('factsList.fact'), getGroup: (row) => ({ key: row.factType, label: row.factTypeLabel || row.factType }) },
    { key: 'person', label: t('factsList.person'), getGroup: (row) => ({ key: row.personId, label: row.personId ? localizeNoName(row.personName) : t('factsList.noLinkedPerson') }) },
    { key: 'year', label: t('lists.groups.year'), getGroup: (row) => String(yearFromListDate(row.date) || t('lists.groups.unknownDate')) },
  ], [t]);

  if (!rows) return <div className="p-10 text-muted-foreground">{t('factsList.loading')}</div>;

  const resetFilters = () => {
    setTypeFilter('');
    setDateFilter('');
    scoped.setScopeId('');
  };

  return (
    <ConfigurableListTable
      listId="facts"
      title={t('factsList.title')}
      total={rows.length}
      rows={scoped.rows}
      columns={columns}
      initialSortKey="personName"
      sortProfile={sortProfile}
      groupOptions={groupOptions}
      searchPlaceholder={t('factsList.searchPlaceholder')}
      filters={(
        <>
          <FilterSelect label={t('factsList.factType')} value={typeFilter} onChange={setTypeFilter} options={typeOptions} />
          <ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} label={t('factsList.personScope')} />
          <FilterField label={t('factsList.dateContains')}>
            <Input value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} placeholder={t('factsList.datePlaceholder')} aria-label={t('factsList.dateContains')} />
          </FilterField>
        </>
      )}
      filterCount={[typeFilter, dateFilter.trim(), scoped.scopeId].filter(Boolean).length}
      onResetFilters={resetFilters}
      emptyIcon={FileText}
      emptyTitle={t('factsList.emptyTitle')}
      emptyHint={t('factsList.emptyHint')}
      rowHref={(row) => (row.personId ? `/person/${row.personId}` : null)}
      rowTitle={(row) => [row.factTypeLabel, row.value].filter(Boolean).join(': ')}
      rowSummary={(row) => [row.personId ? localizeNoName(row.personName) : t('factsList.noLinkedPerson'), row.formattedDate]}
    />
  );
}
