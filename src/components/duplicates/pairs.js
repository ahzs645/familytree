/** What the duplicates page compares, and what a merge writes. No React here. */
import { readRef } from '../../lib/schema.js';
import { isInternalField } from '../../lib/recordText.js';

const NAME_PARTS = ['namePrefix', 'prefix', 'title', 'firstName', 'nameMiddle', 'middleName', 'lastName', 'surname', 'nameSuffix', 'suffix'];
const NAME_COPIES = ['cached_fullName', 'cached_fullNameForSorting'];

const valueOf = (record, name) => record.fields?.[name]?.value ?? null;
const isBlank = (value) => value == null || value === '' || (Array.isArray(value) && value.length === 0);
const same = (left, right) => (
  (isBlank(left) && isBlank(right)) || JSON.stringify(readRef(left) || left) === JSON.stringify(readRef(right) || right)
);

/** Fields a person would recognise, those that differ first. */
export function comparedFields(a, b) {
  const names = new Set([...Object.keys(a.fields || {}), ...Object.keys(b.fields || {})]);
  return [...names]
    .filter((name) => !isInternalField(name) && !(isBlank(valueOf(a, name)) && isBlank(valueOf(b, name))))
    .map((name) => ({ name, a: valueOf(a, name), b: valueOf(b, name), same: same(valueOf(a, name), valueOf(b, name)) }))
    .sort((left, right) => left.same - right.same || left.name.localeCompare(right.name));
}

/** Start from the first record, filled in from the second. */
export function defaultChoices(rows) {
  return Object.fromEntries(rows.filter((row) => !row.same).map((row) => [row.name, isBlank(row.a) ? 'b' : 'a']));
}

/**
 * The fields of the merged record. Nothing is lost by accident: what the page
 * does not show comes from `a`, or from `b` where `a` has none.
 */
export function mergedFields(a, b, choices) {
  const fields = { ...b.fields, ...a.fields };
  for (const [name, side] of Object.entries(choices)) {
    const chosen = (side === 'b' ? b : a).fields?.[name];
    if (chosen === undefined) delete fields[name];
    else fields[name] = chosen;
  }
  if (a.recordType === 'Person') followChosenName(fields, a, b);
  return fields;
}

/** The stored full name is a copy of the parts, and has to say what they say. */
function followChosenName(fields, a, b) {
  const matches = (record) => NAME_PARTS.every((name) => same(fields[name]?.value, valueOf(record, name)));
  if (matches(a)) return;
  const source = matches(b) ? b : null;
  for (const name of NAME_COPIES) {
    if (source?.fields?.[name]) fields[name] = source.fields[name];
    else delete fields[name];
  }
  if (source) return;
  const full = NAME_PARTS.map((name) => fields[name]?.value).filter(Boolean).join(' ');
  if (full) fields.cached_fullName = { value: full, type: 'STRING' };
}

/** The pairs still to look at after `removedId` became part of `merged`. */
export function pairsAfterMerge(pairs, removedId, merged) {
  const seen = new Set();
  return pairs.flatMap((pair) => {
    const swap = (record) => ([removedId, merged.recordName].includes(record.recordName) ? merged : record);
    const next = { ...pair, a: swap(pair.a), b: swap(pair.b) };
    const key = [next.a.recordName, next.b.recordName].sort().join('|');
    if (next.a.recordName === next.b.recordName || seen.has(key)) return [];
    seen.add(key);
    return [next];
  });
}

/** Relatives by person and by family, to tell two people of one name apart. */
export function relativesIndex(people, families, childRelations) {
  const byId = new Map(people.map((person) => [person.recordName, person]));
  const familyById = new Map(families.map((family) => [family.recordName, family]));
  const parentsOf = new Map();
  const partnersOf = new Map();
  const childrenOf = new Map();
  const add = (map, key, id) => {
    if (!key || !byId.has(id)) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(id);
  };
  const partners = (family) => ['man', 'woman'].map((name) => readRef(family?.fields?.[name])).filter(Boolean);
  for (const family of families) {
    const [one, other] = partners(family);
    if (one && other) {
      add(partnersOf, one, other);
      add(partnersOf, other, one);
    }
    for (const id of partners(family)) add(partnersOf, family.recordName, id);
  }
  for (const relation of childRelations) {
    const child = readRef(relation.fields?.child);
    const family = familyById.get(readRef(relation.fields?.family));
    if (!family) continue;
    add(childrenOf, family.recordName, child);
    for (const parent of partners(family)) {
      add(parentsOf, child, parent);
      add(childrenOf, parent, child);
    }
  }
  const list = (map, id) => [...(map.get(id) || [])].map((key) => byId.get(key));
  return {
    people: byId,
    parents: (id) => list(parentsOf, id),
    partners: (id) => list(partnersOf, id),
    children: (id) => list(childrenOf, id),
  };
}
