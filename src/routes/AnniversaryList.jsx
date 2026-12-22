import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CalendarHeart } from 'lucide-react';
import { ConfigurableListTable } from '../components/lists/ConfigurableListTable.jsx';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { FilterSelect } from '../components/lists/listFilterFields.jsx';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { useSortProfile } from '../components/lists/useSortProfile.js';
import { BdiText } from '../components/BdiText.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { formatInteger } from '../lib/i18n.js';
import { loadAnniversaryRows } from '../lib/listData.js';
import { eventTypeLabel } from '../lib/catalogs.js';
import { localizeNoName } from '../lib/personDisplayName.js';

const MONTH_VALUES = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
const DAY_VALUES = Array.from({ length: 31 }, (_, index) => String(index + 1));

/** How far off a month and day is from `today`, wrapping at New Year. */
export function daysUntil(row, today = new Date()) {
  const ordinal = (month, day) => (month - 1) * 31 + day;
  return (ordinal(row.month, row.day) - ordinal(today.getMonth() + 1, today.getDate()) + 372) % 372;
}

export default function AnniversaryList() {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null);
  const [typeFilter, setTypeFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [dayFilter, setDayFilter] = useState('');
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const sortOptions = useMemo(() => [
    { key: 'upcoming', labelText: t('sortProfiles.upcoming') },
    { key: 'monthDay', labelText: t('anniversaryList.monthDay') },
    { key: 'type', labelText: t('anniversaryList.type') },
    { key: 'personName', labelText: t('anniversaryList.person') },
    { key: 'year', labelText: t('anniversaryList.year') },
  ], [t]);
  // January first says nothing in July; what is coming up does.
  const sortProfile = useSortProfile('anniversaries-v2', sortOptions, 'upcoming');

  useEffect(() => {
    let cancelled = false;
    loadAnniversaryRows().then((next) => { if (!cancelled) setRows(next); });
    return () => { cancelled = true; };
  }, [t]);

  const filteredRows = useMemo(() => (rows || []).filter((row) => {
    if (typeFilter && row.type !== typeFilter) return false;
    if (monthFilter && row.month !== Number(monthFilter)) return false;
    if (dayFilter && row.day !== Number(dayFilter)) return false;
    return true;
  }), [rows, typeFilter, monthFilter, dayFilter]);
  const scoped = useScopedRows(filteredRows, {
    entityType: 'Person',
    rowIds: (row) => row.personId,
  });

  const columns = useMemo(() => {
    const yearText = (row) => (row.year ? String(row.year) : t('anniversaryList.unknownYear'));
    const yearsText = (row) => {
      const count = row.year ? currentYear - row.year : 0;
      return count > 0 ? t('anniversaryList.yearsAgoValue', { count, shown: formatInteger(count) }) : '';
    };
    return [
      {
        key: 'personName',
        label: t('anniversaryList.person'),
        alwaysVisible: true,
        exportValue: (row) => localizeNoName(row.personName),
        render: (row) => <Link to={`/person/${row.personId}`} className="text-interactive hover:underline"><BdiText>{localizeNoName(row.personName)}</BdiText></Link>,
      },
      { key: 'type', label: t('anniversaryList.type'), sortValue: (row) => eventTypeLabel(row.type), exportValue: (row) => eventTypeLabel(row.type), render: (row) => eventTypeLabel(row.type) },
      { key: 'monthDay', label: t('anniversaryList.monthDay'), render: (row) => row.monthDayLabel },
      { key: 'year', label: t('anniversaryList.year'), sortValue: (row) => row.year, exportValue: (row) => row.year || '', render: yearText },
      {
        key: 'yearsAgo',
        label: t('anniversaryList.yearsAgo'),
        sortValue: (row) => (row.year ? currentYear - row.year : null),
        render: yearsText,
      },
    ];
  }, [t, currentYear]);
  const upcomingColumn = useMemo(() => {
    const today = new Date();
    return [{ key: 'upcoming', label: '', export: false, search: false, sortValue: (row) => daysUntil(row, today) }];
  }, []);
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    { key: 'type', label: t('anniversaryList.type'), getGroup: (row) => ({ key: row.type, label: eventTypeLabel(row.type) }) },
    { key: 'month', label: t('anniversaryList.month'), getGroup: (row) => ({ key: String(row.month), label: t(`anniversaryList.months.${row.month}`) }) },
    { key: 'year', label: t('anniversaryList.year'), getGroup: (row) => (row.year ? String(row.year) : t('anniversaryList.unknownYear')) },
  ], [t]);

  if (!rows) return <div className="p-10 text-muted-foreground">{t('anniversaryList.loading')}</div>;

  const resetFilters = () => {
    setTypeFilter('');
    setMonthFilter('');
    setDayFilter('');
    scoped.setScopeId('');
  };

  return (
    <ConfigurableListTable
      listId="anniversaries"
      title={t('anniversaryList.title')}
      total={rows.length}
      rows={scoped.rows}
      columns={columns}
      sortOnlyColumns={upcomingColumn}
      sortProfile={sortProfile}
      groupOptions={groupOptions}
      searchPlaceholder={t('anniversaryList.searchPlaceholder')}
      filters={(
        <>
          <FilterSelect
            label={t('anniversaryList.filterType')}
            value={typeFilter}
            onChange={setTypeFilter}
            options={[
              { value: '', label: t('anniversaryList.birthAndDeath') },
              { value: 'Birth', label: t('anniversaryList.birth') },
              { value: 'Death', label: t('anniversaryList.death') },
            ]}
          />
          <FilterSelect
            label={t('anniversaryList.month')}
            value={monthFilter}
            onChange={setMonthFilter}
            options={[{ value: '', label: t('anniversaryList.allMonths') }, ...MONTH_VALUES.map((value) => ({ value, label: t(`anniversaryList.months.${value}`) }))]}
          />
          <FilterSelect
            label={t('anniversaryList.dayOfMonth')}
            value={dayFilter}
            onChange={setDayFilter}
            options={[{ value: '', label: t('anniversaryList.anyDay') }, ...DAY_VALUES.map((value) => ({ value, label: formatInteger(Number(value)) }))]}
          />
          <ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} label={t('anniversaryList.personScope')} />
        </>
      )}
      filterCount={[typeFilter, monthFilter, dayFilter, scoped.scopeId].filter(Boolean).length}
      onResetFilters={resetFilters}
      emptyIcon={CalendarHeart}
      emptyTitle={t('anniversaryList.emptyTitle')}
      emptyHint={t('anniversaryList.emptyHint')}
      rowHref={(row) => `/person/${row.personId}`}
      rowTitle={(row) => localizeNoName(row.personName)}
      rowSummary={(row) => [
        `${eventTypeLabel(row.type)}: ${row.monthDayLabel}`,
        row.year ? String(row.year) : t('anniversaryList.unknownYear'),
        row.year && currentYear > row.year ? t('anniversaryList.yearsAgoValue', { count: currentYear - row.year, shown: formatInteger(currentYear - row.year) }) : '',
      ]}
    />
  );
}
