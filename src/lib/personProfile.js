/**
 * Everything the read-only person page shows, as plain data.
 *
 * Queries stay scoped to the one person (the editor's loadPersonEditorModel
 * scans the whole tree for evidence and pickers), because the Persons list
 * loads a profile for every row someone arrows through.
 */
import { getAppDataClient } from './data/AppDataClient.js';
import { queryMilkKinshipsForPerson } from '../components/personEditor/persistence.js';
import { personSummary, placeSummary, sourceSummary } from '../models/index.js';
import { REFERENCE_NUMBER_FIELDS } from './catalogs.js';
import { compareGenealogyDates } from './genealogyDate.js';
import { resolveLabelDefinitions } from './labels.js';
import { milkKinshipSummary } from './milkKinship.js';
import { buildPersonContext, getSiblings } from './personContext.js';
import { isPublicRecord } from './privacy.js';
import { readRef } from './schema.js';

export const LIMIT = 1000;
export const text = (record, ...names) => {
  for (const name of names) {
    const value = record?.fields?.[name]?.value;
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};
export const flag = (record, name) => Boolean(record?.fields?.[name]?.value);
export const typeOf = (record) => readRef(record.fields?.conclusionType) || text(record, 'eventType', 'type');

/** A wedding is often dated on the family and only placed by its event. */
export function familyEventDate(event, family) {
  return text(event, 'date') || (/^Marriage$/.test(typeOf(event)) ? text(family, 'cached_marriageDate') : '');
}

/** Reads each record once, however many entries point at it. */
export function createLoader(db) {
  const loaded = new Map();
  const load = (id) => {
    if (!id) return Promise.resolve(null);
    if (!loaded.has(id)) loaded.set(id, db.get(id));
    return loaded.get(id);
  };
  return {
    load,
    placeName: async (event) => {
      const place = await load(readRef(event.fields?.place) || readRef(event.fields?.assignedPlace));
      const summary = place ? placeSummary(place) : null;
      return summary?.displayName || summary?.name || text(event, 'placeName', 'assignedPlaceName');
    },
    targets: async (relations, field) => (await Promise.all(
      relations.map((relation) => load(readRef(relation.fields?.[field]))),
    )).filter(Boolean),
  };
}

/** Oldest first; people without a birth date keep their order, at the end. */
export function byBirth(a, b) {
  if (!a.birthDate || !b.birthDate) return Number(!a.birthDate) - Number(!b.birthDate);
  return compareGenealogyDates(a.birthDate, b.birthDate);
}

/**
 * The order a life is told in: dated entries by date, with the undated ones
 * after them but before the death. Birth leads whatever is dated.
 */
export function sortTimeline(entries) {
  const rank = ({ type }) => {
    if (/birth/i.test(type)) return 0;
    if (/death/i.test(type)) return 2;
    return /burial|cremation|funeral/i.test(type) ? 3 : 1;
  };
  const byDate = entries.filter((entry) => entry.date).sort((a, b) => compareGenealogyDates(a.date, b.date));
  const undated = entries.filter((entry) => !entry.date).sort((a, b) => rank(a) - rank(b));
  const births = undated.filter((entry) => rank(entry) === 0);
  const ends = undated.filter((entry) => rank(entry) >= 2);
  const others = undated.filter((entry) => rank(entry) === 1);
  const end = byDate.findIndex((entry) => rank(entry) >= 2);
  const cut = end < 0 ? byDate.length : end;
  return [...births, ...byDate.slice(0, cut), ...others, ...byDate.slice(cut), ...ends];
}

/** Returns null when the person does not exist or is private. */
export async function loadPersonProfile(personId, { includePrivate = false } = {}) {
  const db = getAppDataClient().records;
  const record = await db.get(personId);
  if (!record || record.recordType !== 'Person') return null;
  if (!includePrivate && !isPublicRecord(record)) return null;

  const related = (type, field) => db
    .query(type, { referenceField: field, referenceValue: personId, limit: LIMIT })
    .then((result) => result.records);
  const [
    context, siblings, events, facts, names, notes, labelRows, labelDefs,
    mediaRels, sourceRels, todoRels, storyRels, groupRels, tribeRels, milkRows,
  ] = await Promise.all([
    buildPersonContext(personId, { onScreen: true, includeSelf: includePrivate }),
    getSiblings(personId, { onScreen: true, includeSelf: includePrivate }),
    related('PersonEvent', 'person'),
    related('PersonFact', 'person'),
    related('AdditionalName', 'person'),
    related('Note', 'person'),
    related('LabelRelation', 'targetPerson'),
    db.query('Label', { limit: LIMIT }).then((result) => resolveLabelDefinitions(result.records)),
    related('MediaRelation', 'target'),
    related('SourceRelation', 'target'),
    related('ToDoRelation', 'target'),
    related('StoryRelation', 'target'),
    related('PersonGroupRelation', 'person'),
    related('TribalAffiliationRelation', 'person'),
    queryMilkKinshipsForPerson(db, personId),
  ]);

  const familyEvents = (await Promise.all((context?.families || []).map(async (union) => {
    const { records } = await db.query('FamilyEvent', {
      referenceField: 'family', referenceValue: union.family.recordName, limit: LIMIT,
    });
    return records.map((event) => ({ event, union }));
  }))).flat().filter(({ event }) => includePrivate || isPublicRecord(event));

  const { load, placeName, targets } = createLoader(db);
  const visible = (rows) => rows.filter((row) => includePrivate || isPublicRecord(row));

  const timeline = sortTimeline(await Promise.all([
    ...visible(events).map(async (event) => ({
      id: event.recordName,
      kind: 'event',
      type: typeOf(event),
      date: text(event, 'date'),
      time: text(event, 'time'),
      place: await placeName(event),
      detail: [text(event, 'description', 'userDescription'), text(event, 'address'), text(event, 'cause')].filter(Boolean).join(' · '),
    })),
    ...familyEvents.map(async ({ event, union }) => ({
      id: event.recordName,
      kind: 'familyEvent',
      type: typeOf(event),
      date: familyEventDate(event, union.family),
      place: await placeName(event),
      detail: text(event, 'description', 'userDescription'),
      partner: union.partner,
    })),
    ...visible(facts).filter((fact) => text(fact, 'date')).map(async (fact) => ({
      id: fact.recordName,
      kind: 'fact',
      type: typeOf(fact),
      date: text(fact, 'date'),
      place: '',
      detail: text(fact, 'description', 'value'),
    })),
  ]));

  const [sources, media, todos, stories, groups, tribes] = await Promise.all([
    targets(sourceRels, 'source'),
    targets(mediaRels, 'media'),
    targets(todoRels, 'todo'),
    targets(storyRels, 'story'),
    targets(groupRels, 'personGroup'),
    targets(tribeRels, 'affiliation'),
  ]);
  const milkPeople = new Map();
  for (const row of milkRows) {
    for (const field of ['child', 'nursingMother', 'milkFather']) {
      const id = readRef(row.fields?.[field]);
      const person = await load(id);
      if (person) milkPeople.set(id, personSummary(person));
    }
  }
  const labelIds = new Set(labelRows.map((row) => readRef(row.fields?.label)));
  const titled = (rows) => rows.map((row) => ({ id: row.recordName, title: text(row, 'title', 'name', 'cached_name', 'affiliationName') || row.recordName }));

  return {
    record,
    summary: personSummary(record),
    isBookmarked: flag(record, 'isBookmarked'),
    isStartPerson: flag(record, 'isStartPerson'),
    isPrivate: flag(record, 'isPrivate'),
    outsideFamily: flag(record, 'fromOutsideFamily'),
    isDeceased: flag(record, 'isDeceased'),
    parents: (context?.parents || []).map((family) => ({
      familyId: family.family.recordName,
      father: family.man,
      mother: family.woman,
      // Recorded, but a private record the reader has chosen not to see.
      fatherHidden: !family.man && Boolean(readRef(family.family.fields?.man)),
      motherHidden: !family.woman && Boolean(readRef(family.family.fields?.woman)),
    })),
    siblings: siblings.sort(byBirth),
    unions: (context?.families || []).map((family) => ({
      familyId: family.family.recordName,
      partner: family.partner,
      partnerHidden: !family.partner && Boolean(readRef(family.family.fields?.man) && readRef(family.family.fields?.woman)),
      marriageDate: family.familySummary?.marriageDate || '',
      children: [...family.children].sort(byBirth),
    })),
    timeline,
    facts: visible(facts).filter((fact) => !text(fact, 'date')).map((fact) => ({
      id: fact.recordName, type: typeOf(fact), value: text(fact, 'description', 'value'),
    })),
    names: names.map((name) => ({ id: name.recordName, type: typeOf(name), value: text(name, 'name', 'value') })).filter((name) => name.value),
    notes: visible(notes).map((note) => ({ id: note.recordName, text: text(note, 'text', 'note') })).filter((note) => note.text),
    sources: sources.map((source) => ({ id: source.recordName, title: sourceSummary(source)?.title || source.recordName })),
    media,
    todos: titled(todos),
    stories: titled(stories),
    groups: titled(groups),
    tribes: titled(tribes),
    labels: labelDefs.filter((label) => labelIds.has(label.id)),
    milk: milkRows.map((row) => milkKinshipSummary(row, milkPeople)),
    grave: {
      cemetery: text(record, 'cemetery'),
      location: text(record, 'cemeteryLocation'),
      number: text(record, 'graveNumber'),
    },
    references: REFERENCE_NUMBER_FIELDS.map((field) => ({ ...field, value: text(record, field.id) })).filter((field) => field.value),
  };
}
