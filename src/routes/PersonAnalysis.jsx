/**
 * Person analysis: one queue at a time of people whose record needs work. It
 * opens on records that contradict themselves; what is merely missing has its
 * own queues.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CircleCheck, Network } from 'lucide-react';
import { ConfigurableListTable } from '../components/lists/ConfigurableListTable.jsx';
import { FilterSelect } from '../components/lists/listFilterFields.jsx';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { SORT_PROFILES, useSortProfile } from '../components/lists/useSortProfile.js';
import { Button } from '../components/ui/Button.jsx';
import { Sheet } from '../components/ui/Sheet.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { eventTypeLabel } from '../lib/catalogs.js';
import { formatInteger } from '../lib/i18n.js';
import { loadPersonAnalysisRows } from '../lib/listData.js';
import { ANALYSIS_FILTERS, analysisCounts, analysisProblems } from '../lib/personAnalysisFilters.js';
import { localizeNoName } from '../lib/personDisplayName.js';
import { buildRelationshipMatrix } from '../lib/relationshipPath.js';

const FILTER_IDS = Object.keys(ANALYSIS_FILTERS);
const MATRIX_PEOPLE = 8;

export default function PersonAnalysis() {
  const { t, localization } = useTranslation();
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState('attention');
  const [matrix, setMatrix] = useState(null);
  const sortProfile = useSortProfile('person-analysis', SORT_PROFILES.PersonAnalysis, 'personName');

  useEffect(() => {
    let cancelled = false;
    loadPersonAnalysisRows().then((next) => { if (!cancelled) setRows(next); });
    return () => { cancelled = true; };
  }, []);

  const filtered = useMemo(() => (rows || []).filter(ANALYSIS_FILTERS[filter]), [rows, filter]);
  const counts = useMemo(() => analysisCounts(rows || []), [rows]);
  const scoped = useScopedRows(filtered, { entityType: 'Person', rowIds: (row) => row.personId });
  const number = useCallback((value) => formatInteger(value, localization), [localization]);

  const labels = useMemo(() => {
    const problems = (row) => analysisProblems(row)
      .map(({ key, type, count }) => t(`personAnalysis.problems.${key}`, { count, event: type ? eventTypeLabel(type) : '' }))
      .join(' · ');
    const missing = (row) => [
      ...row.missingDates.map((date) => t(date === 'Birth' ? 'personAnalysis.gaps.birth' : 'personAnalysis.gaps.death')),
      row.parentCount === 0 ? t('personAnalysis.gaps.parents') : null,
      row.unplacedEvents ? t('personAnalysis.gaps.places', { count: row.unplacedEvents }) : null,
    ].filter(Boolean).join(' · ');
    const sources = (row) => t('personAnalysis.sourceLinks', { count: row.sourceCount });
    const risk = (row) => t(`personAnalysis.risk${row.duplicateRisk}`);
    return { problems, missing, sources, risk };
  }, [t]);

  const columns = useMemo(() => [
    {
      key: 'personName',
      label: t('personAnalysis.person'),
      alwaysVisible: true,
      render: (row) => <Link to={`/person/${row.personId}`} className="text-interactive hover:underline"><bdi>{localizeNoName(row.personName)}</bdi></Link>,
    },
    {
      key: 'orphanedRelationships',
      label: t('personAnalysis.wrong'),
      sortValue: (row) => -analysisProblems(row).length,
      searchValue: labels.problems,
      exportValue: labels.problems,
      render: labels.problems,
    },
    {
      key: 'missingDateLabel',
      label: t('personAnalysis.missing'),
      sortValue: (row) => -row.missingDates.length,
      searchValue: labels.missing,
      exportValue: labels.missing,
      render: labels.missing,
    },
    { key: 'sourceState', label: t('personAnalysis.evidence'), sortValue: (row) => row.sourceCount, exportValue: labels.sources, render: labels.sources },
    { key: 'age', label: t('personAnalysis.age'), sortValue: (row) => row.age ?? -1, render: (row) => (row.age == null ? '' : number(row.age)) },
    { key: 'duplicateRisk', label: t('personAnalysis.duplicateRisk'), defaultVisible: false, exportValue: labels.risk, render: labels.risk },
    { key: 'personId', label: t('personAnalysis.personId'), defaultVisible: false },
  ], [t, labels, number]);
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    { key: 'evidence', label: t('personAnalysis.evidence'), getGroup: (row) => t(`personAnalysis.state${row.sourceState}`) },
    { key: 'duplicateRisk', label: t('personAnalysis.duplicateRisk'), getGroup: labels.risk },
  ], [t, labels]);

  if (!rows) return <div className="p-10 text-muted-foreground">{t('personAnalysis.loading')}</div>;

  const compare = async () => {
    setMatrix('loading');
    const ids = scoped.rows.slice(0, MATRIX_PEOPLE).map((row) => row.personId);
    setMatrix(await buildRelationshipMatrix(ids, { maxPeople: MATRIX_PEOPLE, maxDepth: 8, localization }));
  };

  return (
    <>
      <ConfigurableListTable
        listId="person-analysis"
        title={t('nav.personAnalysis')}
        total={rows.length}
        rows={scoped.rows}
        columns={columns}
        sortProfile={sortProfile}
        groupOptions={groupOptions}
        filters={(
          <>
            <FilterSelect
              label={t('personAnalysis.show')}
              value={filter}
              onChange={setFilter}
              options={FILTER_IDS.map((id) => ({ value: id, label: t('personAnalysis.filterCount', { name: t(`personAnalysis.filters.${id}`), total: number(counts[id]) }) }))}
            />
            <ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} label={t('personAnalysis.personScope')} />
          </>
        )}
        filterCount={(filter === 'attention' ? 0 : 1) + (scoped.scopeId ? 1 : 0)}
        onResetFilters={() => { setFilter('attention'); scoped.setScopeId(''); }}
        menuItems={[{ key: 'matrix', label: t('personAnalysis.matrixTitle'), icon: Network, onSelect: compare, disabled: scoped.rows.length < 2 }]}
        searchPlaceholder={t('personAnalysis.searchPlaceholder')}
        emptyIcon={CircleCheck}
        emptyTitle={t('personAnalysis.emptyTitle')}
        emptyHint={t('personAnalysis.emptyHint')}
        emptyAction={{ label: t('personAnalysis.showAll'), onClick: () => setFilter('all') }}
        rowHref={(row) => `/person/${row.personId}`}
        rowTitle={(row) => localizeNoName(row.personName)}
        rowSummary={(row) => [labels.problems(row), labels.missing(row)].filter(Boolean).join(' · ') || labels.sources(row)}
      />
      {matrix ? <MatrixSheet matrix={matrix} number={number} onClose={() => setMatrix(null)} /> : null}
    </>
  );
}

function MatrixSheet({ matrix, number, onClose }) {
  const { t } = useTranslation();
  const ready = matrix !== 'loading';
  const name = (entry) => <bdi>{localizeNoName(entry.person?.fullName || '')}</bdi>;
  return (
    <Sheet
      title={t('personAnalysis.matrixTitle')}
      subtitle={ready ? t('personAnalysis.matrixHint', { count: matrix.people.length }) : t('common.loading')}
      maxWidth="max-w-5xl"
      scroll="body"
      ariaLabel={t('personAnalysis.matrixTitle')}
      footer={<Button size="md" onClick={onClose}>{t('common.close')}</Button>}
    >
      {ready ? (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr>
                <th className="sticky start-0 bg-popover p-2 text-start text-xs font-normal text-muted-foreground">{t('personAnalysis.person')}</th>
                {matrix.people.map((person) => <th key={person.id} className="whitespace-nowrap p-2 text-start font-medium">{name(person)}</th>)}
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((row) => (
                <tr key={row.id}>
                  <th className="sticky start-0 whitespace-nowrap bg-popover p-2 text-start font-medium">{name(row)}</th>
                  {row.cells.map((cell) => (
                    <td key={cell.to} className="p-2 align-top">
                      {cell.from === cell.to ? '' : cell.path ? cell.label : <span className="text-muted-foreground">{t('personAnalysis.notRelated')}</span>}
                      {cell.distance ? <span className="block text-xs text-muted-foreground">{t('personAnalysis.steps', { count: cell.distance, total: number(cell.distance) })}</span> : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Sheet>
  );
}
