/**
 * People who stand out: very long or short lives, many children, unusual ages
 * at marriage. Each row says why the person is on the list.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Award } from 'lucide-react';
import { ConfigurableListTable } from '../components/lists/ConfigurableListTable.jsx';
import { FilterField, FilterSelect } from '../components/lists/listFilterFields.jsx';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { useSortProfile } from '../components/lists/useSortProfile.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { decadeDescriptor } from '../lib/listGrouping.js';
import { loadDistinctivePersonRows } from '../lib/listData.js';
import { HIGHLIGHT_CRITERIA, defaultHighlightIds, filterByHighlights, withHighlights } from '../lib/personHighlights.js';
import { localizeNoName } from '../lib/personDisplayName.js';
import { lifeSpanLabel } from '../models/index.js';
import { formatEventDate } from '../utils/formatDate.js';

const DEFAULT_IDS = defaultHighlightIds();

export default function DistinctivePersons() {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null);
  const [matchMode, setMatchMode] = useState('any');
  const [chosen, setChosen] = useState(DEFAULT_IDS);

  useEffect(() => {
    let cancelled = false;
    loadDistinctivePersonRows().then((next) => { if (!cancelled) setRows(withHighlights(next)); });
    return () => { cancelled = true; };
  }, []);

  const filtered = useMemo(() => filterByHighlights(rows || [], chosen, matchMode), [rows, chosen, matchMode]);
  const scoped = useScopedRows(filtered, { entityType: 'Person' });

  const reasons = useMemo(() => {
    const label = (id) => t(`distinctivePersons.criteria.${id}`);
    // Only what was asked for: everyone lacks something.
    return (row) => row.highlights.filter((id) => chosen.includes(id) || DEFAULT_IDS.includes(id)).map(label).join(' · ');
  }, [t, chosen]);

  const sortOptions = useMemo(() => [
    { key: 'signals', labelText: t('distinctivePersons.reasonCount') },
    { key: 'fullName', labelText: t('distinctivePersons.name') },
    { key: 'birthDate', labelText: t('distinctivePersons.born') },
    { key: 'deathDate', labelText: t('distinctivePersons.died') },
  ], [t]);
  const sortProfile = useSortProfile('distinctive-persons', sortOptions, 'fullName');

  const columns = useMemo(() => [
    {
      key: 'fullName',
      label: t('distinctivePersons.name'),
      alwaysVisible: true,
      render: (row) => <Link to={`/person/${row.id}`} className="text-interactive hover:underline"><bdi>{localizeNoName(row.fullName)}</bdi></Link>,
    },
    { key: 'signals', label: t('distinctivePersons.why'), sortValue: (row) => -row.highlights.length, searchValue: reasons, exportValue: reasons, render: reasons },
    { key: 'birthDate', label: t('distinctivePersons.born'), render: (row) => (row.birthDate ? formatEventDate(row.birthDate) : '') },
    { key: 'deathDate', label: t('distinctivePersons.died'), render: (row) => (row.deathDate ? formatEventDate(row.deathDate) : '') },
    { key: 'genderLabel', label: t('distinctivePersons.gender'), defaultVisible: false },
  ], [t, reasons]);
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    { key: 'gender', label: t('distinctivePersons.gender'), getGroup: (row) => row.genderLabel },
    {
      key: 'birthDecade',
      label: t('lists.groups.birthDecade'),
      getGroup: (row) => {
        const decade = decadeDescriptor(row.birthYear);
        return decade ? { key: decade.key, label: t('lists.groups.decade', { year: decade.year }) } : t('lists.groups.unknownBirth');
      },
    },
  ], [t]);

  if (!rows) return <div className="p-10 text-muted-foreground">{t('common.loading')}</div>;

  const toggle = (id) => setChosen((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]));
  const changed = chosen.length !== DEFAULT_IDS.length || chosen.some((id) => !DEFAULT_IDS.includes(id)) || matchMode !== 'any';
  const reset = () => { setChosen(DEFAULT_IDS); setMatchMode('any'); scoped.setScopeId(''); };
  // A marker column only exists in some imported trees.
  const offered = HIGHLIGHT_CRITERIA.filter((criterion) => criterion.id !== 'marker' || rows.some((row) => row.markerField));

  return (
    <ConfigurableListTable
      listId="distinctive-persons"
      title={t('nav.distinctivePersons')}
      total={rows.length}
      rows={scoped.rows}
      columns={columns}
      sortProfile={sortProfile}
      groupOptions={groupOptions}
      filters={(
        <>
          <ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} label={t('distinctivePersons.personScope')} />
          <FilterField label={t('distinctivePersons.lookFor')}>
            <div>
              {offered.map(({ id }) => (
                <label key={id} className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-2 text-sm hover:bg-accent max-md:min-h-11">
                  <input type="checkbox" checked={chosen.includes(id)} onChange={() => toggle(id)} />
                  <span className="min-w-0 flex-1">{t(`distinctivePersons.criteria.${id}`)}</span>
                </label>
              ))}
            </div>
          </FilterField>
          <FilterSelect
            label={t('distinctivePersons.matchMode')}
            value={matchMode}
            onChange={setMatchMode}
            options={[{ value: 'any', label: t('distinctivePersons.matchAny') }, { value: 'all', label: t('distinctivePersons.matchAll') }]}
          />
        </>
      )}
      filterCount={(changed ? 1 : 0) + (scoped.scopeId ? 1 : 0)}
      onResetFilters={reset}
      searchPlaceholder={t('distinctivePersons.searchPlaceholder')}
      emptyIcon={Award}
      emptyTitle={t('distinctivePersons.emptyTitle')}
      emptyHint={t('distinctivePersons.emptyHint')}
      rowHref={(row) => `/person/${row.id}`}
      rowTitle={(row) => localizeNoName(row.fullName)}
      rowSummary={(row) => [lifeSpanLabel(row), reasons(row)].filter(Boolean).join(' · ')}
    />
  );
}
