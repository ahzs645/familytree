/**
 * Genealogists' numbers for one person's ancestors or descendants, in any of
 * the usual systems.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ListOrdered } from 'lucide-react';
import { PersonPicker } from '../components/charts/PersonPicker.jsx';
import { ListPageHeader, SortableListTable } from '../components/lists/SortableListTable.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useActivePerson } from '../contexts/ActivePersonContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { defaultPersonId } from '../lib/defaultPerson.js';
import { formatInteger } from '../lib/i18n.js';
import { localizeNoName } from '../lib/personDisplayName.js';
import { NUMBERING_SYSTEMS, calculateReferenceNumbers } from '../lib/referenceNumbering.js';
import { findStartPerson, listAllPersons } from '../lib/treeQuery.js';

/** How many generations away. The numbering itself says in which direction. */
const generationText = (row, localization) => formatInteger(Math.abs(row.generation), localization);

export default function ReferenceNumbering() {
  const { t, localization } = useTranslation();
  const { recordName: activePersonId, setActivePerson } = useActivePerson();
  const [persons, setPersons] = useState([]);
  const [rootId, setRootId] = useState('');
  const [system, setSystem] = useState('ahnentafel');
  const [rows, setRows] = useState([]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listAllPersons(), findStartPerson()]).then(([list, start]) => {
      if (cancelled) return;
      setPersons(list);
      setRootId(defaultPersonId(list, activePersonId, start?.recordName));
    });
    return () => { cancelled = true; };
    // Initial default only; the picker owns later changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!rootId) return undefined;
    let cancelled = false;
    calculateReferenceNumbers(rootId, system).then((next) => {
      // Position keeps the numbers' own order: "1.10" comes after "1.9".
      if (!cancelled) setRows(next.map((row, position) => ({ ...row, position, id: `${row.personId}-${row.number}` })));
    });
    return () => { cancelled = true; };
  }, [rootId, system]);

  const columns = useMemo(() => {
    const generation = (row) => generationText(row, localization);
    return [
      { key: 'number', label: t('referenceNumbering.number'), sortValue: (row) => row.position, render: (row) => <bdi className="tabular-nums">{row.number}</bdi> },
      {
        key: 'name',
        label: t('personAnalysis.person'),
        render: (row) => <Link to={`/person/${row.personId}`} className="text-interactive hover:underline"><bdi>{localizeNoName(row.name)}</bdi></Link>,
      },
      { key: 'generation', label: t('referenceNumbering.generation'), render: generation },
    ];
  }, [t, localization]);

  return (
    <div className="flex h-full flex-col">
      <ListPageHeader title={t('nav.referenceNumbering')} count={rows.length} total={rows.length}>
        <PersonPicker
          className="min-w-0 max-w-none flex-1 sm:max-w-xs"
          persons={persons}
          value={rootId}
          ariaLabel={t('referenceNumbering.startsWith')}
          onChange={(id) => { setRootId(id); setActivePerson(id); }}
        />
        <Select
          className="min-w-0 flex-1 sm:max-w-xs"
          ariaLabel={t('referenceNumbering.system')}
          value={system}
          onChange={setSystem}
          options={NUMBERING_SYSTEMS.map(({ id }) => ({ value: id, label: t(`referenceNumbering.systems.${id}`) }))}
        />
      </ListPageHeader>
      <SortableListTable
        rows={rows}
        columns={columns}
        initialSortKey="number"
        exportName="reference-numbers"
        reportTitle={t('nav.referenceNumbering')}
        searchPlaceholder={t('referenceNumbering.search')}
        emptyIcon={ListOrdered}
        emptyTitle={t('referenceNumbering.emptyTitle')}
        emptyHint={t('referenceNumbering.emptyHint')}
        rowHref={(row) => `/person/${row.personId}`}
        rowTitle={(row) => localizeNoName(row.name)}
        rowSummary={(row) => t('referenceNumbering.rowMeta', { number: row.number, generation: generationText(row, localization) })}
      />
    </div>
  );
}
