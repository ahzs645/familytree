/**
 * Every change the app makes to a tree. Record shapes, id prefixes and
 * change-log entries follow the web editors, so a file edited here opens there
 * and the other way round.
 */
import { getAppDataClient } from '@core/data/AppDataClient.js';
import { saveWithChangeLog } from '@core/changeLog.js';
import { generateId } from '@core/ids.js';
import { refToRecordName, refValue } from '@core/recordRef.js';
import { applyValuesToRecord, createWithChangeLog, deleteWithChangeLog, stringField } from '@core/recordWrite.js';
import { linkExistingRelative } from '@core/relativeLinks.js';
import { deleteFamily as removeFamily, deletePerson as removePerson } from '@core/subtree.js';
import { normalizeConclusionTypeId } from '@core/catalogs.js';
import { clonePlaceRecord } from '@core/eventPlaceEdit.js';
import { isRecordLocked } from '@core/recordLock.js';
import type { FieldEnvelope, TreeRecord } from './records';

const db = () => getAppDataClient().records as unknown as {
  get(id: string): Promise<TreeRecord | undefined>;
  query(type: string, options?: object): Promise<{ records: TreeRecord[] }>;
};

const reference = (id: string, type: string): FieldEnvelope => ({ value: refValue(id, type), type: 'REFERENCE' });
const boolean = (value: boolean): FieldEnvelope => ({ value, type: 'BOOLEAN' });
const save = (record: TreeRecord) => saveWithChangeLog(record as never) as unknown as Promise<TreeRecord>;
const create = (record: TreeRecord) => createWithChangeLog(record as never) as unknown as Promise<TreeRecord>;

export class LockedError extends Error {}

async function editable(id: string): Promise<TreeRecord> {
  const record = await db().get(id);
  if (!record) throw new Error('This record no longer exists.');
  if (isRecordLocked(record as never)) throw new LockedError(id);
  return record;
}

// -- People --

export type Relation = 'parent' | 'spouse' | 'child' | 'sibling';

export interface PersonValues {
  namePrefix: string;
  firstName: string;
  nameMiddle: string;
  lastName: string;
  nameSuffix: string;
  /** 0 male, 1 female, 2 unknown, 3 intersex. */
  gender: number;
  isDeceased: boolean;
  isPrivate: boolean;
  isStartPerson: boolean;
}

export const NAME_FIELDS = ['namePrefix', 'firstName', 'nameMiddle', 'lastName', 'nameSuffix'] as const;

function applyPerson(record: TreeRecord, values: PersonValues): TreeRecord {
  const trimmed = Object.fromEntries(NAME_FIELDS.map((name) => [name, values[name].trim()]));
  const next = applyValuesToRecord(record as never, trimmed, { fields: [...NAME_FIELDS] }) as unknown as TreeRecord;
  const fullName = `${trimmed.firstName} ${trimmed.lastName}`.trim();
  if (fullName) next.fields.cached_fullName = { value: fullName, type: 'STRING' };
  else delete next.fields.cached_fullName;
  next.fields.gender = { value: values.gender, type: 'INT64' };
  for (const flag of ['isDeceased', 'isPrivate', 'isStartPerson'] as const) {
    // Flags that were never set stay absent rather than appearing as edits.
    if (values[flag] || next.fields[flag]) next.fields[flag] = boolean(values[flag]);
  }
  return next;
}

/** One tree has one start person. */
async function clearOtherStartPersons(id: string) {
  const { records } = await db().query('Person', { limit: 100_000 });
  for (const record of records) {
    if (record.recordName !== id && record.fields.isStartPerson?.value) {
      await save({ ...record, fields: { ...record.fields, isStartPerson: boolean(false) } });
    }
  }
}

export interface PersonLink {
  /** What the new person is to the existing one. */
  relation: Relation;
  personId: string;
  partnerId?: string | null;
}

export async function createPerson(values: PersonValues, link?: PersonLink, dates: { birth?: string; death?: string } = {}): Promise<string> {
  const record = applyPerson({ recordName: generateId('person'), recordType: 'Person', fields: {} }, values);
  await create(record);
  if (values.isStartPerson) await clearOtherStartPersons(record.recordName);
  if (dates.birth?.trim()) await saveEvent({ ...EMPTY_EVENT, kind: 'person', subjectId: record.recordName, type: 'Birth', date: dates.birth });
  if (dates.death?.trim()) await saveEvent({ ...EMPTY_EVENT, kind: 'person', subjectId: record.recordName, type: 'Death', date: dates.death });
  if (link) await linkRelative(link.personId, record.recordName, link.relation, link.partnerId);
  return record.recordName;
}

export async function updatePerson(id: string, values: PersonValues) {
  await save(applyPerson(await editable(id), values));
  if (values.isStartPerson) await clearOtherStartPersons(id);
}

export async function deletePerson(id: string) {
  await editable(id);
  await removePerson(id);
}

export async function linkRelative(personId: string, relativeId: string, relation: Relation, partnerId?: string | null) {
  await linkExistingRelative(personId, relativeId, relation, (partnerId ? { partnerId } : {}) as never);
}

export async function deleteFamily(id: string) {
  await editable(id);
  await removeFamily(id);
}

/** Takes someone out of a family, as a partner or as a child. The person stays. */
export async function removeFromFamily(familyId: string, personId: string) {
  const family = await editable(familyId);
  const relations = (await db().query('ChildRelation', { referenceField: 'family', referenceValue: familyId, limit: 100_000 })).records;
  const own = relations.filter((relation) => refToRecordName(relation.fields.child?.value) === personId);
  for (const relation of own) await deleteWithChangeLog(relation.recordName, 'ChildRelation');

  const fields = { ...family.fields };
  for (const slot of ['man', 'woman']) {
    if (refToRecordName(fields[slot]?.value) === personId) delete fields[slot];
  }
  const partners = [fields.man, fields.woman].filter(Boolean).length;
  const children = relations.length - own.length;
  // A union without partners, or one parent with no child, says nothing.
  if ((partners === 0 && children < 2) || (partners === 1 && children === 0)) await removeFamily(familyId);
  else if (Object.keys(fields).length !== Object.keys(family.fields).length) await save({ ...family, fields });
}

// -- Events --

export interface EventValues {
  id?: string;
  kind: 'person' | 'family';
  subjectId: string;
  type: string;
  date: string;
  placeId: string | null;
  /** Typed name of a place that does not exist yet. */
  newPlace: string;
  description: string;
  cause: string;
}

export const EMPTY_EVENT: Pick<EventValues, 'date' | 'placeId' | 'newPlace' | 'description' | 'cause'> = {
  date: '', placeId: null, newPlace: '', description: '', cause: '',
};

/** The type record already in the file when there is one, as the web editor does. */
async function typeReference(kind: EventValues['kind'], type: string): Promise<FieldEnvelope> {
  const recordType = kind === 'person' ? 'ConclusionPersonEventType' : 'ConclusionFamilyEventType';
  const { records } = await db().query(recordType, { limit: 10_000 });
  const match = records.find((record) => normalizeConclusionTypeId(record.recordName) === type);
  return reference(match?.recordName ?? type, recordType);
}

export async function createPlace(name: string): Promise<string> {
  const record = clonePlaceRecord({ fields: {} }, name.trim(), generateId('place')) as unknown as TreeRecord;
  await create(record);
  return record.recordName;
}

/** Lists and the tree read these dates from the person or family itself. */
const CACHED: Record<string, { kind: EventValues['kind']; field: string; fallback: string }> = {
  Birth: { kind: 'person', field: 'cached_birthDate', fallback: 'birthDate' },
  Death: { kind: 'person', field: 'cached_deathDate', fallback: 'deathDate' },
  Marriage: { kind: 'family', field: 'cached_marriageDate', fallback: 'marriageDate' },
};

async function syncCachedDate(kind: EventValues['kind'], subjectId: string, type: string) {
  const cached = CACHED[type];
  if (!cached || cached.kind !== kind) return;
  const subject = await db().get(subjectId);
  if (!subject) return;
  const { records } = await db().query(kind === 'person' ? 'PersonEvent' : 'FamilyEvent', {
    referenceField: kind, referenceValue: subjectId, limit: 1000,
  });
  const own = records.filter((record) => normalizeConclusionTypeId(record.fields.conclusionType?.value ?? record.fields.eventType?.value) === type);
  const date = own.map((record) => String(record.fields.date?.value ?? '').trim()).find(Boolean) ?? '';
  const current = String(subject.fields[cached.field]?.value ?? '');
  const deceased = type === 'Death' && own.length > 0 && !subject.fields.isDeceased?.value;
  if (current === date && !deceased) return;
  const fields = { ...subject.fields };
  if (date) fields[cached.field] = { value: date, type: 'STRING' };
  else {
    delete fields[cached.field];
    delete fields[cached.fallback];
  }
  if (deceased) fields.isDeceased = boolean(true);
  await save({ ...subject, fields });
}

export async function saveEvent(values: EventValues): Promise<string> {
  const recordType = values.kind === 'person' ? 'PersonEvent' : 'FamilyEvent';
  const existing = values.id ? await editable(values.id) : null;
  const previousType = existing ? normalizeConclusionTypeId(existing.fields.conclusionType?.value ?? existing.fields.eventType?.value) as string : '';
  const placeId = values.newPlace.trim() ? await createPlace(values.newPlace) : values.placeId;

  const record: TreeRecord = existing ?? {
    recordName: generateId(values.kind === 'person' ? 'pe' : 'fe'),
    recordType,
    fields: { [values.kind]: reference(values.subjectId, values.kind === 'person' ? 'Person' : 'Family') },
  };
  const fields = { ...record.fields };
  if (previousType !== values.type) {
    fields.conclusionType = await typeReference(values.kind, values.type);
    delete fields.eventType;
  }
  for (const [name, value] of [['date', values.date], ['description', values.description], ['cause', values.cause]] as const) {
    const field = stringField(value.trim()) as FieldEnvelope | null;
    if (field) fields[name] = field;
    else delete fields[name];
  }
  delete fields.userDescription;
  delete fields.assignedPlace;
  delete fields.placeName;
  if (placeId) fields.place = reference(placeId, 'Place');
  else delete fields.place;

  const next = { ...record, fields };
  await (existing ? save(next) : create(next));
  await syncCachedDate(values.kind, values.subjectId, values.type);
  if (previousType && previousType !== values.type) await syncCachedDate(values.kind, values.subjectId, previousType);
  return next.recordName;
}

export async function deleteEvent(id: string) {
  const record = await editable(id);
  const kind = record.recordType === 'FamilyEvent' ? 'family' : 'person';
  const type = normalizeConclusionTypeId(record.fields.conclusionType?.value ?? record.fields.eventType?.value) as string;
  const subjectId = refToRecordName(record.fields[kind]?.value) as string | null;
  await deleteWithChangeLog(id, record.recordType);
  if (subjectId) await syncCachedDate(kind, subjectId, type);
}

// -- Facts, names, notes --

export async function saveFact(personId: string, values: { id?: string; type: string; value: string; date: string }) {
  const existing = values.id ? await editable(values.id) : null;
  const record: TreeRecord = existing ?? {
    recordName: generateId('per'), recordType: 'PersonFact', fields: { person: reference(personId, 'Person') },
  };
  const next: TreeRecord = {
    ...record,
    fields: {
      ...record.fields,
      ...(normalizeConclusionTypeId(record.fields.conclusionType?.value) === values.type
        ? {} : { conclusionType: reference(values.type, 'ConclusionPersonFactType') }),
      description: { value: values.value.trim(), type: 'STRING' },
      date: { value: values.date.trim(), type: 'STRING' },
    },
  };
  await (existing ? save(next) : create(next));
}

export async function saveNote(personId: string, values: { id?: string; text: string }) {
  const existing = values.id ? await editable(values.id) : null;
  const record: TreeRecord = existing ?? {
    recordName: generateId('not'), recordType: 'Note', fields: { person: reference(personId, 'Person') },
  };
  const next: TreeRecord = { ...record, fields: { ...record.fields, text: { value: values.text.trim(), type: 'STRING' } } };
  await (existing ? save(next) : create(next));
}

export async function deleteRecord(id: string) {
  const record = await editable(id);
  await deleteWithChangeLog(id, record.recordType);
}

// -- Bookmarks and to-dos --

export async function setBookmarked(id: string, value: boolean) {
  const record = await editable(id);
  await save({ ...record, fields: { ...record.fields, isBookmarked: boolean(value) } });
}

export interface TodoValues {
  id?: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  dueDate: string;
  targetId?: string | null;
}

export async function saveTodo(values: TodoValues) {
  const existing = values.id ? await editable(values.id) : null;
  const record: TreeRecord = existing ?? { recordName: generateId('todo'), recordType: 'ToDo', fields: { type: { value: 'Research', type: 'STRING' } } };
  const description = values.description.trim();
  const next = applyValuesToRecord(record as never, {
    title: values.title.trim(), description, text: description, priority: values.priority, status: values.status, dueDate: values.dueDate.trim(),
  }, { fields: ['title', 'description', 'text', 'priority', 'status', 'dueDate'] }) as unknown as TreeRecord;
  await (existing ? save(next) : create(next));
  if (!existing && values.targetId) {
    const target = await db().get(values.targetId);
    if (target) {
      await create({
        recordName: generateId('tdr'),
        recordType: 'ToDoRelation',
        fields: {
          todo: reference(next.recordName, 'ToDo'),
          target: reference(target.recordName, target.recordType),
          targetType: { value: target.recordType, type: 'STRING' },
        },
      });
    }
  }
}

export async function setTodoDone(id: string, done: boolean) {
  const record = await editable(id);
  await save({ ...record, fields: { ...record.fields, status: { value: done ? 'Done' : 'Open', type: 'STRING' } } });
}

export async function deleteTodo(id: string) {
  const { records } = await db().query('ToDoRelation', { referenceField: 'todo', referenceValue: id, limit: 10_000 });
  for (const relation of records) await deleteWithChangeLog(relation.recordName, 'ToDoRelation');
  await deleteRecord(id);
}
