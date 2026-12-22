/**
 * Duplicate detection for Person, Family, Source, and Place records.
 *
 * Approach:
 * - Person: block by soundex-ish key of lastName and by given name + father's name, then score
 *   pairs by name + date similarity. Fathers' names are compared up the line: in a tree where names
 *   recur, a different father or grandfather is what tells two people with one name apart.
 * - Family: block by pair-of-partner recordNames; duplicates are families with same partners.
 * - Source: block by first 6 chars of title, then score by Levenshtein-ratio of title.
 *
 * Each candidate is { a, b, score, reasons[] } with score in [0..1].
 * Pairs with score >= threshold are returned.
 */
import { getAppDataClient } from './data/AppDataClient.js';
import { comparableName, comparableText as normalize, textSimilarity } from './nameComparison.js';
import { Gender } from '../models/constants.js';
import { refToRecordName } from './recordRef.js';
import { planReferenceRewrite, countReferencesTo } from './referenceGraph.js';
import {
  applySourceRelationLineageFields,
  createLineageBatchRecord,
  createLineageEventRecord,
} from './sourceLineage.js';
import { gregorianDateText } from './genealogyDate.js';

const PERSON_THRESHOLD = 0.85;
const SOURCE_THRESHOLD = 0.85;
const PLACE_THRESHOLD = 0.86;
const MIN_FIELD_SIM = 0.7;
/** Below this two fathers' names are taken to be different names («محمد», «محمود»). */
const SAME_NAME_SIM = 0.85;
/** Recorded years this far apart are not a slip of the pen. */
const MAX_YEAR_GAP = 5;
const SKIPPED_DUPLICATE_PAIRS_META = 'duplicateSkippedPairs';

function soundexKey(n) {
  if (!n) return '';
  const first = n[0];
  const tail = n
    .slice(1)
    .replace(/[hw]/g, '')
    .replace(/[bfpv]/g, '1')
    .replace(/[cgjkqsxz]/g, '2')
    .replace(/[dt]/g, '3')
    .replace(/l/g, '4')
    .replace(/[mn]/g, '5')
    .replace(/r/g, '6')
    .replace(/[aeiouy]/g, '');
  let prev = '';
  let out = '';
  for (const ch of tail) {
    if (ch !== prev) out += ch;
    prev = ch;
  }
  return (first + out).slice(0, 4).padEnd(4, '0');
}

function similarity(a, b) {
  return textSimilarity(normalize(a), normalize(b));
}

function yearOf(s) {
  if (!s) return null;
  const m = gregorianDateText(s).match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : null;
}

const NO_MATCH = Object.freeze({ score: 0, reasons: [] });

function yearsApart(a, b) {
  return a != null && b != null ? Math.abs(a - b) : null;
}

/**
 * Do the recorded years show two different lives? Covers the child named after
 * a brother or sister who died: born in or after the year the other died.
 */
function livesConflict(a, b) {
  if (yearsApart(a.birthYear, b.birthYear) > MAX_YEAR_GAP) return true;
  if (yearsApart(a.deathYear, b.deathYear) > MAX_YEAR_GAP) return true;
  if (a.birthYear != null && a.birthYear === b.birthYear) return false;
  const follows = (first, second) => first.deathYear != null && second.birthYear != null && second.birthYear >= first.deathYear;
  return follows(a, b) || follows(b, a);
}

/**
 * Compare fathers, then their fathers, until the line ends, meets in one
 * person, or shows two different names.
 */
function compareFatherLines(a, b, context) {
  const result = { conflict: false, matches: 0, meets: false };
  let left = context.profiles.get(a.father);
  let right = context.profiles.get(b.father);
  const seen = new Set();
  while (left && right && !seen.has(left.id)) {
    if (left.id === right.id) { result.meets = true; break; }
    seen.add(left.id);
    if (!left.given || !right.given) break;
    if (context.nameSimilarity(left.given, right.given) < SAME_NAME_SIM) { result.conflict = true; break; }
    result.matches += 1;
    left = context.profiles.get(left.father);
    right = context.profiles.get(right.father);
  }
  return result;
}

function mothersConflict(a, b, context) {
  const left = context.profiles.get(a.mother);
  const right = context.profiles.get(b.mother);
  return !!left?.given && !!right?.given && left.id !== right.id
    && context.nameSimilarity(left.given, right.given) < MIN_FIELD_SIM;
}

function scorePersonPair(a, b, context) {
  // Hard gates: both first and last name must be highly similar, and gender
  // must match if both are known. Without these gates a family tree produces
  // noise (hundreds of siblings sharing a surname).
  if (!a.given || !b.given || gendersConflict(a, b)) return NO_MATCH;
  const firstSim = context.nameSimilarity(a.given, b.given);
  if (firstSim < MIN_FIELD_SIM) return NO_MATCH;
  const surnamesKnown = !!a.last && !!b.last;
  const lastSim = surnamesKnown ? context.nameSimilarity(a.last, b.last) : 1;
  if (lastSim < MIN_FIELD_SIM) return NO_MATCH;
  if (livesConflict(a, b)) return NO_MATCH;
  const line = compareFatherLines(a, b, context);
  if (line.conflict || mothersConflict(a, b, context)) return NO_MATCH;
  if (isAncestorPair(a.id, b.id, context)) {
    return { score: 0, reasons: ['Ancestor/descendant pair excluded'] };
  }

  // Corroboration requirement: similar names alone aren't enough — family trees
  // are full of same-named relatives. We need matching years, places or
  // relatives as well, and relatives when a surname is missing.
  const sameYear = a.birthYear != null && yearsApart(a.birthYear, b.birthYear) <= 1 && b.birthYear != null;
  const sameDeathYear = a.deathYear != null && b.deathYear != null && yearsApart(a.deathYear, b.deathYear) <= 1;
  const identicalNames = firstSim >= 0.98 && lastSim >= 0.98;
  const birthPlaceSim = eventPlaceSimilarity(a.id, b.id, 'Birth', context);
  const deathPlaceSim = eventPlaceSimilarity(a.id, b.id, 'Death', context);
  const parentSim = parentNameSimilarity(a.id, b.id, context);
  const spouseSim = spouseNameSimilarity(a.id, b.id, context);
  // Two ancestors in a row with the same names, or one leading to the same man.
  const sameLine = line.matches >= 2 || (line.matches === 1 && line.meets);

  const sameRelatives = sameLine || parentSim >= 0.9 || spouseSim >= 0.9;
  const corroborated = sameYear || sameDeathYear || birthPlaceSim >= 0.9 || deathPlaceSim >= 0.9 || sameRelatives;
  if (!corroborated || (!surnamesKnown && !sameRelatives)) return NO_MATCH;

  const reasons = [];
  if (identicalNames) reasons.push('Identical names');
  else reasons.push('Similar names');
  if (sameYear) reasons.push(a.birthYear === b.birthYear ? 'Same birth year' : 'Birth years within 1');
  if (sameDeathYear) reasons.push(a.deathYear === b.deathYear ? 'Same death year' : 'Death years within 1');
  if (birthPlaceSim >= 0.9) reasons.push('Same birth place');
  else if (birthPlaceSim >= 0.75) reasons.push('Similar birth place');
  if (deathPlaceSim >= 0.9) reasons.push('Same death place');
  if (sameLine) reasons.push('Same father and grandfather names');
  else if (parentSim >= 0.9) reasons.push('Matching parent names');
  if (spouseSim >= 0.9) reasons.push('Matching spouse names');

  const yearsDiffer = a.birthYear != null && b.birthYear != null && !sameYear;
  const score = (
    0.34 * firstSim +
    0.34 * lastSim +
    (sameYear ? 0.13 : 0) +
    (sameDeathYear ? 0.05 : 0) +
    (Math.max(birthPlaceSim, deathPlaceSim) * 0.06) +
    (parentSim * 0.05) +
    (spouseSim * 0.04) +
    (identicalNames ? 0.04 : 0) +
    (yearsDiffer ? -0.08 : 0)
  );
  // The given name, father's and grandfather's together are how a person is
  // identified in Arabic records; they do not need a year to go with them.
  const floor = sameLine && identicalNames && !yearsDiffer ? 0.88 : 0;
  return { score: Math.max(floor, Math.min(1, score)), reasons };
}

function gendersConflict(a, b) {
  const known = (gender) => gender != null && gender !== Gender.UnknownGender;
  return known(a.gender) && known(b.gender) && a.gender !== b.gender;
}

export function findDuplicatePersonCandidates(records = [], threshold = PERSON_THRESHOLD) {
  const persons = records.filter((record) => record.recordType === 'Person');
  const context = buildDuplicateContext(records);
  const blocks = new Map();
  const block = (key, profile) => {
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(profile);
  };
  for (const profile of context.profiles.values()) {
    if (!profile.given) continue;
    if (profile.last) block(`surname:${soundexKey(profile.last)}`, profile);
    const father = context.profiles.get(profile.father);
    if (father?.given) block(`line:${profile.given}|${father.given}`, profile);
  }
  const pairs = [];
  const compared = new Set();
  const flagged = new Set();
  const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const group of blocks.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        // Cheap test first: most pairs under one surname share nothing else.
        if (context.nameSimilarity(group[i].given, group[j].given) < MIN_FIELD_SIM) continue;
        const key = pairKey(group[i].id, group[j].id);
        if (compared.has(key)) continue;
        compared.add(key);
        const { score, reasons } = scorePersonPair(group[i], group[j], context);
        if (score < threshold) continue;
        pairs.push({ a: group[i].record, b: group[j].record, score, reasons });
        flagged.add(key);
      }
    }
  }
  for (const pair of findStructuralPersonCandidates(persons, context)) {
    if (pair.score >= threshold && !flagged.has(pairKey(pair.a.recordName, pair.b.recordName))) pairs.push(pair);
  }
  return pairs.sort((x, y) => y.score - x.score);
}

/**
 * Structural pass: the name-similarity scorer can never flag records without
 * names, but placeholder-heavy trees (very common in Arabic patrilineal data)
 * accumulate duplicate unnamed children created by repeated data entry. Flag
 * pairs that share the SAME parents (by record id) when their names are
 * identical or both missing, gender is compatible, and no birth year
 * contradicts the match.
 */
function findStructuralPersonCandidates(persons, context) {
  const byParents = new Map();
  for (const person of persons) {
    const parents = [...new Set(context.parentsByChild.get(person.recordName) || [])].sort();
    if (!parents.length) continue;
    const key = parents.join('|');
    if (!byParents.has(key)) byParents.set(key, []);
    byParents.get(key).push(context.profiles.get(person.recordName));
  }
  const out = [];
  for (const siblings of byParents.values()) {
    for (let i = 0; i < siblings.length; i++) {
      for (let j = i + 1; j < siblings.length; j++) {
        const a = siblings[i];
        const b = siblings[j];
        if (gendersConflict(a, b)) continue;
        // A surname alone names the family, not the child.
        const bothUnnamed = !a.given && !b.given;
        const sameSurname = a.last === b.last || !a.last || !b.last;
        if (a.given !== b.given || !sameSurname) continue;
        if (yearsApart(a.birthYear, b.birthYear) > 1 || livesConflict(a, b)) continue;
        // One is known to have died and nothing says when either was born:
        // as likely the next child given the same name as a second entry.
        const sameBirth = a.birthYear != null && b.birthYear != null;
        const maybeNamesake = !bothUnnamed && !sameBirth && a.deceased !== b.deceased;
        out.push({
          a: a.record,
          b: b.record,
          score: bothUnnamed ? 0.86 : maybeNamesake ? 0.8 : 0.92,
          reasons: ['Same parents', bothUnnamed ? 'Both unnamed' : 'Identical names'],
        });
      }
    }
  }
  return out;
}

export async function findDuplicatePersons(threshold = PERSON_THRESHOLD) {
  const db = getAppDataClient().records;
  const all = typeof db.all === 'function'
    ? await db.all()
    : (await db.query('Person', { limit: 100000 })).records;
  return filterSkippedDuplicatePairs('Person', findDuplicatePersonCandidates(all, threshold));
}

function buildDuplicateContext(records = []) {
  const people = new Map(records.filter((record) => record.recordType === 'Person').map((record) => [record.recordName, record]));
  const places = new Map(records.filter((record) => record.recordType === 'Place').map((record) => [record.recordName, record]));
  const eventsByPerson = new Map();
  for (const event of records.filter((record) => record.recordType === 'PersonEvent')) {
    const personId = refToRecordName(event.fields?.person?.value);
    if (!personId) continue;
    if (!eventsByPerson.has(personId)) eventsByPerson.set(personId, []);
    eventsByPerson.get(personId).push(event);
  }
  const families = records.filter((record) => record.recordType === 'Family');
  const childRelations = records.filter((record) => record.recordType === 'ChildRelation');
  const familyById = new Map(families.map((family) => [family.recordName, family]));
  const parentsByChild = new Map();
  const spousesByPerson = new Map();
  const childrenByParent = new Map();
  const push = (map, key, value) => {
    if (!key || !value) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  };
  for (const family of families) {
    const man = refToRecordName(family.fields?.man?.value);
    const woman = refToRecordName(family.fields?.woman?.value);
    push(spousesByPerson, man, woman);
    push(spousesByPerson, woman, man);
  }
  for (const relation of childRelations) {
    const family = familyById.get(refToRecordName(relation.fields?.family?.value));
    const childId = refToRecordName(relation.fields?.child?.value);
    const man = refToRecordName(family?.fields?.man?.value);
    const woman = refToRecordName(family?.fields?.woman?.value);
    push(parentsByChild, childId, man);
    push(parentsByChild, childId, woman);
    push(childrenByParent, man, childId);
    push(childrenByParent, woman, childId);
  }
  const fatherByChild = new Map();
  const motherByChild = new Map();
  for (const relation of childRelations) {
    const family = familyById.get(refToRecordName(relation.fields?.family?.value));
    const childId = refToRecordName(relation.fields?.child?.value);
    const man = refToRecordName(family?.fields?.man?.value);
    const woman = refToRecordName(family?.fields?.woman?.value);
    if (man && !fatherByChild.has(childId)) fatherByChild.set(childId, man);
    if (woman && !motherByChild.has(childId)) motherByChild.set(childId, woman);
  }
  const profiles = new Map([...people].map(([id, record]) => {
    const fields = record.fields || {};
    const deathYear = yearOf(fields.cached_deathDate?.value);
    return [id, {
      id,
      record,
      given: comparableName(fields.firstName?.value),
      last: comparableName(fields.lastName?.value),
      gender: fields.gender?.value,
      birthYear: yearOf(fields.cached_birthDate?.value),
      deathYear,
      deceased: deathYear != null || !!fields.isDeceased?.value,
      father: fatherByChild.get(id) || null,
      mother: motherByChild.get(id) || null,
    }];
  }));
  return {
    people, places, eventsByPerson, parentsByChild, spousesByPerson, childrenByParent, profiles,
    nameSimilarity: rememberedSimilarity(),
  };
}

/** A tree has few distinct names and very many pairs of people. */
function rememberedSimilarity() {
  const known = new Map();
  return (a, b) => {
    if (a === b) return 1;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    let value = known.get(key);
    if (value === undefined) {
      value = textSimilarity(a, b);
      known.set(key, value);
    }
    return value;
  };
}

function eventPlaceSimilarity(aId, bId, eventType, context) {
  const left = (context.eventsByPerson.get(aId) || []).filter((event) => eventConclusionType(event) === eventType);
  const right = (context.eventsByPerson.get(bId) || []).filter((event) => eventConclusionType(event) === eventType);
  let best = 0;
  for (const a of left) {
    for (const b of right) {
      best = Math.max(best, similarity(eventPlaceText(a, context), eventPlaceText(b, context)));
    }
  }
  return best;
}

function eventConclusionType(event) {
  return event?.fields?.conclusionType?.value || event?.fields?.eventType?.value || '';
}

function eventPlaceText(event, context) {
  const placeId = refToRecordName(event?.fields?.place?.value);
  const place = placeId ? context.places.get(placeId) : null;
  return event?.fields?.placeName?.value ||
    place?.fields?.placeName?.value ||
    place?.fields?.cached_normallocationString?.value ||
    place?.fields?.cached_normalLocationString?.value ||
    '';
}

function parentNameSimilarity(aId, bId, context) {
  return relatedNameSimilarity(context.parentsByChild.get(aId), context.parentsByChild.get(bId), context);
}

function spouseNameSimilarity(aId, bId, context) {
  return relatedNameSimilarity(context.spousesByPerson.get(aId), context.spousesByPerson.get(bId), context);
}

function relatedNameSimilarity(leftIds = [], rightIds = [], context) {
  let best = 0;
  for (const leftId of leftIds || []) {
    for (const rightId of rightIds || []) {
      const left = context.profiles.get(leftId);
      const right = context.profiles.get(rightId);
      if (!left?.given || !right?.given) continue;
      const first = context.nameSimilarity(left.given, right.given);
      const value = left.last && right.last ? (first + context.nameSimilarity(left.last, right.last)) / 2 : first;
      best = Math.max(best, value);
    }
  }
  return best;
}

function isAncestorPair(aId, bId, context) {
  return isAncestorOf(aId, bId, context) || isAncestorOf(bId, aId, context);
}

function isAncestorOf(ancestorId, descendantId, context, seen = new Set()) {
  if (!ancestorId || !descendantId || seen.has(ancestorId)) return false;
  seen.add(ancestorId);
  for (const childId of context.childrenByParent.get(ancestorId) || []) {
    if (childId === descendantId || isAncestorOf(childId, descendantId, context, seen)) return true;
  }
  return false;
}

export async function findDuplicateFamilies() {
  const db = getAppDataClient().records;
  const { records } = await db.query('Family', { limit: 100000 });
  const byPair = new Map();
  for (const r of records) {
    const m = refToRecordName(r.fields?.man?.value) || '';
    const w = refToRecordName(r.fields?.woman?.value) || '';
    if (!m && !w) continue;
    const key = [m, w].sort().join('|');
    if (!byPair.has(key)) byPair.set(key, []);
    byPair.get(key).push(r);
  }
  const pairs = [];
  for (const group of byPair.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        pairs.push({
          a: group[i],
          b: group[j],
          score: 1,
          reasons: ['Same partners'],
        });
      }
    }
  }
  return filterSkippedDuplicatePairs('Family', pairs);
}

export async function findDuplicateSources(threshold = SOURCE_THRESHOLD) {
  const db = getAppDataClient().records;
  const { records } = await db.query('Source', { limit: 100000 });
  const blocks = new Map();
  for (const r of records) {
    const title = normalize(r.fields?.title?.value || '');
    const key = title.slice(0, 6);
    if (!key) continue;
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(r);
  }
  const pairs = [];
  for (const group of blocks.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const titleSim = similarity(group[i].fields?.title?.value, group[j].fields?.title?.value);
        const authorSim = similarity(group[i].fields?.author?.value, group[j].fields?.author?.value);
        const score = 0.7 * titleSim + 0.3 * authorSim;
        if (score >= threshold) {
          const reasons = [];
          if (titleSim > 0.85) reasons.push('Similar title');
          if (authorSim > 0.85) reasons.push('Similar author');
          pairs.push({ a: group[i], b: group[j], score, reasons });
        }
      }
    }
  }
  pairs.sort((x, y) => y.score - x.score);
  return filterSkippedDuplicatePairs('Source', pairs);
}

function readPlaceDisplayName(record) {
  const fields = record?.fields || {};
  return (
    fields.placeName?.value ||
    fields.cached_normallocationString?.value ||
    fields.cached_normalizedLocationString?.value ||
    fields.cached_standardizedLocationString?.value ||
    fields.name?.value ||
    fields.title?.value ||
    ''
  );
}

function findDuplicatePlaceCandidates(records = [], threshold = PLACE_THRESHOLD) {
  const places = records.filter((record) => record.recordType === 'Place');
  const blocks = new Map();
  for (const place of places) {
    const name = readPlaceDisplayName(place);
    const block = normalize(name).slice(0, 6);
    if (!block) continue;
    if (!blocks.has(block)) blocks.set(block, []);
    blocks.get(block).push(place);
  }
  const pairs = [];
  for (const group of blocks.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];
        const score = similarity(readPlaceDisplayName(a), readPlaceDisplayName(b));
        if (score >= threshold) {
          const reasons = [];
          if (score >= 0.97) reasons.push('Nearly identical names');
          else reasons.push('Similar names');
          pairs.push({ a, b, score, reasons });
        }
      }
    }
  }
  return pairs.sort((x, y) => y.score - x.score);
}

export async function findDuplicatePlaces(threshold = PLACE_THRESHOLD) {
  const db = getAppDataClient().records;
  const { records } = await db.query('Place', { limit: 100000 });
  return filterSkippedDuplicatePairs('Place', findDuplicatePlaceCandidates(records, threshold));
}

export function duplicatePairKey(kind, a, b) {
  const left = typeof a === 'string' ? a : a?.recordName;
  const right = typeof b === 'string' ? b : b?.recordName;
  return [kind || a?.recordType || b?.recordType || 'Record', ...[left, right].filter(Boolean).sort()].join(':');
}

export async function getSkippedDuplicatePairs(kind = null) {
  const stored = await getAppDataClient().meta.get(SKIPPED_DUPLICATE_PAIRS_META);
  const list = Array.isArray(stored) ? stored : [];
  return kind ? list.filter((entry) => entry.kind === kind) : list;
}

export async function skipDuplicatePair(kind, a, b) {
  const db = getAppDataClient().meta;
  const list = await getSkippedDuplicatePairs();
  const key = duplicatePairKey(kind, a, b);
  if (list.some((entry) => entry.key === key)) return list;
  const next = [
    ...list,
    {
      key,
      kind,
      recordNames: [a?.recordName || a, b?.recordName || b].filter(Boolean).sort(),
      skippedAt: new Date().toISOString(),
    },
  ];
  await db.set(SKIPPED_DUPLICATE_PAIRS_META, next);
  return next;
}

export async function clearSkippedDuplicatePairs(kind = null) {
  const db = getAppDataClient().meta;
  if (!kind) {
    await db.set(SKIPPED_DUPLICATE_PAIRS_META, []);
    return [];
  }
  const next = (await getSkippedDuplicatePairs()).filter((entry) => entry.kind !== kind);
  await db.set(SKIPPED_DUPLICATE_PAIRS_META, next);
  return next;
}

async function filterSkippedDuplicatePairs(kind, pairs) {
  const skippedKeys = new Set((await getSkippedDuplicatePairs(kind)).map((entry) => entry.key));
  if (!skippedKeys.size) return pairs;
  return pairs.filter((pair) => !skippedKeys.has(duplicatePairKey(kind, pair.a, pair.b)));
}


export async function previewMergeRecords(targetName, sourceName) {
  const db = getAppDataClient().records;
  const all = await db.all();
  const source = all.find((r) => r.recordName === sourceName);
  if (!source) throw new Error('Record not found for merge preview');
  const rewrite = planReferenceRewrite(all, sourceName, targetName, source.recordType);
  const counts = countReferencesTo(all, sourceName);
  return {
    rewrittenReferenceCount: rewrite.rewrittenReferenceCount,
    dedupedRelationCount: rewrite.dedupedRelationCount,
    preservedRecordCount: rewrite.preservedRecordCount,
    deletedRecordNames: [sourceName, ...rewrite.deleteRecordNames],
    recordsWithReferences: counts.recordsWithReferences,
    warnings: [],
  };
}

export async function mergeRecordsSafely(targetName, sourceName, options = {}) {
  const { records: db, assets } = getAppDataClient();
  const all = await db.all();
  const target = all.find((r) => r.recordName === targetName);
  const source = all.find((r) => r.recordName === sourceName);
  if (!target || !source) throw new Error('Record not found for merge');
  if (target.recordType !== source.recordType) throw new Error('Cannot merge different record types');

  const mergedRecord = {
    ...target,
    fields: options.mergedFields ? { ...options.mergedFields } : { ...source.fields, ...target.fields },
  };
  const rewrite = planReferenceRewrite(all, sourceName, targetName, target.recordType);
  const lineageRecords = [];
  let lineageBatch = null;
  if (target.recordType === 'Source') {
    lineageBatch = createLineageBatchRecord({
      kind: 'duplicateMerge',
      sourceName: `${sourceName} into ${targetName}`,
      summary: `Duplicate source merge: ${sourceName} into ${targetName}`,
      importMeta: { mergeSurvivor: targetName, mergeDiscarded: sourceName },
    });
    lineageRecords.push(lineageBatch);
  }
  const sourceAssets = await assets.listForRecord(sourceName);
  const movedAssets = sourceAssets.map((asset) => ({ ...asset, ownerRecordName: targetName }));
  const saveByName = new Map(rewrite.saveRecords.map((r) => [r.recordName, r]));
  if (lineageBatch) {
    for (const eventDraft of rewrite.rewriteEvents.filter((event) => event.recordType === 'SourceRelation')) {
      const relation = saveByName.get(eventDraft.recordName) || all.find((record) => record.recordName === eventDraft.recordName);
      if (!relation) continue;
      const lineageEvent = createLineageEventRecord({
        eventType: 'rewritten',
        operation: 'duplicateMerge',
        sourceRelation: relation,
        lineageBatch: lineageBatch.recordName,
        details: `Citation reference rewired from ${sourceName} to ${targetName}.`,
        metadata: eventDraft,
      });
      lineageRecords.push(lineageEvent);
      saveByName.set(relation.recordName, applySourceRelationLineageFields(relation, {
        lineageBatch: lineageBatch.recordName,
        operation: 'duplicateMerge',
        updatedByEvent: lineageEvent.recordName,
      }));
    }
    for (const eventDraft of rewrite.dedupeEvents.filter((event) => event.recordType === 'SourceRelation')) {
      const relation = saveByName.get(eventDraft.kept) || all.find((record) => record.recordName === eventDraft.kept);
      if (!relation) continue;
      const lineageEvent = createLineageEventRecord({
        eventType: 'deduped',
        operation: 'duplicateMerge',
        sourceRelation: relation,
        previousSourceRelation: eventDraft.dropped,
        lineageBatch: lineageBatch.recordName,
        supersedes: [eventDraft.dropped],
        details: `Duplicate citation ${eventDraft.dropped} merged into ${eventDraft.kept}.`,
        metadata: eventDraft,
      });
      lineageRecords.push(lineageEvent);
      saveByName.set(relation.recordName, applySourceRelationLineageFields(relation, {
        lineageBatch: lineageBatch.recordName,
        operation: 'duplicateMerge',
        updatedByEvent: lineageEvent.recordName,
        supersedes: [eventDraft.dropped],
      }));
    }
  }
  saveByName.set(mergedRecord.recordName, mergedRecord);
  const deleteRecordNames = [sourceName, ...rewrite.deleteRecordNames.filter((name) => name !== targetName)];

  await db.transaction({
    saveRecords: [...saveByName.values(), ...lineageRecords],
    deleteRecordNames,
    saveAssets: movedAssets,
  });

  return {
    mergedRecord,
    rewrittenReferenceCount: rewrite.rewrittenReferenceCount,
    dedupedRelationCount: rewrite.dedupedRelationCount,
    preservedRecordCount: rewrite.preservedRecordCount,
    deletedRecordNames,
    warnings: [],
  };
}
