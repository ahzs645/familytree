import { describe, expect, it } from 'vitest';
import { comparedFields, defaultChoices, mergedFields, pairsAfterMerge, relativesIndex } from './pairs.js';

const person = (recordName, fields) => ({
  recordName,
  recordType: 'Person',
  fields: Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, { value }])),
});
const a = person('a', { firstName: 'Ada', lastName: 'Oak', cached_fullName: 'Ada Oak', cached_fullNameForSorting: 'Oak, Ada', gedcomID: 'I1' });
const b = person('b', { firstName: 'Adah', lastName: 'Oak', cached_fullName: 'Adah Oak', cached_fullNameForSorting: 'Oak, Adah', nameSuffix: 'II', isPrivate: true });
const values = (fields) => Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.value]));

describe('comparing two records', () => {
  it('shows what differs first, and no bookkeeping', () => {
    const rows = comparedFields(a, b);
    expect(rows.map((row) => [row.name, row.same])).toEqual([
      ['firstName', false], ['isPrivate', false], ['nameSuffix', false], ['lastName', true],
    ]);
    expect(defaultChoices(rows)).toEqual({ firstName: 'a', isPrivate: 'b', nameSuffix: 'b' });
  });
});

describe('the merged record', () => {
  it('keeps the first record and its full name when only that name is chosen', () => {
    expect(values(mergedFields(a, b, { firstName: 'a', nameSuffix: 'a', isPrivate: 'a' }))).toEqual({
      firstName: 'Ada', lastName: 'Oak', cached_fullName: 'Ada Oak', cached_fullNameForSorting: 'Oak, Ada', gedcomID: 'I1',
    });
  });

  it('takes the full name along when the other name is chosen', () => {
    const merged = values(mergedFields(a, b, { firstName: 'b', nameSuffix: 'b' }));
    expect(merged.cached_fullName).toBe('Adah Oak');
    expect(merged.cached_fullNameForSorting).toBe('Oak, Adah');
    expect(merged.gedcomID).toBe('I1');
  });

  it('writes a new full name for a mixture', () => {
    const merged = values(mergedFields(a, b, { firstName: 'a', nameSuffix: 'b' }));
    expect(merged.cached_fullName).toBe('Ada Oak II');
    expect(merged).not.toHaveProperty('cached_fullNameForSorting');
  });
});

it('points later pairs at the merged record instead of the deleted one', () => {
  const c = person('c', {});
  const merged = person('a', { firstName: 'Ada' });
  const rest = pairsAfterMerge([{ a, b, score: 1 }, { a: b, b: c, score: 0.9 }, { a, b: c, score: 0.8 }], 'b', merged);
  expect(rest).toEqual([{ a: merged, b: c, score: 0.9 }]);
});

it('knows the relatives that tell two people apart', () => {
  const ref = (id) => ({ value: { recordName: id } });
  const family = { recordName: 'f', recordType: 'Family', fields: { man: ref('a'), woman: ref('b') } };
  const c = person('c', {});
  const index = relativesIndex([a, b, c], [family], [{ fields: { child: ref('c'), family: ref('f') } }]);
  expect(index.parents('c')).toEqual([a, b]);
  expect(index.partners('a')).toEqual([b]);
  expect(index.children('f')).toEqual([c]);
});
