/**
 * LDS ordinances: the ones recorded as their own records can be edited here;
 * those noted on a person or family are shown with a way there.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Landmark, Plus } from 'lucide-react';
import { PersonPicker } from '../components/charts/PersonPicker.jsx';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PaneCard, PaneField, PaneGrid, PaneRow, RecordPane } from '../components/editors/RecordPane.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { DatePicker } from '../components/ui/DatePicker.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Input } from '../components/ui/Input.jsx';
import { Select } from '../components/ui/Select.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { eventTypeLabel } from '../lib/catalogs.js';
import { confirmDelete } from '../lib/confirmDelete.js';
import { subscribeRecordChanges } from '../lib/data/recordEvents.js';
import { useRecords } from '../lib/data/useRecords.js';
import { generateId } from '../lib/ids.js';
import { LDS_ORDINANCE_KEY_MAP, LDS_ORDINANCE_RECORD_TYPE, loadLdsOrdinanceRows } from '../lib/listData.js';
import { localizeNoName } from '../lib/personDisplayName.js';
import { isRecordLocked } from '../lib/recordLock.js';
import { recordTypeName } from '../lib/recordText.js';
import { createWithChangeLog, deleteWithChangeLog } from '../lib/recordWrite.js';
import { readField, writeRef } from '../lib/schema.js';
import { personSummary } from '../models/index.js';
import { formatEventDate } from '../utils/formatDate.js';

// What is stored, and the name of its translation.
const ORDINANCES = {
  Baptism: 'baptism', Confirmation: 'confirmation', Initiatory: 'initiatory', Endowment: 'endowment', 'Sealing to Spouse': 'sealingSpouse', 'Sealing to Parents': 'sealingParents',
};
const STATUSES = {
  Completed: 'completed', Submitted: 'submitted', Reserved: 'reserved', 'In Progress': 'inProgress', Ready: 'ready', 'Not Ready': 'notReady', Cancelled: 'cancelled',
};

function ownerHref(row) {
  if (row?.ownerType === 'Person' && row.ownerId) return `/person/${row.ownerId}`;
  if (row?.ownerType === 'Family' && row.ownerId) return `/family/${row.ownerId}`;
  return null;
}

const EMPTY_RESULT = { schemaPresent: false, detectedSchema: [], rows: [] };

export default function LdsOrdinances() {
  const { t } = useTranslation();
  // The first record opens at once on a phone, instead of a list of one.
  const [madeFirst, setMadeFirst] = useState(null);
  const modal = useModal();
  const [result, setResult] = useState(EMPTY_RESULT);
  const [loading, setLoading] = useState(true);
  const [pickedId, setPickedId] = useState(null);
  const scanSeq = useRef(0);

  // The ordinance list is a cross-type scan (dedicated ordinance records plus
  // read-only rows found on Person/Family records), so it can't ride the
  // per-type useRecords cache; refresh it from the same change events instead.
  const reloadRows = useCallback(async () => {
    const seq = ++scanSeq.current;
    const next = await loadLdsOrdinanceRows();
    if (seq !== scanSeq.current) return;
    setResult(next);
    setLoading(false);
  }, []);

  useEffect(() => {
    reloadRows();
    return subscribeRecordChanges(() => { reloadRows(); });
  }, [reloadRows]);

  // The scan owns row selection: drop deleted rows, select the first initially.
  useEffect(() => {
    setPickedId((current) => (current && result.rows.some((row) => row.id === current) ? current : result.rows[0]?.id || null));
  }, [result.rows]);

  const active = useMemo(() => result.rows.find((row) => row.id === pickedId) || null, [result.rows, pickedId]);

  // Seed the editor from the persisted record so the ordinance field shows the
  // raw stored value (the list label is humanized) and edits round-trip cleanly
  // through the row's own field aliases.
  const toValues = useCallback((record) => {
    const keys = active?.fieldKeys || LDS_ORDINANCE_KEY_MAP;
    return {
      ordinance: active?.ordinanceIsConclusion ? active.ordinance : readField(record, [keys.ordinance], ''),
      date: readField(record, [keys.date], ''),
      status: readField(record, [keys.status], ''),
      temple: readField(record, [keys.temple], ''),
      owner: active?.ownerType === 'Person' ? (active.ownerId || '') : '',
    };
  }, [active]);

  const applyValues = useCallback((record, nextValues) => {
    const keys = active?.fieldKeys || LDS_ORDINANCE_KEY_MAP;
    const next = { ...record, fields: { ...record.fields } };
    const setOrDelete = (key, value) => {
      const trimmed = typeof value === 'string' ? value.trim() : value;
      if (trimmed) next.fields[key] = { value: trimmed, type: 'STRING' };
      else delete next.fields[key];
    };
    if (!active?.ordinanceIsConclusion) setOrDelete(keys.ordinance, nextValues.ordinance);
    setOrDelete(keys.date, nextValues.date);
    setOrDelete(keys.status, nextValues.status);
    setOrDelete(keys.temple, nextValues.temple);
    if (nextValues.owner) next.fields[keys.owner] = writeRef(nextValues.owner, 'Person');
    else delete next.fields[keys.owner];
    return next;
  }, [active]);

  // Editable rows can live on any dedicated ordinance record type, so the hook
  // is keyed to the active row's type; the scan-owned selection is mirrored in.
  const {
    active: activeRecord, setActiveId, values, setValues,
    dirty, saving, status, flashStatus, onSave: saveActive, onToggleLock,
  } = useRecordEditor({
    recordType: active?.editable ? active.recordType : null,
    idPrefix: 'lds',
    toValues,
    applyValues,
    selectFirst: false,
    savedMessage: t('common.saved'),
  });

  useEffect(() => { setActiveId(pickedId); }, [pickedId, setActiveId]);

  const { records: personRecords } = useRecords('Person');
  const persons = useMemo(
    () => personRecords.map(personSummary).filter(Boolean).sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [personRecords],
  );

  const onCreate = useCallback(async () => {
    const record = {
      recordName: generateId('lds'),
      recordType: LDS_ORDINANCE_RECORD_TYPE,
      fields: {
        [LDS_ORDINANCE_KEY_MAP.ordinance]: { value: 'Baptism', type: 'STRING' },
        [LDS_ORDINANCE_KEY_MAP.status]: { value: 'Submitted', type: 'STRING' },
      },
    };
    await createWithChangeLog(record);
    await reloadRows();
    setPickedId(record.recordName);
  }, [reloadRows]);

  const onSave = useCallback(async () => {
    if (!activeRecord || isRecordLocked(activeRecord)) return;
    await saveActive();
    flashStatus(t('common.saved'));
  }, [activeRecord, saveActive, flashStatus, t]);

  const onDelete = useCallback(async () => {
    if (!active?.editable || !activeRecord || isRecordLocked(activeRecord)) return;
    const confirmed = await confirmDelete(modal, t('ldsOrdinances.deleteConfirm'), { title: t('ldsOrdinances.deleteTitle'), okLabel: t('common.delete') });
    if (confirmed) await deleteWithChangeLog(active.id, active.recordType);
  }, [active, activeRecord, modal, t]);

  const createFirst = () => { setMadeFirst('first'); return onCreate(); };

  if (loading) return <div className="p-10 text-muted-foreground">{t('common.loading')}</div>;

  if (!result.rows.length) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title={t('nav.ldsOrdinances')} />
        <EmptyState
          icon={Landmark}
          title={t('ldsOrdinances.emptyTitle')}
          description={t('ldsOrdinances.emptyBody')}
          action={{ label: t('ldsOrdinances.add'), onClick: createFirst, icon: Plus }}
        />
      </div>
    );
  }

  const set = (field) => (value) => setValues((current) => ({ ...current, [field]: value }));
  const locked = isRecordLocked(activeRecord);
  const named = (table, group, value) => (table[value] ? t(`ldsOrdinances.${group}.${table[value]}`) : String(value || ''));
  // A row says "Child Baptism" for a stored "Baptism": the event types' wording.
  const storedOrdinance = (row) => Object.keys(ORDINANCES).find((value) => value === row.ordinance || eventTypeLabel(value) === row.ordinance) || row.ordinance;
  const ordinanceName = (row) => named(ORDINANCES, 'types', storedOrdinance(row)) || t('ldsOrdinances.ordinance');
  // An imported value the list does not know stays, and stays choosable.
  const choices = (table, group, value) => [
    ...(value && table[value] ? [] : [{ value: value || '', label: value || t('templatesPage.notChosen') }]),
    ...Object.keys(table).map((key) => ({ value: key, label: named(table, group, key) })),
  ];
  const ownerName = (row) => (row.ownerId ? localizeNoName(row.ownerName) : t('ldsOrdinances.noPerson'));
  const date = (row) => (row.date ? formatEventDate(row.date) : '');

  const owner = active?.ownerId ? (
    <PaneCard>
      <ul><PaneRow to={ownerHref(active)} title={ownerName(active)} meta={recordTypeName(t, active.ownerType)} /></ul>
    </PaneCard>
  ) : null;

  const detail = !active ? null : active.editable ? (
    <RecordPane
      title={ordinanceName(active)}
      status={status}
      dirty={dirty}
      saving={saving}
      record={activeRecord}
      onSave={onSave}
      onToggleLock={onToggleLock}
      onDelete={onDelete}
    >
      <PaneCard>
        <PaneGrid>
          <PaneField label={t('ldsOrdinances.ordinance')}>
            <Select className="w-full" ariaLabel={t('ldsOrdinances.ordinance')} value={values.ordinance || ''} disabled={locked || active.ordinanceIsConclusion} onChange={set('ordinance')} options={choices(ORDINANCES, 'types', values.ordinance)} />
          </PaneField>
          <PaneField label={t('ldsOrdinances.person')}>
            <PersonPicker className="max-w-none" persons={persons} value={values.owner || ''} placeholder={t('ldsOrdinances.noPerson')} ariaLabel={t('ldsOrdinances.person')} onChange={set('owner')} />
          </PaneField>
          <PaneField label={t('ldsOrdinances.date')}>
            <DatePicker value={values.date || ''} onChange={set('date')} ariaLabel={t('ldsOrdinances.date')} />
          </PaneField>
          <PaneField label={t('ldsOrdinances.status')}>
            <Select className="w-full" ariaLabel={t('ldsOrdinances.status')} value={values.status || ''} disabled={locked} onChange={set('status')} options={choices(STATUSES, 'statuses', values.status)} />
          </PaneField>
          <PaneField label={t('ldsOrdinances.templePlace')}>
            <Input dir="auto" value={values.temple || ''} disabled={locked} onChange={(event) => set('temple')(event.target.value)} />
          </PaneField>
        </PaneGrid>
      </PaneCard>
      {owner}
    </RecordPane>
  ) : (
    <RecordPane title={ordinanceName(active)} meta={t('ldsOrdinances.readOnlyNote')}>
      <PaneCard>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {[
            [t('ldsOrdinances.date'), date(active)],
            [t('ldsOrdinances.status'), named(STATUSES, 'statuses', active.status)],
            [t('ldsOrdinances.templePlace'), String(active.temple || '')],
          ].filter(([, value]) => value).map(([label, value]) => (
            <React.Fragment key={label}><dt className="text-muted-foreground">{label}</dt><dd><bdi>{value}</bdi></dd></React.Fragment>
          ))}
        </dl>
      </PaneCard>
      {owner}
    </RecordPane>
  );

  return (
    <MasterDetailList
      title={t('nav.ldsOrdinances')}
      items={result.rows}
      activeId={pickedId}
      onPick={setPickedId}
      openRequest={madeFirst}
      searchText={(row) => `${ordinanceName(row)} ${row.ownerName || ''} ${row.temple || ''}`}
      placeholder={t('ldsOrdinances.searchPlaceholder')}
      primaryAction={{ label: t('ldsOrdinances.add'), icon: Plus, onClick: onCreate }}
      renderRow={(row) => <ListRowText title={ordinanceName(row)} meta={[ownerName(row), date(row)]} />}
      detail={detail}
    />
  );
}
