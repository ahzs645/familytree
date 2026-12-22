/** Everything the read-only family page shows, as plain data. */
import { getAppDataClient } from './data/AppDataClient.js';
import { personSummary, sourceSummary } from '../models/index.js';
import { REFERENCE_NUMBER_FIELDS } from './catalogs.js';
import { resolveLabelDefinitions } from './labels.js';
import { LIMIT, createLoader, familyEventDate, flag, sortTimeline, text, typeOf } from './personProfile.js';
import { isShownRecord } from './privacy.js';
import { readRef } from './schema.js';

/** Returns null when the family does not exist. */
export async function loadFamilyProfile(familyId) {
  const db = getAppDataClient().records;
  const record = await db.get(familyId);
  if (!record || record.recordType !== 'Family') return null;

  const related = (type, field) => db
    .query(type, { referenceField: field, referenceValue: familyId, limit: LIMIT })
    .then((result) => result.records);
  const [childRelations, events, notes, labelRows, labelDefs, mediaRelations, sourceRelations, associates] = await Promise.all([
    related('ChildRelation', 'family'),
    related('FamilyEvent', 'family'),
    related('Note', 'family'),
    related('LabelRelation', 'targetFamily'),
    db.query('Label', { limit: LIMIT }).then((result) => resolveLabelDefinitions(result.records)),
    related('MediaRelation', 'target'),
    related('SourceRelation', 'target'),
    related('AssociateRelation', 'sourceFamily'),
  ]);
  const { load, placeName, targets } = createLoader(db);

  // A partner is a person, a private person ("hidden"), or not recorded (null).
  const partner = async (field) => {
    const id = readRef(record.fields?.[field]);
    const person = await load(id);
    if (!person) return { person: null, hidden: false };
    return isShownRecord(person) ? { person: personSummary(person), hidden: false } : { person: null, hidden: true };
  };
  const childOrder = (relation) => relation.fields?.order?.value ?? 0;
  const children = await Promise.all(
    [...childRelations].sort((a, b) => childOrder(a) - childOrder(b)).map(async (relation) => ({
      record: await load(readRef(relation.fields?.child)),
      // Only what is worth saying: empty means a child by birth.
      fatherRelation: text(relation, 'fatherRelationType'),
      motherRelation: text(relation, 'motherRelationType'),
    })),
  );
  const labelIds = new Set(labelRows.map((row) => readRef(row.fields?.label)));

  return {
    id: familyId,
    record,
    man: await partner('man'),
    woman: await partner('woman'),
    marriageDate: text(record, 'cached_marriageDate'),
    isMarried: flag(record, 'isMarried'),
    isBookmarked: flag(record, 'isBookmarked'),
    isPrivate: flag(record, 'isPrivate'),
    children: children.filter((child) => child.record && isShownRecord(child.record))
      .map(({ record: child, ...relation }) => ({ ...relation, person: personSummary(child) })),
    timeline: sortTimeline(await Promise.all(events.map(async (event) => ({
      id: event.recordName,
      kind: 'familyEvent',
      type: typeOf(event),
      date: familyEventDate(event, record),
      time: text(event, 'time'),
      place: await placeName(event),
      detail: [text(event, 'description', 'userDescription'), text(event, 'address'), text(event, 'agency', 'authority'), text(event, 'cause')]
        .filter(Boolean).join(' · '),
    })))),
    notes: notes.map((note) => ({ id: note.recordName, text: text(note, 'text', 'note') })).filter((note) => note.text),
    sources: (await targets(sourceRelations, 'source'))
      .map((source) => ({ id: source.recordName, title: sourceSummary(source)?.title || source.recordName })),
    media: await targets(mediaRelations, 'media'),
    associateCount: associates.length,
    labels: labelDefs.filter((label) => labelIds.has(label.id)),
    references: REFERENCE_NUMBER_FIELDS.map((field) => ({ ...field, value: text(record, field.id) })).filter((field) => field.value),
  };
}
