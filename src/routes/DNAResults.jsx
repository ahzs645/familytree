/** DNA results: one record per test, beside the person who took it. */
import React, { useCallback, useEffect, useMemo } from 'react';
import { Dna, Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PaneCard, PaneField, PaneGrid, RecordPane } from '../components/editors/RecordPane.jsx';
import { RecordPicker } from '../components/editors/RecordPicker.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { SortField } from '../components/lists/listFilterFields.jsx';
import { useSortProfile } from '../components/lists/useSortProfile.js';
import { DatePicker } from '../components/ui/DatePicker.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useRecords } from '../lib/data/useRecords.js';
import { compareStrings } from '../lib/i18n.js';
import { compareListValues, dateSortValue } from '../lib/listGrouping.js';
import { isRecordLocked } from '../lib/recordLock.js';
import { recordTitle } from '../lib/recordText.js';
import { readRef } from '../lib/schema.js';
import { formatEventDate } from '../utils/formatDate.js';

const TEST_TYPES = ['Autosomal', 'ATDNA', 'Y-DNA', 'MTDNA', 'mtDNA', 'X-DNA', 'Other'];
const STATUS_VALUES = ['Ordered', 'Processing', 'Complete', 'Needs Review', 'Archived'];
// Only the prose entries get a message key; ATDNA/Y-DNA/MTDNA/mtDNA/X-DNA are
// standard assay abbreviations that read the same in every locale.
const TEST_TYPE_KEYS = { Autosomal: 'autosomal', Other: 'other' };
const STATUS_KEYS = {
  Ordered: 'ordered',
  Processing: 'processing',
  Complete: 'complete',
  'Needs Review': 'needsReview',
  Archived: 'archived',
};
const DNA_FIELDS = [
  'testName', 'testType', 'status', 'lab', 'date', 'kitNumber', 'haplogroup', 'markers', 'matchCount', 'note',
  'rawDataFileName', 'rawDataSource', 'centimorgans', 'segments', 'relationshipEstimate', 'mtdnaHVR1', 'mtdnaHVR2',
  'mtdnaCodingRegion', 'mtdnaSnpDifferences', 'ystrMarkerCount', 'ystrMarkers', 'terminalSNP',
];

/** The fields only one kind of test has. */
const DETAIL_FIELDS = {
  atdna: [['centimorgans', 'dnaPage.field.centimorgans'], ['segments', 'dnaPage.field.segments'], ['relationshipEstimate', 'dnaPage.field.relationshipEstimate']],
  mtdna: [['mtdnaHVR1', 'dnaPage.field.hvr1'], ['mtdnaHVR2', 'dnaPage.field.hvr2'], ['mtdnaCodingRegion', 'dnaPage.field.codingRegion'], ['mtdnaSnpDifferences', 'dnaPage.field.snpDifferences', true]],
  ydna: [['ystrMarkerCount', 'dnaPage.field.strMarkerCount'], ['terminalSNP', 'dnaPage.field.terminalSnp'], ['ystrMarkers', 'dnaPage.field.ystrMarkers', true]],
};

const dnaLabel = (record) => record?.fields?.testName?.value || record?.fields?.lab?.value || record?.fields?.kitNumber?.value || '';

export default function DNAResults() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const queryDnaId = searchParams.get('dnaId');
  const {
    rows: results, loading, active, activeId, setActiveId, values, setValues,
    dirty, saving, status, onCreate, onSave, onDelete, onToggleLock,
  } = useRecordEditor({
    recordType: 'DNATestResult',
    idPrefix: 'dna',
    fields: DNA_FIELDS,
    refFields: { person: 'Person' },
    labelOf: dnaLabel,
    createValues: () => ({ testName: t('dnaPage.newName'), testType: 'Autosomal', status: 'Complete' }),
  });
  const testTypeLabel = useCallback((type) => (TEST_TYPE_KEYS[type] ? t(`dnaPage.testType.${TEST_TYPE_KEYS[type]}`) : type || t('nav.dna')), [t]);
  const statusLabel = useCallback((value) => (STATUS_KEYS[value] ? t(`dnaPage.status.${STATUS_KEYS[value]}`) : value || ''), [t]);
  const { records: personRecords } = useRecords('Person');
  const personOptions = useMemo(() => personRecords
    .map((person) => ({ value: person.recordName, label: recordTitle(person, { t }) }))
    .sort((a, b) => compareStrings(a.label, b.label)), [personRecords, t]);
  const nameById = useMemo(() => new Map(personOptions.map((option) => [option.value, option.label])), [personOptions]);
  const personName = useCallback((record) => nameById.get(readRef(record.fields?.person)) || '', [nameById]);

  useEffect(() => {
    if (queryDnaId && results.some((result) => result.recordName === queryDnaId)) setActiveId(queryDnaId);
  }, [queryDnaId, results, setActiveId]);

  const columns = useMemo(() => [
    { key: 'testName', label: t('dnaPage.field.testName'), exportValue: dnaLabel },
    { key: 'person', label: t('glossary.person'), exportValue: personName },
    { key: 'testType', label: t('lists.columnLabels.type'), exportValue: (record) => testTypeLabel(record.fields?.testType?.value) },
    { key: 'status', label: t('glossary.status'), exportValue: (record) => statusLabel(record.fields?.status?.value) },
    { key: 'date', label: t('dnaPage.field.testDate'), exportValue: (record) => record.fields?.date?.value || '' },
    { key: 'lab', label: t('dnaPage.field.lab'), exportValue: (record) => record.fields?.lab?.value || '' },
    { key: 'kitNumber', label: t('dnaPage.field.kitNumber'), exportValue: (record) => record.fields?.kitNumber?.value || '' },
    { key: 'haplogroup', label: t('reports.terms.haplogroup'), exportValue: (record) => record.fields?.haplogroup?.value || '' },
  ], [personName, statusLabel, t, testTypeLabel]);
  const sortOptions = useMemo(() => {
    const byName = (a, b) => compareListValues(dnaLabel(a), dnaLabel(b), 'asc', compareStrings);
    return [
      { key: 'testName', label: t('dnaPage.field.testName'), compare: byName },
      { key: 'person', label: t('glossary.person'), compare: (a, b) => compareListValues(personName(a), personName(b), 'asc', compareStrings) || byName(a, b) },
      { key: 'date', label: t('dnaPage.field.testDate'), compare: (a, b) => compareListValues(dateSortValue(a.fields?.date?.value), dateSortValue(b.fields?.date?.value), 'desc') || byName(a, b) },
    ];
  }, [personName, t]);
  const sortProfile = useSortProfile('dna', sortOptions, 'testName');
  const searchText = useCallback((record) => [
    personName(record),
    ...['testName', 'testType', 'lab', 'kitNumber', 'haplogroup', 'terminalSNP', 'note'].map((name) => record.fields?.[name]?.value),
  ].filter(Boolean).join(' '), [personName]);

  const locked = isRecordLocked(active);
  const set = (patch) => setValues({ ...values, ...patch });
  const input = (name, multiline = false) => {
    const Control = multiline ? Textarea : Input;
    return <Control dir="auto" rows={multiline ? 3 : undefined} value={values[name] || ''} onChange={(event) => set({ [name]: event.target.value })} />;
  };
  const mode = dnaDetailMode(values.testType);
  const newTest = { label: t('dnaPage.empty.createAction'), icon: Plus, onClick: onCreate };

  const detail = active ? (
    <RecordPane
      title={dnaLabel(active) || t('dnaPage.untitled')}
      record={active}
      status={status}
      dirty={dirty}
      saving={saving}
      onSave={onSave}
      onDelete={onDelete}
      onToggleLock={onToggleLock}
    >
      <fieldset disabled={locked} className="contents">
        <PaneCard>
          <PaneGrid>
            <PaneField label={t('dnaPage.field.testName')}>{input('testName')}</PaneField>
            <PaneField label={t('glossary.person')}>
              <RecordPicker value={values.person} onChange={(person) => set({ person })} options={personOptions} disabled={locked} title={t('glossary.person')} placeholder={t('eventEditor.noPerson')} clearLabel={t('eventEditor.noPerson')} />
            </PaneField>
            <PaneField label={t('lists.columnLabels.type')}>
              <Select value={values.testType || 'Autosomal'} onChange={(testType) => set({ testType })} disabled={locked} options={TEST_TYPES.map((value) => ({ value, label: testTypeLabel(value) }))} />
            </PaneField>
            <PaneField label={t('glossary.status')}>
              <Select value={values.status || 'Complete'} onChange={(next) => set({ status: next })} disabled={locked} options={STATUS_VALUES.map((value) => ({ value, label: statusLabel(value) }))} />
            </PaneField>
            <PaneField label={t('dnaPage.field.lab')}>{input('lab')}</PaneField>
            <PaneField label={t('dnaPage.field.testDate')}>
              <DatePicker value={values.date || ''} onChange={(date) => set({ date })} disabled={locked} />
            </PaneField>
            <PaneField label={t('dnaPage.field.kitNumber')}>{input('kitNumber')}</PaneField>
            <PaneField label={t('reports.terms.haplogroup')}>{input('haplogroup')}</PaneField>
          </PaneGrid>
        </PaneCard>
        <PaneCard title={t('dnaPage.section.resultSummary')}>
          <PaneGrid>
            {DETAIL_FIELDS[mode].map(([name, label, multiline]) => (
              <PaneField key={name} label={t(label)} className={multiline ? 'wide:col-span-2' : undefined}>{input(name, multiline)}</PaneField>
            ))}
            <PaneField label={t('dnaPage.field.markers')}>{input('markers')}</PaneField>
            <PaneField label={t('dnaPage.field.matchCount')}>{input('matchCount')}</PaneField>
            <PaneField label={t('dnaPage.field.rawDataFile')}>{input('rawDataFileName')}</PaneField>
            <PaneField label={t('dnaPage.field.rawDataSource')}>{input('rawDataSource')}</PaneField>
          </PaneGrid>
        </PaneCard>
        <PaneCard title={t('editor.person.notes')}>
          <Textarea dir="auto" rows={5} aria-label={t('editor.person.notes')} value={values.note || ''} onChange={(event) => set({ note: event.target.value })} />
        </PaneCard>
      </fieldset>
    </RecordPane>
  ) : null;

  if (loading && !results.length) return <p className="p-10 text-sm text-muted-foreground">{t('common.loading')}</p>;

  return (
    <MasterDetailList
      title={t('nav.dna')}
      items={sortProfile.sort(results)}
      total={results.length}
      activeId={activeId}
      onPick={setActiveId}
      openRequest={queryDnaId}
      renderRow={(record) => (
        <ListRowText
          title={dnaLabel(record) || t('dnaPage.untitled')}
          meta={[personName(record), testTypeLabel(record.fields?.testType?.value), formatEventDate(record.fields?.date?.value)].filter(Boolean)}
        />
      )}
      searchText={searchText}
      placeholder={t('dnaPage.searchPlaceholder')}
      filters={<SortField value={sortProfile.sortKey} onChange={sortProfile.setSortKey} options={sortOptions.map((option) => ({ value: option.key, label: option.label }))} />}
      exportColumns={columns}
      exportName="dna-results"
      primaryAction={newTest}
      emptyIcon={Dna}
      emptyTitle={t('dnaPage.empty.title')}
      emptyHint={t('dnaPage.empty.body')}
      emptyAction={newTest}
      detail={detail}
    />
  );
}

function dnaDetailMode(testType) {
  const value = String(testType || '').toLowerCase();
  if (value.includes('y-dna') || value.includes('ydna')) return 'ydna';
  if (value.includes('mtdna') || value.includes('mt-dna')) return 'mtdna';
  if (value.includes('autosomal') || value.includes('atdna') || value.includes('x-dna')) return 'atdna';
  return 'atdna';
}
