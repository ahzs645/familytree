/**
 * Events editor — list PersonEvent + FamilyEvent records; edit conclusion type,
 * date, place, and description. Create new events or delete existing ones.
 *
 * This screen mixes two record types behind one kind filter, so it keeps a
 * thin custom controller instead of useRecordEditor: useRecords supplies the
 * cached data, the recordWrite helpers do all change-logged writes, and the
 * dirty/lock/save-shortcut wiring mirrors the shared hook.
 */
import { confirmDelete } from '../lib/confirmDelete.js';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { BookOpenText, CalendarDays, Images, Lock, Plus } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { saveWithChangeLog } from '../lib/changeLog.js';
import { refToRecordName } from '../lib/recordRef.js';
import { readConclusionType, readRef, writeRef } from '../lib/schema.js';
import { applyValuesToRecord, createRecordEnvelope, createWithChangeLog, deleteWithChangeLog, stringField } from '../lib/recordWrite.js';
import { useRecords } from '../lib/data/useRecords.js';
import { personSummary } from '../models/index.js';
import { buildPersonLineage, attachLineageToPersonSummaries } from '../lib/personLineage.js';
import { personDisplayName } from '../lib/personDisplayName.js';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { NotesEditor, SourceCitationsEditor } from '../components/editors/RelatedRecordEditors.jsx';
import { formatEventDate } from '../utils/formatDate.js';
import { DatePicker } from '../components/ui/DatePicker.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { isRecordLocked } from '../lib/recordLock.js';
import { useDirtyBaseline } from '../lib/editorState.js';
import { useSaveShortcut } from '../lib/useSaveShortcut.js';
import { useRecordLock } from '../lib/useRecordLock.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { generateId } from '../lib/ids.js';
import {
  clonePlaceRecord,
  countOtherEventPlaceReferences,
  placeDisplayName,
  renamePlaceRecord,
} from '../lib/eventPlaceEdit.js';
import { SharedPlaceEditSheet } from '../components/SharedPlaceEditSheet.jsx';
import { useListSelection } from '../components/lists/useListSelection.js';
import { RecordBulkBar } from '../components/lists/RecordBulkBar.jsx';
import { useColumnVisibility } from '../components/lists/useColumnVisibility.js';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { GroupBySelect } from '../components/lists/GroupBySelect.jsx';
import { useGroupProfile } from '../components/lists/useGroupProfile.js';
import { useSortProfile } from '../components/lists/useSortProfile.js';
import { compareListValues, dateSortValue, yearFromListDate } from '../lib/listGrouping.js';
import { compareStrings } from '../lib/i18n.js';
import { FAMILY_EVENT_TYPES, PERSON_EVENT_TYPES, eventTypeLabel, localizeTypeOptions } from '../lib/catalogs.js';
import { familyLabel } from '../lib/familyLabel.js';
import { PaneCard, PaneField, PaneGrid, RecordPane, paneSwitchClass } from '../components/editors/RecordPane.jsx';
import { RecordPicker } from '../components/editors/RecordPicker.jsx';
import { ColumnField, FilterSelect, SortField } from '../components/lists/listFilterFields.jsx';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { Switch } from '../components/ui/Switch.jsx';

const KINDS = ['PersonEvent', 'FamilyEvent'];

/** The type as stored: the catalog label is derived from it, in the reader's language. */
function eventType(event) {
  return eventTypeLabel(readConclusionType(event), '');
}

/**
 * The types on offer: the tree's own, then the built-in ones it does not name.
 * `stored` is what goes on the event, whatever language the label is in.
 */
export function eventTypeOptions(records, catalog) {
  const own = records
    .map((record) => ({ id: record.recordName, stored: readConclusionType(record) }))
    .filter((type) => type.stored)
    .map((type) => ({ ...type, label: eventTypeLabel(type.stored, '') }));
  const known = new Set(own.map((type) => type.label));
  const builtIn = localizeTypeOptions(catalog)
    .filter((type) => !known.has(type.label))
    .map((type) => ({ id: type.id, stored: type.id, label: type.label }));
  return [...own, ...builtIn];
}

export default function Events({
  fixedKind = null,
} = {}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const modal = useModal();
  const [searchParams] = useSearchParams();
  const queryEventId = searchParams.get('eventId');
  const { records: personEventRecords, loading: loadingPersonEvents, reload: reloadPersonEvents } = useRecords('PersonEvent');
  const { records: familyEventRecords, loading: loadingFamilyEvents, reload: reloadFamilyEvents } = useRecords('FamilyEvent');
  const { records: personRecords } = useRecords('Person');
  const { records: familyRecords } = useRecords('Family');
  const { records: childRelationRecords } = useRecords('ChildRelation');
  const { records: placeRecords } = useRecords('Place');
  const { records: personTypeRecords } = useRecords('ConclusionPersonEventType');
  const { records: familyTypeRecords } = useRecords('ConclusionFamilyEventType');
  const [events, setEvents] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [kindFilter, setKindFilter] = useState(fixedKind || 'all');
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const [queryMessage, setQueryMessage] = useState(null);
  const [loadSeq, setLoadSeq] = useState(0);
  const [pendingPlaceEdit, setPendingPlaceEdit] = useState(null);
  const [openRequest, setOpenRequest] = useState(queryEventId);

  // Attach Arabic-patrilineal lineage so events for name-less records show a
  // readable descriptor instead of "No name recorded" (see personDisplayName).
  const persons = useMemo(() => {
    const lineage = buildPersonLineage(personRecords, familyRecords, childRelationRecords);
    return attachLineageToPersonSummaries(personRecords.map(personSummary).filter(Boolean), lineage);
  }, [personRecords, familyRecords, childRelationRecords]);
  const families = familyRecords;
  const places = placeRecords;
  const types = useMemo(() => ({
    Person: eventTypeOptions(personTypeRecords, PERSON_EVENT_TYPES),
    Family: eventTypeOptions(familyTypeRecords, FAMILY_EVENT_TYPES),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the labels follow the language
  }), [personTypeRecords, familyTypeRecords, t]);

  const loading = loadingPersonEvents || loadingFamilyEvents;
  useEffect(() => {
    if (loading) return;
    const merged = [...personEventRecords, ...familyEventRecords].sort((a, b) => {
      return compareListValues(dateSortValue(a.fields?.date?.value), dateSortValue(b.fields?.date?.value), 'desc');
    });
    setEvents(merged);
    setActiveId((current) => {
      if (current && merged.some((event) => event.recordName === current)) return current;
      return merged.length > 0 ? merged[0].recordName : null;
    });
    setLoadSeq((n) => n + 1);
  }, [personEventRecords, familyEventRecords, loading]);

  const reload = useCallback(() => {
    reloadPersonEvents();
    reloadFamilyEvents();
  }, [reloadPersonEvents, reloadFamilyEvents]);

  useEffect(() => {
    if (!queryEventId) {
      setQueryMessage(null);
      return;
    }
    if (events.length === 0) return;
    const target = events.find((event) => event.recordName === queryEventId);
    if (target) {
      setActiveId(queryEventId);
      if (kindFilter !== 'all' && kindFilter !== target.recordType) setKindFilter(target.recordType);
      setQueryMessage(null);
    } else {
      setQueryMessage(t('eventEditor.linkNotFound'));
    }
  }, [events, kindFilter, queryEventId, t]);

  useEffect(() => {
    const explicitKind = searchParams.get('kind');
    if (explicitKind === 'all' || explicitKind === 'PersonEvent' || explicitKind === 'FamilyEvent') {
      if (explicitKind !== kindFilter) setKindFilter(explicitKind);
      return;
    }
  }, [kindFilter, searchParams]);

  useEffect(() => {
    if (!activeId) return;
    const ev = events.find((e) => e.recordName === activeId);
    if (!ev) return;
    setValues({
      conclusionType: refToRecordName(ev.fields?.conclusionType?.value) || ev.fields?.conclusionType?.value || ev.fields?.eventType?.value || '',
      conclusionTypeLabel: eventType(ev),
      date: ev.fields?.date?.value || '',
      time: ev.fields?.time?.value || '',
      address: ev.fields?.address?.value || '',
      agency: ev.fields?.agency?.value || ev.fields?.authority?.value || '',
      cause: ev.fields?.cause?.value || '',
      description: ev.fields?.description?.value || ev.fields?.userDescription?.value || '',
      isPrivate: !!ev.fields?.isPrivate?.value,
      personRef: refToRecordName(ev.fields?.person?.value) || '',
      familyRef: refToRecordName(ev.fields?.family?.value) || '',
      placeRef:
        refToRecordName(ev.fields?.place?.value) ||
        refToRecordName(ev.fields?.assignedPlace?.value) ||
        '',
      placeName: placeDisplayName(placeRecords.find((place) => place.recordName === (
        refToRecordName(ev.fields?.place?.value) || refToRecordName(ev.fields?.assignedPlace?.value)
      ))) || ev.fields?.placeName?.value || '',
      placeDetail: ev.fields?.placeDetail?.value || ev.fields?.placeDescription?.value || '',
    });
  }, [activeId, events, placeRecords]);

  const persistEvent = useCallback(async (ev, saveValues, placeRef) => {
    const refFields = { place: 'Place' };
    if (ev.recordType === 'PersonEvent' && saveValues.personRef) refFields.person = 'Person';
    if (ev.recordType === 'FamilyEvent' && saveValues.familyRef) refFields.family = 'Family';
    const next = applyValuesToRecord(ev, {
      date: saveValues.date,
      time: saveValues.time,
      address: saveValues.address,
      agency: saveValues.agency,
      cause: saveValues.cause,
      description: saveValues.description,
      placeDetail: saveValues.placeDetail?.trim(),
      place: placeRef,
      person: saveValues.personRef,
      family: saveValues.familyRef,
    }, { fields: ['date', 'time', 'address', 'agency', 'cause', 'description', 'placeDetail'], refFields });
    delete next.fields.assignedPlace;
    delete next.fields.placeName;
    delete next.fields.authority;
    const typeOptions = ev.recordType === 'FamilyEvent' ? types.Family : types.Person;
    const chosenType = typeOptions.find((type) => [type.id, type.label, type.stored].includes(saveValues.conclusionType));
    if (chosenType) {
      next.fields.conclusionType = writeRef(chosenType.id, ev.recordType === 'FamilyEvent' ? 'ConclusionFamilyEventType' : 'ConclusionPersonEventType');
      next.fields.eventType = stringField(chosenType.stored);
    } else if (saveValues.conclusionType) {
      delete next.fields.conclusionType;
      next.fields.eventType = stringField(saveValues.conclusionType);
    } else {
      delete next.fields.conclusionType;
      delete next.fields.eventType;
    }
    if (saveValues.isPrivate) next.fields.isPrivate = { value: true, type: 'BOOLEAN' };
    else delete next.fields.isPrivate;

    await saveWithChangeLog(next);
    setSaving(false);
    setStatus(t('common.saved'));
    setTimeout(() => setStatus(null), 1500);
  }, [types, t]);

  const onSave = useCallback(async () => {
    const ev = events.find((event) => event.recordName === activeId);
    if (!ev) return;
    if (isRecordLocked(ev)) {
      setStatus(t('eventEditor.unlockBeforeSave'));
      return;
    }

    const saveValues = { ...values };
    const typedName = String(saveValues.placeName || '').trim();
    const currentPlaceRef = refToRecordName(ev.fields?.place?.value) || refToRecordName(ev.fields?.assignedPlace?.value) || '';
    const currentPlace = places.find((place) => place.recordName === currentPlaceRef) || null;
    const matchingPlace = typedName ? places.find((place) => placeDisplayName(place).trim().toLocaleLowerCase() === typedName.toLocaleLowerCase()) : null;

    if (!typedName) {
      setSaving(true);
      await persistEvent(ev, saveValues, '');
      return;
    }
    if (matchingPlace && matchingPlace.recordName !== currentPlaceRef) {
      setSaving(true);
      await persistEvent(ev, saveValues, matchingPlace.recordName);
      return;
    }
    if (!currentPlace) {
      setSaving(true);
      const created = clonePlaceRecord({ fields: {} }, typedName, generateId('place'));
      await createWithChangeLog(created);
      await persistEvent(ev, saveValues, created.recordName);
      return;
    }
    if (typedName === placeDisplayName(currentPlace).trim()) {
      setSaving(true);
      await persistEvent(ev, saveValues, currentPlace.recordName);
      return;
    }

    const otherReferenceCount = countOtherEventPlaceReferences(events, currentPlace.recordName, ev.recordName);
    if (otherReferenceCount > 0) {
      setPendingPlaceEdit({ ev, saveValues, place: currentPlace, newName: typedName, otherReferenceCount });
      return;
    }

    setSaving(true);
    await saveWithChangeLog(renamePlaceRecord(currentPlace, typedName));
    await persistEvent(ev, saveValues, currentPlace.recordName);
  }, [activeId, events, persistEvent, places, t, values]);

  const finishSharedPlaceEdit = useCallback(async (choice) => {
    const pending = pendingPlaceEdit;
    if (!pending) return;
    setPendingPlaceEdit(null);
    setSaving(true);
    if (choice === 'rename') {
      await saveWithChangeLog(renamePlaceRecord(pending.place, pending.newName));
      await persistEvent(pending.ev, pending.saveValues, pending.place.recordName);
      return;
    }
    const clone = clonePlaceRecord(pending.place, pending.newName, generateId('place'));
    await createWithChangeLog(clone);
    await persistEvent(pending.ev, pending.saveValues, clone.recordName);
  }, [pendingPlaceEdit, persistEvent]);

  const onCreate = useCallback(async (kind) => {
    const record = createRecordEnvelope(kind, kind === 'PersonEvent' ? 'pe' : 'fe');
    await createWithChangeLog(record);
    setActiveId(record.recordName);
  }, []);

  const onDelete = useCallback(async () => {
    const ev = events.find((e) => e.recordName === activeId);
    if (!ev) return;
    if (isRecordLocked(ev)) {
      setStatus(t('editor.unlockBeforeDeleting'));
      return;
    }
    if (!(await confirmDelete(modal, t('eventEditor.deleteConfirm'), { title: t('eventEditor.deleteTitle'), okLabel: t('common.delete'), destructive: true }))) return;
    // No setActiveId here: the events-sync effect drops the deleted id and
    // reselects the first remaining event once the cache refreshes.
    await deleteWithChangeLog(ev.recordName, ev.recordType);
  }, [activeId, events, modal, t]);

  const filtered = events.filter((e) => {
    if (kindFilter === 'all') return true;
    return e.recordType === kindFilter;
  });

  const personByName = React.useMemo(() => new Map(persons.map((p) => [p.recordName, p])), [persons]);
  const familyByName = React.useMemo(() => new Map(families.map((f) => [f.recordName, f])), [families]);

  const personOptions = useMemo(() => persons
    .map((person) => ({ value: person.recordName, label: personDisplayName(person) }))
    .sort((a, b) => compareStrings(a.label, b.label)), [persons]);
  const familyOptions = useMemo(() => families
    .map((family) => ({ value: family.recordName, label: familyLabel(family, personByName) || t('families.partnersUnknown') }))
    .sort((a, b) => compareStrings(a.label, b.label)), [families, personByName, t]);

  const eventSubjectLabel = useCallback((event) => {
    if (event.recordType === 'PersonEvent') {
      return personDisplayName(personByName.get(readRef(event.fields?.person))) || '';
    }
    const family = familyByName.get(readRef(event.fields?.family));
    return family ? familyLabel(family, personByName) : '';
  }, [familyByName, personByName]);
  const placeByName = useMemo(() => new Map(placeRecords.map((place) => [place.recordName, place])), [placeRecords]);
  const eventPlaceLabel = useCallback((event) => (
    event.fields?.placeName?.value
      || placeDisplayName(placeByName.get(readRef(event.fields?.place) || readRef(event.fields?.assignedPlace)))
      || event.fields?.placeDetail?.value
      || ''
  ), [placeByName]);
  const listColumns = useMemo(() => [
    { key: 'type', label: t('eventEditor.type'), alwaysVisible: true, exportValue: (event) => eventType(event) || t('eventEditor.eventFallback') },
    { key: 'date', label: t('eventEditor.date'), exportValue: (event) => event.fields?.date?.value || '' },
    { key: 'subject', label: t('eventEditor.subject'), exportValue: eventSubjectLabel },
    { key: 'kind', label: t('eventEditor.kind'), defaultVisible: false, exportValue: (event) => event.recordType === 'PersonEvent' ? t('eventEditor.personEvent') : t('eventEditor.familyEvent') },
    { key: 'place', label: t('eventEditor.place'), defaultVisible: false, exportValue: eventPlaceLabel },
    { key: 'description', label: t('eventEditor.description'), defaultVisible: false, exportValue: (event) => event.fields?.description?.value || event.fields?.userDescription?.value || '' },
    { key: 'private', label: t('lists.columnLabels.private'), defaultVisible: false, exportValue: (event) => !!event.fields?.isPrivate?.value },
    { key: 'recordId', label: t('lists.columnLabels.recordId'), defaultVisible: false, exportValue: (event) => event.recordName },
  ], [eventPlaceLabel, eventSubjectLabel, t]);
  const columnVisibility = useColumnVisibility('events', listColumns);
  const scoped = useScopedRows(filtered, {
    entityType: kindFilter === 'PersonEvent' || kindFilter === 'FamilyEvent' ? kindFilter : 'Event',
    rowIds: (event) => event.recordName,
  });
  const eventSortOptions = useMemo(() => [
    { key: 'date', label: t('eventEditor.date'), compare: (a, b) => compareListValues(dateSortValue(a.fields?.date?.value), dateSortValue(b.fields?.date?.value), 'desc') },
    { key: 'typeName', label: t('eventEditor.type'), compare: (a, b) => compareListValues(eventType(a), eventType(b), 'asc', compareStrings) },
    { key: 'subject', label: t('eventEditor.subject'), compare: (a, b) => compareListValues(eventSubjectLabel(a), eventSubjectLabel(b), 'asc', compareStrings) },
    { key: 'kind', label: t('eventEditor.kind'), compare: (a, b) => a.recordType.localeCompare(b.recordType) },
  ], [eventSubjectLabel, t]);
  const sortProfile = useSortProfile('events', eventSortOptions, 'date');
  const sortedEvents = sortProfile.sort(scoped.rows);
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    { key: 'kind', label: t('eventEditor.kind'), getGroup: (event) => event.recordType === 'PersonEvent' ? t('eventEditor.personEvents') : t('eventEditor.familyEvents') },
    { key: 'type', label: t('eventEditor.type'), getGroup: (event) => eventType(event) || t('eventEditor.eventFallback') },
    { key: 'year', label: t('lists.groups.year'), getGroup: (event) => {
      const year = yearFromListDate(event.fields?.date?.value);
      return year ? String(year) : t('lists.groups.unknownDate');
    } },
  ], [t]);
  const groupProfile = useGroupProfile('events', groupOptions);
  const eventIds = useMemo(() => sortedEvents.map((event) => event.recordName), [sortedEvents]);
  const selection = useListSelection(eventIds);
  const eventTypeFor = useCallback((id) => events.find((event) => event.recordName === id)?.recordType || 'PersonEvent', [events]);

  const shows = columnVisibility.isVisible;
  const renderRow = (e) => {
    const type = eventType(e) || t('eventEditor.eventFallback');
    const subject = shows('subject') ? eventSubjectLabel(e) : '';
    return (
      <ListRowText
        title={subject || type}
        meta={[
          subject && type,
          shows('date') && formatEventDate(e.fields?.date?.value),
          shows('kind') && (e.recordType === 'PersonEvent' ? t('glossary.person') : t('glossary.family')),
          shows('place') && eventPlaceLabel(e),
          shows('description') && (e.fields?.description?.value || e.fields?.userDescription?.value),
          shows('recordId') && e.recordName,
        ]}
        trailing={shows('private') && e.fields?.isPrivate?.value ? <Lock size={14} className="shrink-0 text-muted-foreground" aria-label={t('lists.columnLabels.private')} /> : null}
      />
    );
  };
  const searchText = useCallback((event) => [
    eventType(event),
    eventSubjectLabel(event),
    eventPlaceLabel(event),
    event.fields?.date?.value,
    formatEventDate(event.fields?.date?.value),
    ...['description', 'userDescription', 'address', 'agency', 'authority', 'cause'].map((name) => event.fields?.[name]?.value),
  ].filter(Boolean).join(' '), [eventPlaceLabel, eventSubjectLabel]);

  const filterControls = (
    <>
      {fixedKind ? null : (
        <FilterSelect
          label={t('eventEditor.kind')}
          value={kindFilter}
          onChange={setKindFilter}
          options={[
            { value: 'all', label: t('eventEditor.allEvents') },
            { value: 'PersonEvent', label: t('eventEditor.personEvents') },
            { value: 'FamilyEvent', label: t('eventEditor.familyEvents') },
          ]}
        />
      )}
      <ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} />
      <SortField value={sortProfile.sortKey} onChange={sortProfile.setSortKey} options={eventSortOptions.map((option) => ({ value: option.key, label: option.label }))} />
      <GroupBySelect value={groupProfile.groupKey} onChange={groupProfile.setGroupKey} options={groupOptions} />
      <ColumnField columns={listColumns} isVisible={columnVisibility.isVisible} onToggle={columnVisibility.toggle} onReset={columnVisibility.resetToDefaults} label={t('lists.rowDetails')} />
    </>
  );

  const createKind = fixedKind || (kindFilter === 'FamilyEvent' ? 'FamilyEvent' : 'PersonEvent');
  const primaryAction = {
    label: createKind === 'FamilyEvent' ? t('eventEditor.newFamilyEvent') : t('eventEditor.newPersonEvent'),
    icon: Plus,
    onClick: () => onCreate(createKind),
  };
  const menuItems = fixedKind ? [] : KINDS.filter((kind) => kind !== createKind).map((kind) => ({
    key: kind,
    label: kind === 'FamilyEvent' ? t('eventEditor.newFamilyEvent') : t('eventEditor.newPersonEvent'),
    icon: Plus,
    onSelect: async () => { await onCreate(kind); setOpenRequest(kind + Date.now()); },
  }));

  const active = events.find((e) => e.recordName === activeId);
  const editableSnapshot = useMemo(() => ({ activeFields: active?.fields || {}, values }), [active, values]);
  const dirty = useDirtyBaseline(editableSnapshot, {
    recordKey: active?.recordName,
    reloadKey: loadSeq,
    enabled: !!active && !saving,
  });
  useSaveShortcut(onSave, { enabled: !!active && !saving && !isRecordLocked(active) && dirty });
  const onToggleLock = useRecordLock({
    record: active,
    setRecord: (next) => setEvents((rows) => rows.map((row) => row.recordName === next.recordName ? next : row)),
    setSaving,
    reload,
  });
  const availableTypes = active?.recordType === 'FamilyEvent' ? types.Family : types.Person;

  const set = (patch) => setValues((current) => ({ ...current, ...patch }));
  const locked = isRecordLocked(active);

  const detail = active ? (
    <RecordPane
      title={eventSubjectLabel(active) || eventType(active) || t('eventEditor.eventFallback')}
      record={active}
      status={status}
      dirty={dirty}
      saving={saving}
      onSave={onSave}
      onDelete={onDelete}
      onToggleLock={onToggleLock}
      menuItems={[
        { label: t('eventEditor.relatedMedia'), icon: Images, onClick: () => navigate(`/views/media-gallery?targetId=${encodeURIComponent(active.recordName)}&targetType=${active.recordType}`) },
        { label: t('stories.createForEvent'), icon: BookOpenText, onClick: () => navigate(`/stories?createFromEvent=1&eventId=${encodeURIComponent(active.recordName)}`) },
      ]}
    >
      {queryMessage ? <p role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive-text">{queryMessage}</p> : null}
      <fieldset disabled={locked} className="contents">
        <PaneCard>
          <PaneGrid>
            <PaneField label={t('eventEditor.type')} hint={t('eventEditor.typeHint')}>
              <Input
                list="event-types"
                dir="auto"
                value={values.conclusionTypeLabel || values.conclusionType || ''}
                onChange={(e) => set({ conclusionType: e.target.value, conclusionTypeLabel: '' })}
              />
            </PaneField>
            <datalist id="event-types">
              {availableTypes.map((type) => <option key={type.id} value={type.label} />)}
            </datalist>
            <PaneField label={t('eventEditor.date')}>
              <DatePicker value={values.date ?? ''} onChange={(date) => set({ date })} disabled={locked} />
            </PaneField>
            {active.recordType === 'PersonEvent' ? (
              <PaneField label={t('glossary.person')}>
                <RecordPicker value={values.personRef} onChange={(personRef) => set({ personRef })} options={personOptions} disabled={locked} title={t('glossary.person')} placeholder={t('eventEditor.noPerson')} clearLabel={t('eventEditor.noPerson')} />
              </PaneField>
            ) : (
              <PaneField label={t('glossary.family')}>
                <RecordPicker value={values.familyRef} onChange={(familyRef) => set({ familyRef })} options={familyOptions} disabled={locked} title={t('glossary.family')} placeholder={t('eventEditor.noFamily')} clearLabel={t('eventEditor.noFamily')} />
              </PaneField>
            )}
            <PaneField label={t('eventEditor.place')} hint={t('eventEditor.placeHint')}>
              <Input list="event-places" dir="auto" value={values.placeName ?? ''} onChange={(e) => set({ placeName: e.target.value })} />
            </PaneField>
            <datalist id="event-places">
              {places.map((place) => <option key={place.recordName} value={placeDisplayName(place)} />)}
            </datalist>
            <PaneField label={t('eventEditor.placeDetail')}>
              <Input dir="auto" value={values.placeDetail ?? ''} onChange={(e) => set({ placeDetail: e.target.value })} placeholder={t('eventEditor.placeDetailPlaceholder')} />
            </PaneField>
            <PaneField label={t('eventEditor.time')}>
              <Input type="time" step="1" value={values.time ?? ''} onChange={(e) => set({ time: e.target.value })} />
            </PaneField>
            <PaneField label={t('eventEditor.address')}>
              <Input dir="auto" value={values.address ?? ''} onChange={(e) => set({ address: e.target.value })} />
            </PaneField>
            <PaneField label={t('eventEditor.agency')}>
              <Input dir="auto" value={values.agency ?? ''} onChange={(e) => set({ agency: e.target.value })} />
            </PaneField>
            <PaneField label={t('eventEditor.cause')}>
              <Input dir="auto" value={values.cause ?? ''} onChange={(e) => set({ cause: e.target.value })} />
            </PaneField>
          </PaneGrid>
          <PaneField label={t('eventEditor.description')}>
            <Textarea dir="auto" rows={4} value={values.description ?? ''} onChange={(e) => set({ description: e.target.value })} />
          </PaneField>
          <Switch label={t('eventEditor.private')} checked={!!values.isPrivate} onChange={(isPrivate) => set({ isPrivate })} disabled={locked} className={paneSwitchClass} />
        </PaneCard>
        <PaneCard title={t('editor.person.sourceCitations')}>
          <SourceCitationsEditor
            key={`sources-${active.recordName}`}
            ownerRecordName={active.recordName}
            ownerRecordType={active.recordType}
            ownerRole="target"
            onChanged={reload}
          />
        </PaneCard>
        <PaneCard title={t('editor.person.notes')}>
          <NotesEditor
            key={`notes-${active.recordName}`}
            ownerRecordName={active.recordName}
            ownerRecordType={active.recordType}
            onChanged={reload}
          />
        </PaneCard>
      </fieldset>
    </RecordPane>
  ) : queryMessage ? <p role="alert" className="p-4 text-sm text-destructive-text">{queryMessage}</p> : null;

  const kindFiltered = !fixedKind && kindFilter !== 'all';
  return (
    <>
      {pendingPlaceEdit && (
        <SharedPlaceEditSheet
          oldName={placeDisplayName(pendingPlaceEdit.place)}
          newName={pendingPlaceEdit.newName}
          otherReferenceCount={pendingPlaceEdit.otherReferenceCount}
          onRename={() => finishSharedPlaceEdit('rename')}
          onCreateNew={() => finishSharedPlaceEdit('clone')}
          onCancel={() => setPendingPlaceEdit(null)}
        />
      )}
      <MasterDetailList
        title={fixedKind === 'FamilyEvent' ? t('eventEditor.familyEvents') : t('eventEditor.events')}
        total={fixedKind ? filtered.length : events.length}
        items={sortedEvents}
        activeId={activeId}
        onPick={setActiveId}
        renderRow={renderRow}
        searchText={searchText}
        placeholder={t('eventEditor.search')}
        detail={detail}
        filters={filterControls}
        filterCount={[kindFiltered, scoped.scopeId].filter(Boolean).length}
        onResetFilters={() => { if (!fixedKind) setKindFilter('all'); scoped.setScopeId(''); }}
        menuItems={menuItems}
        exportColumns={listColumns}
        exportName="events"
        primaryAction={primaryAction}
        openRequest={openRequest}
        groupBy={groupProfile.activeGroup?.key === 'none' ? null : groupProfile.activeGroup}
        emptyIcon={CalendarDays}
        emptyTitle={t('eventEditor.emptyTitle')}
        emptyHint={t('eventEditor.emptyHint')}
        emptyAction={primaryAction}
        selection={selection}
        bulkBar={(
          <RecordBulkBar
            selection={selection}
            recordType={eventTypeFor}
            onDeleted={(ids) => {
              if (ids.includes(activeId)) setActiveId(null);
              reload();
            }}
            exportRows={sortedEvents}
            exportColumns={listColumns}
            exportFilename="events-selected"
          />
        )}
      />
    </>
  );
}
