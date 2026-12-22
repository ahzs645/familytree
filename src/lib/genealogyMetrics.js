import { Gender } from '../models/index.js';
import { getAppDataClient } from './data/AppDataClient.js';
import { formatInteger, getCurrentLocalization, languageCode, resolveLocalization } from './i18n.js';
import { yearFromListDate } from './listGrouping.js';
import { refToRecordName } from './recordRef.js';
import { readField } from './schema.js';
import { sosaGeneration, sosaRelation } from './sosa.js';
import { gregorianDateText } from './genealogyDate.js';
import { placeCountry } from './placeCountry.js';

const DEFAULT_LIMIT = 100000;

/**
 * Pull the year out of whatever the importer stored — `18 APR 1830`,
 * `ABT 1925`, `BET 1830 AND 1840`, `1830-04-18`, or a bare `1830`.
 *
 * GEDCOM dates lead with the day, so "the first run of digits" is the *day*,
 * not the year: `18 APR 1830` used to parse as year 18, which turned every
 * lifespan negative and filed the whole tree under the "1th century".
 * `yearFromListDate` is the shared parser the list views already use; it
 * requires 3-4 digits, so day and month numbers can never win. listGrouping.js
 * imports nothing, so reusing it here introduces no cycle.
 */
export function parseMetricYear(value) {
  if (value == null) return null;
  const raw = typeof value === 'object' && 'value' in value ? value.value : value;
  return yearFromListDate(raw);
}

/** English ordinal suffixes keyed by the categories `Intl.PluralRules` returns. */
const EN_ORDINAL_SUFFIXES = { one: 'st', two: 'nd', few: 'rd', other: 'th' };
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'];

const roman = (value, digits) => ROMAN[value] || digits;
/** Languages that do not write a plain number; a dot or "e" that always follows it is part of their statistics.centuryLabel. */
const CENTURY_NUMBERS = {
  en: (value, digits) => `${digits}${EN_ORDINAL_SUFFIXES[new Intl.PluralRules('en', { type: 'ordinal' }).select(value)]}`,
  es: roman, fr: roman, it: roman, pl: roman, pt: roman, ru: roman,
  sv: (value, digits) => `${digits}:${[1, 2].includes(value % 10) && ![11, 12].includes(value) ? 'a' : 'e'}`,
};

/**
 * A century number as the current language writes it: "19th", "XIX",
 * "19:e", or the plain localized digits.
 *
 * @param {unknown} century
 * @param {object} [localization]
 */
export function formatCenturyOrdinal(century, localization = getCurrentLocalization()) {
  // Century buckets arrive as strings ("19") from the metric maps, so guard
  // the blank case explicitly — Number('') is 0, which would print "0th".
  const raw = typeof century === 'string' ? century.trim() : century;
  if (raw == null || raw === '') return '';
  const value = Number(raw);
  if (!Number.isFinite(value)) return String(raw);
  const resolved = resolveLocalization(localization);
  const digits = formatInteger(value, resolved);
  return CENTURY_NUMBERS[languageCode(resolved.locale)]?.(value, digits) ?? digits;
}

/**
 * Sample-size floor below which a derived figure stops being stable. 30 is the
 * usual rule-of-thumb for treating a sample mean as settled; below it a single
 * record swings the answer by whole units. On a tree where six people have both
 * a birth and a death date, one child who died at two drags the "average
 * lifespan" down by nine years, and nothing about the rendered number says so.
 */
export const MIN_REPRESENTATIVE_SAMPLE = 30;

/**
 * Share-of-population floor. A figure can be fed by hundreds of records and
 * still describe almost none of the tree: 81 dated births out of 836 people is
 * a confident-looking chart of under a tenth of the family. One in ten is the
 * line because it is a share a user can restate ("fewer than one person in ten
 * contributed to this") rather than an arbitrary cutoff.
 */
export const MIN_REPRESENTATIVE_SHARE = 0.1;

/**
 * How much of the tree a derived figure actually saw.
 *
 * Every number on the Statistics page is exact for the records it covers, but
 * "average lifespan" over six records and "total persons" over 836 are not the
 * same kind of claim and must not be presented as though they were. A coverage
 * record travels with each derived figure so the UI can print the denominator
 * beside the value and mark the ones that cannot carry a headline.
 *
 * `provisional` is true when the figure is BOTH incomplete AND either fed by
 * fewer than `MIN_REPRESENTATIVE_SAMPLE` records or by less than
 * `MIN_REPRESENTATIVE_SHARE` of the records it claims to describe.
 *
 * Incompleteness is a required part of the test. When every relevant record
 * contributed there is no unseen remainder to be wrong about — the figure is
 * the exact value for the whole population, not an estimate of it — so a
 * complete figure is never provisional, however small the tree is. Without
 * that clause a five-person tree with five fully dated people would have its
 * own exact average flagged as unreliable.
 *
 * @param {number} sample     records that contributed to the figure
 * @param {number} population records the figure claims to describe
 * @param {string} [unit]     what the population is counted in, for the label
 */
export function sampleCoverage(sample, population, unit = 'records') {
  const contributed = Math.max(0, Math.trunc(Number(sample) || 0));
  const total = Math.max(0, Math.trunc(Number(population) || 0));
  const complete = contributed >= total;
  const share = total > 0 ? contributed / total : 0;
  const smallSample = contributed < MIN_REPRESENTATIVE_SAMPLE;
  const lowShare = total > 0 && share < MIN_REPRESENTATIVE_SHARE;
  return {
    unit,
    sample: contributed,
    population: total,
    missing: Math.max(0, total - contributed),
    share,
    percent: percentage(contributed, total),
    complete,
    provisional: !complete && (smallSample || lowShare),
    // Small sample wins when both apply: "too few records" is the stronger
    // objection, and it is the one the reader can act on by adding dates.
    reason: complete ? null : smallSample ? 'smallSample' : lowShare ? 'lowShare' : null,
  };
}

export async function loadGenealogyMetricRecords(options = {}) {
  const db = getAppDataClient().records;
  const query = (recordType) => db.query(recordType, { limit: DEFAULT_LIMIT }).then((r) => r.records || []);
  const [
    persons,
    families,
    childRelations,
    places,
    personEvents,
    familyEvents,
    facts,
  ] = await Promise.all([
    query('Person'),
    query('Family'),
    query('ChildRelation'),
    query('Place'),
    query('PersonEvent').catch(() => []),
    query('FamilyEvent').catch(() => []),
    query('PersonFact').catch(() => []),
  ]);
  return {
    persons,
    families,
    childRelations,
    places,
    personEvents,
    familyEvents,
    facts,
    ...(options.includeIndexes === false ? {} : buildGenealogyIndexes({ persons, families, childRelations, places, personEvents, familyEvents, facts })),
  };
}

export function buildGenealogyIndexes(records = {}) {
  const personsById = new Map((records.persons || []).map((person) => [person.recordName, person]));
  const familiesById = new Map((records.families || []).map((family) => [family.recordName, family]));
  const placesById = new Map((records.places || []).map((place) => [place.recordName, place]));
  const childrenByFamily = new Map();
  const parentFamiliesByChild = new Map();
  for (const relation of records.childRelations || []) {
    const familyId = refToRecordName(relation.fields?.family?.value);
    const childId = refToRecordName(relation.fields?.child?.value);
    if (!familyId || !childId) continue;
    if (!childrenByFamily.has(familyId)) childrenByFamily.set(familyId, []);
    childrenByFamily.get(familyId).push({ childId, relation });
    if (!parentFamiliesByChild.has(childId)) parentFamiliesByChild.set(childId, []);
    parentFamiliesByChild.get(childId).push({ familyId, relation });
  }
  return { personsById, familiesById, placesById, childrenByFamily, parentFamiliesByChild };
}

export function computeRichStatistics(records = {}) {
  const indexes = records.personsById ? records : { ...records, ...buildGenealogyIndexes(records) };
  const persons = records.persons || [];
  const families = records.families || [];
  const places = records.places || [];
  const personEvents = records.personEvents || [];
  const facts = records.facts || [];
  const thisYear = new Date().getFullYear();

  const genderCounts = { male: 0, female: 0, unknown: 0, intersex: 0 };
  const birthsByCentury = new Map();
  const deathsByCentury = new Map();
  const surnameCounts = new Map();
  const firstNameBySex = { male: new Map(), female: new Map(), unknown: new Map() };
  const occupationCounts = new Map();
  const birthPlaceCounts = new Map();
  const deathPlaceCounts = new Map();
  const marriagePlaceCounts = new Map();
  const countryCounts = new Map();
  const childrenPerFamily = new Map();
  const ageAtMarriage = [];
  const parentChildAgeGaps = [];
  const marriageMonthCounts = new Map();
  const marriageWeekdayCounts = new Map();
  const relationKindCounts = new Map();
  let lifespanSum = 0;
  let lifespanN = 0;
  let withDeath = 0;
  let probablyLiving = 0;
  let noBirthDate = 0;
  let noDeathDate = 0;
  let noPhoto = 0;
  let remarriagePersons = 0;
  let personsWithParents = 0;
  // Denominators for the derived figures below. Each one is the number of
  // records that *could* have contributed, so the UI can say "6 of 836" rather
  // than presenting a six-record average as a fact about the whole tree.
  let personsWithSurname = 0;
  let livingCandidates = 0;
  let marriageAgeSlots = 0;
  let parentChildSlots = 0;
  let placesWithCountry = 0;
  let marriageDateSlots = 0;
  const occupationPersons = new Set();

  for (const person of persons) {
    const fields = person.fields || {};
    const genderKey = genderBucket(fields.gender?.value);
    genderCounts[genderKey]++;
    increment(firstNameBySex[genderKey], readField(person, ['firstName', 'cached_firstName']));
    const surname = readField(person, ['lastName', 'surname']);
    increment(surnameCounts, surname);
    if (String(surname || '').trim()) personsWithSurname++;

    const by = personBirthYear(person);
    const dy = personDeathYear(person);
    if (by != null) increment(birthsByCentury, Math.floor(by / 100) + 1);
    else noBirthDate++;
    if (dy != null) {
      withDeath++;
      increment(deathsByCentury, Math.floor(dy / 100) + 1);
      if (by != null) {
        const span = dy - by;
        if (span >= 0 && span <= 120) {
          lifespanSum += span;
          lifespanN++;
        }
      }
    } else {
      noDeathDate++;
      // "Probably living" can only ever be decided for someone with a birth
      // year — an undated person is neither counted nor ruled out — so the
      // pool it is drawn from is the dated-and-undeceased one, not everybody.
      if (by != null) {
        livingCandidates++;
        if (thisYear - by < 110) probablyLiving++;
      }
    }
    if (!fields.thumbnailFileIdentifier?.value) noPhoto++;
    if ((indexes.parentFamiliesByChild.get(person.recordName) || []).length) personsWithParents++;
  }

  // Occupations are counted per mention but their denominator is per person:
  // "12 of 836 people have an occupation recorded" is the honest framing of a
  // chart that otherwise looks like a survey of the whole family's trades.
  const noteOccupationPerson = (record) => {
    const personId = refToRecordName(record?.fields?.person?.value);
    if (personId) occupationPersons.add(personId);
  };
  for (const fact of facts) {
    const type = String(readField(fact, ['factType', 'conclusionType', 'type'], '')).toLowerCase();
    if (type.includes('occupation')) {
      increment(occupationCounts, readField(fact, ['value', 'description', 'title']));
      noteOccupationPerson(fact);
    }
  }
  for (const event of personEvents) {
    const type = String(readField(event, ['conclusionType', 'eventType'], '')).toLowerCase();
    const place = eventPlaceLabel(event, records.placesById);
    if (type.includes('birth')) increment(birthPlaceCounts, place);
    if (type.includes('death')) increment(deathPlaceCounts, place);
    if (type.includes('occupation')) {
      increment(occupationCounts, readField(event, ['description', 'value']));
      noteOccupationPerson(event);
    }
  }

  const marriagesByPerson = new Map();
  for (const family of families) {
    const familyId = family.recordName;
    const children = indexes.childrenByFamily.get(familyId) || [];
    increment(childrenPerFamily, children.length);
    const manId = refToRecordName(family.fields?.man?.value);
    const womanId = refToRecordName(family.fields?.woman?.value);
    incrementPersonMarriage(marriagesByPerson, manId);
    incrementPersonMarriage(marriagesByPerson, womanId);
    const marriageYear = parseMetricYear(readField(family, ['cached_marriageDate', 'marriageDate']));
    const marriageDate = readField(family, ['cached_marriageDate', 'marriageDate']);
    const placeName = readField(family, ['cached_marriagePlace', 'marriagePlace', 'placeName']);
    increment(marriagePlaceCounts, placeName);
    marriageDateSlots++;
    incrementDateParts(marriageMonthCounts, marriageWeekdayCounts, marriageDate);
    for (const spouseId of [manId, womanId]) {
      if (!spouseId) continue;
      // Counted whether or not the dates are there: this is the denominator,
      // the number of spouses an age-at-marriage could have been computed for.
      marriageAgeSlots++;
      if (marriageYear == null) continue;
      const birthYear = personBirthYear(indexes.personsById.get(spouseId));
      if (birthYear != null) pushBounded(ageAtMarriage, marriageYear - birthYear, 12, 100);
    }
    for (const { childId } of children) {
      const childBirth = personBirthYear(indexes.personsById.get(childId));
      for (const parentId of [manId, womanId]) {
        if (!parentId) continue;
        parentChildSlots++;
        if (childBirth == null) continue;
        const parentBirth = personBirthYear(indexes.personsById.get(parentId));
        if (parentBirth != null) pushBounded(parentChildAgeGaps, childBirth - parentBirth, 10, 80);
      }
    }
  }
  for (const count of marriagesByPerson.values()) if (count > 1) remarriagePersons++;
  for (const familyEvent of records.familyEvents || []) {
    const type = String(readField(familyEvent, ['conclusionType', 'eventType'], '')).toLowerCase();
    if (type.includes('marriage')) {
      increment(marriagePlaceCounts, eventPlaceLabel(familyEvent, records.placesById));
      marriageDateSlots++;
      incrementDateParts(marriageMonthCounts, marriageWeekdayCounts, readField(familyEvent, ['date', 'cached_date']));
    }
  }

  for (const place of places) {
    const label = placeCountry(place);
    increment(countryCounts, label);
    if (String(label || '').trim()) placesWithCountry++;
  }
  for (const family of families) {
    const relation = readField(family, ['relation', 'relationshipType', 'familyType']);
    increment(relationKindCounts, relation || 'Family');
  }

  const completeness = {
    birthDate: percentage(persons.length - noBirthDate, persons.length),
    deathDate: percentage(persons.length - noDeathDate, persons.length),
    photo: percentage(persons.length - noPhoto, persons.length),
    parentFamily: percentage(personsWithParents, persons.length),
  };

  // One coverage record per derived figure, keyed the same way the figure is.
  // `completeness` above is the same idea as a bare percentage and is kept for
  // the report builders; this carries the numerator and denominator themselves,
  // which is what a reader needs in order to judge the number.
  const withBirthDate = persons.length - noBirthDate;
  const coverage = {
    // Field-level coverage — exact counts, the basis of everything else.
    birthDate: sampleCoverage(withBirthDate, persons.length, 'people'),
    deathDate: sampleCoverage(withDeath, persons.length, 'people'),
    photo: sampleCoverage(persons.length - noPhoto, persons.length, 'people'),
    parentFamily: sampleCoverage(personsWithParents, persons.length, 'people'),
    // Derived figures. Gender and children-per-family read every record, so
    // they come back complete and are never marked provisional.
    gender: sampleCoverage(persons.length, persons.length, 'people'),
    surnames: sampleCoverage(personsWithSurname, persons.length, 'people'),
    lifespan: sampleCoverage(lifespanN, persons.length, 'people'),
    probablyLiving: sampleCoverage(livingCandidates, persons.length, 'people'),
    birthsByCentury: sampleCoverage(withBirthDate, persons.length, 'people'),
    deathsByCentury: sampleCoverage(withDeath, persons.length, 'people'),
    occupations: sampleCoverage(occupationPersons.size, persons.length, 'people'),
    countries: sampleCoverage(placesWithCountry, places.length, 'places'),
    childrenPerFamily: sampleCoverage(families.length, families.length, 'families'),
    ageAtMarriage: sampleCoverage(ageAtMarriage.length, marriageAgeSlots, 'spouses'),
    parentChildAgeGaps: sampleCoverage(parentChildAgeGaps.length, parentChildSlots, 'parentChildLinks'),
    marriageMonths: sampleCoverage(countTotal(marriageMonthCounts), marriageDateSlots, 'marriages'),
  };

  return {
    totals: {
      persons: persons.length,
      families: families.length,
      places: places.length,
      withDeath,
      probablyLiving,
      remarriagePersons,
    },
    genderCounts,
    birthsByCentury: sortedPairs(birthsByCentury, 'century'),
    deathsByCentury: sortedPairs(deathsByCentury, 'century'),
    topSurnames: topPairs(surnameCounts),
    topFirstNamesBySex: {
      male: topPairs(firstNameBySex.male),
      female: topPairs(firstNameBySex.female),
      unknown: topPairs(firstNameBySex.unknown),
    },
    topOccupations: topPairs(occupationCounts),
    countriesByCount: topPairs(countryCounts, 50),
    birthPlaces: topPairs(birthPlaceCounts, 30),
    deathPlaces: topPairs(deathPlaceCounts, 30),
    marriagePlaces: topPairs(marriagePlaceCounts, 30),
    childrenPerFamily: sortedPairs(childrenPerFamily, 'children'),
    ageAtMarriage: histogram(ageAtMarriage, 5),
    parentChildAgeGaps: histogram(parentChildAgeGaps, 5),
    marriageMonths: sortedPairs(marriageMonthCounts, 'month'),
    marriageWeekdays: sortedPairs(marriageWeekdayCounts, 'weekday'),
    relationKinds: topPairs(relationKindCounts),
    lifespan: { averageYears: lifespanN > 0 ? lifespanSum / lifespanN : null, sampleSize: lifespanN },
    missingData: { noBirthDate, noDeathDate, noPhoto },
    completeness,
    coverage,
  };
}

export function computeAncestorCompleteness(rootId, records = {}, options = {}) {
  const maxGenerations = Math.max(1, Number(options.maxGenerations) || 6);
  const indexes = records.personsById ? records : { ...records, ...buildGenealogyIndexes(records) };
  const rowsByGeneration = new Map();
  const pathsByPerson = new Map();
  const visit = (personId, sosa, generation, path, seen = new Set()) => {
    if (!personId || generation > maxGenerations) return;
    if (!rowsByGeneration.has(generation)) rowsByGeneration.set(generation, { generation, theoretical: 2 ** (generation - 1), known: 0, unique: new Set(), repeatedPaths: 0, minYear: null, maxYear: null });
    const row = rowsByGeneration.get(generation);
    row.known++;
    if (row.unique.has(personId)) row.repeatedPaths++;
    row.unique.add(personId);
    if (!pathsByPerson.has(personId)) pathsByPerson.set(personId, []);
    pathsByPerson.get(personId).push({ sosa, generation, path, relation: sosaRelation(sosa) });
    const birthYear = personBirthYear(indexes.personsById.get(personId));
    if (birthYear != null) {
      row.minYear = row.minYear == null ? birthYear : Math.min(row.minYear, birthYear);
      row.maxYear = row.maxYear == null ? birthYear : Math.max(row.maxYear, birthYear);
    }
    if (seen.has(personId)) return;
    const parentFamily = indexes.parentFamiliesByChild.get(personId)?.[0];
    const family = indexes.familiesById.get(parentFamily?.familyId);
    if (!family) return;
    const fatherId = refToRecordName(family.fields?.man?.value);
    const motherId = refToRecordName(family.fields?.woman?.value);
    visit(fatherId, sosa * 2, generation + 1, `${path}F`, new Set([...seen, personId]));
    visit(motherId, sosa * 2 + 1, generation + 1, `${path}M`, new Set([...seen, personId]));
  };
  visit(rootId, 1, 1, '');
  const generations = [];
  for (let generation = 1; generation <= maxGenerations; generation++) {
    const row = rowsByGeneration.get(generation) || { generation, theoretical: 2 ** (generation - 1), known: 0, unique: new Set(), repeatedPaths: 0, minYear: null, maxYear: null };
    generations.push({
      generation,
      theoretical: row.theoretical,
      known: row.known,
      unique: row.unique.size,
      missing: Math.max(0, row.theoretical - row.known),
      repeatedPaths: row.repeatedPaths,
      coverage: percentage(row.known, row.theoretical),
      uniqueCoverage: percentage(row.unique.size, row.theoretical),
      implex: row.known > 0 ? percentage(row.known - row.unique.size, row.known) : 0,
      minYear: row.minYear,
      maxYear: row.maxYear,
    });
  }
  return {
    rootId,
    generations,
    repeatedAncestors: [...pathsByPerson.entries()]
      .filter(([, paths]) => paths.length > 1)
      .map(([personId, paths]) => ({ personId, paths }))
      .sort((a, b) => b.paths.length - a.paths.length),
  };
}

function personBirthYear(person) {
  return parseMetricYear(readField(person, ['cached_birthDate', 'birthDate']));
}

function personDeathYear(person) {
  return parseMetricYear(readField(person, ['cached_deathDate', 'deathDate']));
}

function genderBucket(gender) {
  if (gender === Gender.Male) return 'male';
  if (gender === Gender.Female) return 'female';
  if (gender === Gender.Intersex) return 'intersex';
  return 'unknown';
}

function eventPlaceLabel(event, placesById) {
  const direct = readField(event, ['placeName', 'cached_placeName']);
  if (direct && typeof direct === 'string') return direct;
  const { assignedPlace, place: written } = event?.fields || {};
  const place = placesById?.get(refToRecordName(assignedPlace?.value) || refToRecordName(written?.value));
  // Some imports write the place's name where its record would be named.
  if (!place) return typeof written?.value === 'string' && !written.value.includes('---') ? written.value : '';
  return readField(place, ['cached_normallocationString', 'cached_normalLocationString', 'cached_standardizedLocationString', 'placeName']);
}

function increment(map, key, by = 1) {
  const label = String(key || '').trim();
  if (!label) return;
  map.set(label, (map.get(label) || 0) + by);
}

function incrementPersonMarriage(map, personId) {
  if (!personId) return;
  map.set(personId, (map.get(personId) || 0) + 1);
}

function pushBounded(values, value, min, max) {
  if (Number.isFinite(value) && value >= min && value <= max) values.push(value);
}

function incrementDateParts(monthCounts, weekdayCounts, value) {
  const raw = gregorianDateText(value);
  const match = raw.match(/(\d{1,2})[-/ .]([A-Za-z]{3,}|\d{1,2})[-/ .](\d{4})|(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (!match) return;
  const month = match[5] ? Number(match[5]) : monthNumber(match[2]);
  const day = match[6] ? Number(match[6]) : Number(match[1]);
  const year = match[4] ? Number(match[4]) : Number(match[3]);
  if (month >= 1 && month <= 12) increment(monthCounts, monthName(month));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day) {
    increment(weekdayCounts, ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][date.getUTCDay()]);
  }
}

function monthNumber(value) {
  const n = Number(value);
  if (Number.isInteger(n)) return n;
  const key = String(value || '').slice(0, 3).toLowerCase();
  return ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(key) + 1;
}

function monthName(month) {
  return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][month - 1] || String(month);
}

/** Total of a count map — the sample size behind a histogram of that map. */
function countTotal(map) {
  let total = 0;
  for (const count of map.values()) total += count;
  return total;
}

function topPairs(map, limit = 12) {
  return [...map.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))).slice(0, limit).map(([name, count]) => ({ name, count }));
}

function sortedPairs(map, key) {
  return [...map.entries()].sort((a, b) => compareMixed(a[0], b[0])).map(([value, count]) => ({ [key]: value, count }));
}

function compareMixed(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

function histogram(values, bucketSize = 5) {
  const buckets = new Map();
  for (const value of values) {
    const start = Math.floor(value / bucketSize) * bucketSize;
    const label = `${start}-${start + bucketSize - 1}`;
    increment(buckets, label);
  }
  return topPairs(buckets, 100).sort((a, b) => compareMixed(a.name, b.name));
}

function percentage(part, total) {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
}
