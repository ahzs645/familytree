import { describe, expect, it } from 'vitest';
import { isAncestorChartEmpty } from './chartEmptyRules.js';

const lone = { person: { recordName: 'p1' }, father: null, mother: null, siblings: [], generation: 0 };
const withFather = { ...lone, father: { person: { recordName: 'p2' }, father: null, mother: null } };

describe('isAncestorChartEmpty', () => {
  it('is true for a pedigree chart of someone with no parents on either side', () => {
    expect(isAncestorChartEmpty('ancestor', lone)).toBe(true);
    expect(isAncestorChartEmpty('fan', lone)).toBe(true);
    expect(isAncestorChartEmpty('circular', lone)).toBe(true);
  });

  it('is false as soon as one ancestor exists, so real empty slots still draw', () => {
    expect(isAncestorChartEmpty('ancestor', withFather)).toBe(false);
    expect(isAncestorChartEmpty('fan', withFather)).toBe(false);
  });

  it('leaves charts that show more than ancestry alone', () => {
    for (const type of ['descendant', 'hourglass', 'tree', 'family-chart', 'timeline', 'statistics']) {
      expect(isAncestorChartEmpty(type, lone)).toBe(false);
    }
  });

  it('leaves the Fan chart alone in descendant mode', () => {
    expect(isAncestorChartEmpty('fan', lone, { mode: 'descendant' })).toBe(false);
    expect(isAncestorChartEmpty('fan', lone, { mode: 'ancestor' })).toBe(true);
  });

  it('treats a tree that has not loaded yet as not-empty', () => {
    expect(isAncestorChartEmpty('ancestor', null)).toBe(false);
    expect(isAncestorChartEmpty('ancestor', undefined)).toBe(false);
  });
});
