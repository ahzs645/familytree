import { getAppDataClient } from './data/AppDataClient.js';
import { runPlausibilityChecks } from './plausibility.js';
import { readConclusionType, readField, readRef } from './schema.js';
import { personSummary, familySummary, placeSummary, sourceSummary, genderLabel } from '../models/index.js';
import { isNoName } from './noName.js';
import { parseEventDate, formatEventDate } from '../utils/formatDate.js';
import { compareStrings, getCurrentLocalization, languageCode, localeWithExtensions } from './i18n.js';
import { loadResearchCompleteness } from './researchCompleteness.js';
import { buildPersonLineage, stripPatrilinealConnectives } from './personLineage.js';
import {
  FAMILY_EVENT_TYPES,
  labelForCatalogType,
  normalizeConclusionTypeId,
  PERSON_EVENT_TYPES,
  PERSON_FACT_TYPES,
} from './catalogs.js';
import { humanizeType } from '../utils/humanizeType.js';
import { compareListValues, dateSortValue } from './listGrouping.js';
import { gregorianDateText } from './genealogyDate.js';

export const MEDIA_RECORD_TYPES = ['MediaPicture', 'MediaPDF', 'MediaURL', 'MediaAudio', 'MediaVideo'];

// Re-exported from models so existing `import { genderLabel } from '.../listData.js'` callers keep working.
export { genderLabel };

export function yearOf(raw) {
  const match = gregorianDateText(raw).match(/(\d{4})/);
  return match ? parseInt(match[1], 10) : null;
}

function formatMonthDay(month, day) {
  if (!month || !day) return '';
  const date = new Date(2000, month - 1, day);
  if (Number.isNaN(date.getTime())) return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return new Intl.DateTimeFormat(localeWithExtensions(getCurrentLocalization()), { month: 'short', day: 'numeric' }).format(date);
}

function anniversaryParts(raw) {
  const parsed = parseEventDate(raw);
  if (!parsed?.month || !parsed?.day) return null;
  return {
    year: parsed.year || null,
    month: parsed.month,
    day: parsed.day,
    monthDay: `${String(parsed.month).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`,
    monthDayLabel: formatMonthDay(parsed.month, parsed.day),
  };
}

export async function loadPersonRows() {
  const db = getAppDataClient().records;
  const [{ records }, { records: families }, { records: childRelations }] = await Promise.all([
    db.query('Person', { limit: 100000 }),
    db.query('Family', { limit: 100000 }),
    db.query('ChildRelation', { limit: 100000 }),
  ]);
  const lineage = buildPersonLineage(records, families, childRelations);
  return records
    .map((record) => {
      const summary = personSummary(record);
      const lineageInfo = lineage.get(record.recordName) || {};
      if (!summary) return null;
      // Many records (esp. Arabic trees) have no given name — only a
      // patrilineal descriptor like "بنت حيدر بن رحمان". Surface that as the
      // display name instead of a bare "No name recorded", and flag it so the
      // list doesn't also repeat it on the secondary line.
      const hasGivenName = !isNoName(summary.fullName);
      const patrilineal = lineageInfo.arabicPatrilinealName || '';
      const nameIsPatrilineal = !hasGivenName && !!patrilineal;
      return {
        id: record.recordName,
        record,
        ...summary,
        ...lineageInfo,
        fullName: hasGivenName ? summary.fullName : (patrilineal || summary.fullName),
        nameIsPatrilineal,
        genderLabel: genderLabel(summary.gender),
        birthYear: yearOf(summary.birthDate),
        deathYear: yearOf(summary.deathDate),
        bookmarked: !!record.fields?.isBookmarked?.value,
        private: !!record.fields?.isPrivate?.value,
        outsideFamily: !!record.fields?.fromOutsideFamily?.value,
        cemetery: record.fields?.cemetery?.value || '',
        cemeteryLocation: record.fields?.cemeteryLocation?.value || '',
        graveNumber: record.fields?.graveNumber?.value || '',
        startPerson: !!record.fields?.isStartPerson?.value,
        hasPhoto: !!(record.fields?.thumbnailFileIdentifier?.value || record.fields?.picture?.value),
      };
    })
    .filter(Boolean)
    .sort((a, b) => compareStrings(a.fullName, b.fullName));
}

const ARABIC_SCRIPT_RE = /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufefc]/;

/**
 * Fraction of person rows whose patrilineal descriptor is written in Arabic.
 *
 * Note the connectives are stripped first: buildPersonLineage attaches بن/بنت
 * to *any* recorded father chain, so an all-Latin English tree also produces
 * an `arabicPatrilinealName` for most of its people ("John بن Samir"). Only the
 * names inside the chain say whether a tree is genuinely Arabic.
 */
export function patrilinealNameShare(rows = []) {
  const total = rows.length;
  if (!total) return 0;
  let arabic = 0;
  for (const row of rows) {
    const names = stripPatrilinealConnectives(row?.arabicPatrilinealName);
    if (names && ARABIC_SCRIPT_RE.test(names)) arabic += 1;
  }
  return arabic / total;
}

// A fifth of the tree is enough: real Arabic trees sit far above it (the
// reference MacFamilyTree database scores 0.83 across 836 people) and a Latin
// tree scores 0, so the gap is wide enough not to need a delicate threshold.
export const PATRILINEAL_TREE_SHARE = 0.2;

/**
 * Whether the Arabic lineage name is worth showing by default for this tree.
 * True when the reader is working in Arabic / RTL, or when the tree's own
 * records are patrilineal. False for an all-Latin English tree, where the
 * descriptor is a mechanical artefact rather than how anyone names people.
 */
export function isPatrilinealNameTree(rows = [], localization = getCurrentLocalization()) {
  if (languageCode(localization?.locale) === 'ar' || localization?.direction === 'rtl') return true;
  return patrilinealNameShare(rows) >= PATRILINEAL_TREE_SHARE;
}

export async function loadMarriageRows() {
  const db = getAppDataClient().records;
  const [{ records: families }, { records: persons }, { records: childRelations }] = await Promise.all([
    db.query('Family', { limit: 100000 }),
    db.query('Person', { limit: 100000 }),
    db.query('ChildRelation', { limit: 100000 }),
  ]);
  const personById = new Map(persons.map((person) => [person.recordName, person]));
  const childCounts = new Map();
  for (const relation of childRelations) {
    const familyId = readRef(relation.fields?.family);
    if (familyId) childCounts.set(familyId, (childCounts.get(familyId) || 0) + 1);
  }
  return families
    .map((family) => {
      const partner1Id = readRef(family.fields?.man);
      const partner2Id = readRef(family.fields?.woman);
      const partner1 = partner1Id ? personById.get(partner1Id) : null;
      const partner2 = partner2Id ? personById.get(partner2Id) : null;
      const marriageDate = readField(family, ['cached_marriageDate', 'marriageDate', 'date'], '');
      return {
        id: family.recordName,
        family,
        partner1Id,
        partner2Id,
        partner1Name: personSummary(partner1)?.fullName || partner1Id || '',
        partner2Name: personSummary(partner2)?.fullName || partner2Id || '',
        marriageDate,
        formattedMarriageDate: formatEventDate(marriageDate),
        childrenCount: childCounts.get(family.recordName) || 0,
      };
    })
    .sort((a, b) => compareListValues(dateSortValue(a.marriageDate), dateSortValue(b.marriageDate)));
}

export async function loadFactRows() {
  const db = getAppDataClient().records;
  const [{ records: facts }, { records: persons }, { records: factTypes }] = await Promise.all([
    db.query('PersonFact', { limit: 100000 }),
    db.query('Person', { limit: 100000 }),
    db.query('ConclusionPersonFactType', { limit: 10000 }),
  ]);
  const personById = new Map(persons.map((person) => [person.recordName, person]));
  return facts
    .map((fact) => {
      const personId = readRef(fact.fields?.person);
      const person = personId ? personById.get(personId) : null;
      const rawFactType = readRef(fact.fields?.conclusionType) || readField(fact, ['factType', 'type'], '');
      const factType = rawFactType || readConclusionType(fact, factTypes) || 'Fact';
      const normalizedFactType = normalizeConclusionTypeId(factType);
      const catalogLabel = labelForCatalogType(PERSON_FACT_TYPES, factType);
      const factTypeLabel = catalogLabel && catalogLabel !== normalizedFactType
        ? catalogLabel
        : humanizeType(normalizedFactType || factType);
      const date = readField(fact, ['date'], '');
      return {
        id: fact.recordName,
        fact,
        personId,
        personName: personSummary(person)?.fullName || personId || '',
        factType,
        factTypeLabel,
        value: readField(fact, ['value', 'description', 'text'], ''),
        date,
        formattedDate: formatEventDate(date),
      };
    })
    .sort((a, b) => compareStrings(a.personName, b.personName) || compareStrings(a.factTypeLabel, b.factTypeLabel));
}

export async function loadAnniversaryRows() {
  const people = await loadPersonRows();
  const rows = [];
  for (const person of people) {
    addAnniversary(rows, person, 'Birth', person.birthDate);
    addAnniversary(rows, person, 'Death', person.deathDate);
  }
  return rows.sort((a, b) => compareStrings(a.monthDay, b.monthDay) || compareStrings(a.personName, b.personName));
}

function addAnniversary(rows, person, type, rawDate) {
  const parts = anniversaryParts(rawDate);
  if (!parts) return;
  rows.push({
    id: `${person.id}-${type.toLowerCase()}`,
    personId: person.id,
    personName: person.fullName,
    type,
    rawDate,
    year: parts.year,
    yearLabel: parts.year == null ? 'Year unknown' : String(parts.year),
    month: parts.month,
    day: parts.day,
    monthDay: parts.monthDay,
    monthDayLabel: parts.monthDayLabel,
  });
}

export async function loadListCounts() {
  const db = getAppDataClient().records;
  const [summary, anniversaries, warnings] = await Promise.all([
    db.summary(),
    loadAnniversaryRows(),
    runPlausibilityChecks(),
  ]);
  const types = summary?.types || {};
  return {
    persons: types.Person || 0,
    places: types.Place || 0,
    sources: types.Source || 0,
    events: (types.PersonEvent || 0) + (types.FamilyEvent || 0),
    media: MEDIA_RECORD_TYPES.reduce((count, type) => count + (types[type] || 0), 0),
    todos: types.ToDo || 0,
    changes: types.ChangeLogEntry || 0,
    plausibility: warnings.length,
    anniversary: anniversaries.length,
    facts: types.PersonFact || 0,
    milkKinship: types.MilkKinship || 0,
    marriage: types.Family || 0,
  };
}

function distinctiveMarkerFor(record) {
  for (const [key, field] of Object.entries(record?.fields || {})) {
    if (!/distinctive|distinguish/i.test(key)) continue;
    const value = field?.value ?? field;
    if (value === true || value === 1) return key;
    if (typeof value === 'string' && value.trim() && !/^(0|false|no)$/i.test(value.trim())) return key;
  }
  return '';
}

function distinctiveTags(row) {
  const tags = [];
  if (row.markerField) tags.push(`Marked: ${row.markerField}`);
  if (row.startPerson) tags.push('Start person');
  if (row.bookmarked) tags.push('Bookmarked');
  if (!row.birthDate) tags.push('Missing birth date');
  if (!row.deathDate) tags.push('Missing death date');
  if (!row.lastName) tags.push('Missing surname');
  if (row.birthYear && row.deathYear && row.deathYear - row.birthYear >= 90) tags.push('Long lifespan');
  if (row.hasPhoto) tags.push('Has photo');
  return tags;
}

export async function loadDistinctivePersonRows() {
  const rows = await loadPersonRows();
  const db = getAppDataClient().records;
  const [{ records: families }, { records: childRels }] = await Promise.all([
    db.query('Family', { limit: 100000 }),
    db.query('ChildRelation', { limit: 100000 }),
  ]);
  const byId = new Map(rows.map((row) => [row.id, row]));

  // children grouped by family, then aggregated per parent / per child
  const childrenByFamily = new Map();
  for (const rel of childRels) {
    const fam = readRef(rel.fields?.family);
    const child = readRef(rel.fields?.child);
    if (!fam || !child) continue;
    if (!childrenByFamily.has(fam)) childrenByFamily.set(fam, []);
    childrenByFamily.get(fam).push(child);
  }
  const childrenCountByParent = new Map();
  const marriageAgeByPerson = new Map();
  const parentAgeByChild = new Map();
  for (const fam of families) {
    const manId = readRef(fam.fields?.man);
    const womanId = readRef(fam.fields?.woman);
    const kids = childrenByFamily.get(fam.recordName) || [];
    for (const parentId of [manId, womanId]) {
      if (parentId) childrenCountByParent.set(parentId, (childrenCountByParent.get(parentId) || 0) + kids.length);
    }
    const marriageYear = yearOf(fam.fields?.cached_marriageDate?.value);
    if (marriageYear) {
      for (const parentId of [manId, womanId]) {
        const birthYear = byId.get(parentId)?.birthYear;
        if (parentId && birthYear) {
          const age = marriageYear - birthYear;
          if (!marriageAgeByPerson.has(parentId) || age < marriageAgeByPerson.get(parentId)) marriageAgeByPerson.set(parentId, age);
        }
      }
    }
    const fatherBirth = byId.get(manId)?.birthYear;
    const motherBirth = byId.get(womanId)?.birthYear;
    for (const childId of kids) {
      const childBirth = byId.get(childId)?.birthYear;
      if (!childBirth) continue;
      const entry = parentAgeByChild.get(childId) || {};
      if (fatherBirth) entry.father = childBirth - fatherBirth;
      if (motherBirth) entry.mother = childBirth - motherBirth;
      parentAgeByChild.set(childId, entry);
    }
  }

  return rows.map((row) => {
    const markerField = distinctiveMarkerFor(row.record);
    const parentAge = parentAgeByChild.get(row.id) || {};
    return {
      ...row,
      markerField,
      childrenCount: childrenCountByParent.get(row.id) || 0,
      marriageAge: marriageAgeByPerson.has(row.id) ? marriageAgeByPerson.get(row.id) : null,
      fatherAgeAtBirth: parentAge.father ?? null,
      motherAgeAtBirth: parentAge.mother ?? null,
      tags: distinctiveTags({ ...row, markerField }),
    };
  });
}

export async function loadPersonAnalysisRows() {
  const analysis = await loadResearchCompleteness();
  return analysis.rows;
}

// Matched against record types and field names. Values are only looked at in
// the fields that name a record's type: matching every value listed any note
// that mentioned a temple, and every event-type definition whose text said
// "confirmation".
const LDS_SCHEMA_RE = /^lds|LDS|[Oo]rdinance|[Tt]emple|[Ee]ndowment|[Ss]ealing|[Ss]ealed|[Cc]onfirmationDate/;
const LDS_TYPE_VALUE_RE = /(?:^|_)LDS[A-Z]/;
const LDS_TYPE_FIELDS = ['conclusionType', 'eventType'];
const TYPE_DEFINITION_RE = /^Conclusion\w*Type$/;
const LDS_DATE_KEYS = ['date', 'ordinanceDate', 'completedDate', 'templeDate', 'confirmationDate', 'endowmentDate', 'sealingDate'];
const LDS_STATUS_KEYS = ['status', 'ordinanceStatus', 'completed', 'isCompleted'];
const LDS_TEMPLE_KEYS = ['temple', 'templeName', 'place'];
const LDS_ORDINANCE_KEYS = ['ordinanceType', 'ordinance', 'type', 'name', 'title'];
const LDS_OWNER_KEYS = ['person', 'targetPerson', 'individual'];

// Canonical record type + field keys used when CREATING a new ordinance from the
// editor (see routes/LdsOrdinances.jsx). Existing records keep their own keys.
export const LDS_ORDINANCE_RECORD_TYPE = 'LDSOrdinance';
export const LDS_ORDINANCE_KEY_MAP = {
  date: LDS_DATE_KEYS[0],
  status: LDS_STATUS_KEYS[0],
  temple: LDS_TEMPLE_KEYS[0],
  ordinance: LDS_ORDINANCE_KEYS[0],
  owner: LDS_OWNER_KEYS[0],
};

// First alias that actually exists on the record, so edits write back to the same
// key the value was read from; falls back to the canonical key for new fields.
function ldsFieldKey(record, aliases) {
  const fields = record?.fields || {};
  for (const name of aliases) {
    if (Object.prototype.hasOwnProperty.call(fields, name)) return name;
  }
  return aliases[0];
}

export async function loadLdsOrdinanceRows() {
  const db = getAppDataClient().records;
  const records = await db.all();
  const persons = records.filter((record) => record.recordType === 'Person');
  const families = records.filter((record) => record.recordType === 'Family');
  const personsById = new Map(persons.map((person) => [person.recordName, person]));
  const familiesById = new Map(families.map((family) => [family.recordName, family]));
  const detectedSchema = new Set();
  const rows = [];

  for (const record of records) {
    // What an event *can be* is not something that happened to anyone.
    if (TYPE_DEFINITION_RE.test(record.recordType)) continue;
    const matchedFields = Object.entries(record.fields || {}).filter(([key, field]) => (
      LDS_SCHEMA_RE.test(key)
      || (LDS_TYPE_FIELDS.includes(key) && LDS_TYPE_VALUE_RE.test(String(field?.value ?? field ?? '')))
    ));
    const matchedType = LDS_SCHEMA_RE.test(record.recordType);
    if (!matchedType && matchedFields.length === 0) continue;
    detectedSchema.add(record.recordType);
    matchedFields.forEach(([key]) => detectedSchema.add(`${record.recordType}.${key}`));

    const owner = ownerForLdsRow(record, personsById, familiesById);
    const conclusionOrdinance = readConclusionType(record);
    const rawOrdinance = conclusionOrdinance || readField(record, LDS_ORDINANCE_KEYS, record.recordType);
    const ordinance = labelForConclusionType(rawOrdinance);
    // A row is editable only when the record itself is a dedicated ordinance
    // record. Person/Family records that merely contain a matching field (e.g. a
    // "temple" note) are left read-only so the editor can never clobber them.
    const editable = matchedType && record.recordType !== 'Person' && record.recordType !== 'Family';
    rows.push({
      id: record.recordName,
      recordType: record.recordType,
      ownerId: owner.id,
      ownerType: owner.type,
      ownerName: owner.name,
      ordinance,
      date: readField(record, LDS_DATE_KEYS, ''),
      status: readField(record, LDS_STATUS_KEYS, ''),
      temple: readField(record, LDS_TEMPLE_KEYS, ''),
      editable,
      // The ordinance label comes from a conclusion-type reference here, which the
      // simple editor can't safely restructure — surface it as read-only.
      ordinanceIsConclusion: !!conclusionOrdinance,
      fieldKeys: {
        date: ldsFieldKey(record, LDS_DATE_KEYS),
        status: ldsFieldKey(record, LDS_STATUS_KEYS),
        temple: ldsFieldKey(record, LDS_TEMPLE_KEYS),
        ordinance: ldsFieldKey(record, LDS_ORDINANCE_KEYS),
        owner: ldsFieldKey(record, LDS_OWNER_KEYS),
      },
    });
  }

  return {
    schemaPresent: detectedSchema.size > 0,
    detectedSchema: [...detectedSchema].sort(),
    rows: rows.sort((a, b) => compareStrings(a.ownerName, b.ownerName) || compareStrings(a.ordinance, b.ordinance)),
  };
}

function ownerForLdsRow(record, personsById, familiesById) {
  if (record.recordType === 'Person') {
    return { id: record.recordName, type: 'Person', name: personSummary(record)?.fullName || record.recordName };
  }
  if (record.recordType === 'Family') {
    return { id: record.recordName, type: 'Family', name: familyLabel(record, personsById) };
  }
  const personId = readRef(record.fields?.person) || readRef(record.fields?.targetPerson) || readRef(record.fields?.individual);
  if (personId) {
    return { id: personId, type: 'Person', name: personSummary(personsById.get(personId))?.fullName || personId };
  }
  const familyId = readRef(record.fields?.family) || readRef(record.fields?.targetFamily);
  if (familyId) {
    return { id: familyId, type: 'Family', name: familyLabel(familiesById.get(familyId), personsById) || familyId };
  }
  return { id: '', type: record.recordType, name: record.recordName };
}

function labelForConclusionType(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  const normalized = normalizeConclusionTypeId(value);
  const catalogTypes = value.includes('FamilyEvent')
    ? FAMILY_EVENT_TYPES
    : value.includes('PersonFact')
      ? PERSON_FACT_TYPES
      : PERSON_EVENT_TYPES;
  const catalogLabel = labelForCatalogType(catalogTypes, value);
  return catalogLabel && catalogLabel !== normalized
    ? catalogLabel
    : humanizeType(normalized || value);
}

function familyLabel(family, personsById) {
  const direct = familySummary(family)?.familyName;
  if (direct && direct !== 'Family') return direct;
  const man = personSummary(personsById.get(readRef(family?.fields?.man)))?.fullName;
  const woman = personSummary(personsById.get(readRef(family?.fields?.woman)))?.fullName;
  return [man, woman].filter(Boolean).join(' & ') || family?.recordName || '';
}

export function recordDisplayLabel(record) {
  if (!record) return '';
  if (record.recordType === 'Person') return personSummary(record)?.fullName || record.recordName;
  if (record.recordType === 'Family') return familySummary(record)?.familyName || record.recordName;
  if (record.recordType === 'Place') return placeSummary(record)?.displayName || placeSummary(record)?.name || record.recordName;
  if (record.recordType === 'Source') return sourceSummary(record)?.title || record.recordName;
  return readField(record, ['title', 'name', 'caption', 'cached_familyName'], record.recordName);
}
