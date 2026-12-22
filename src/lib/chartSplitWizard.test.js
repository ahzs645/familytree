import { describe, expect, it } from 'vitest';
import { defaultSplitPerson, splitChartName } from './chartSplitWizard.js';

const persons = [{ recordName: 'first' }, { recordName: 'start' }, { recordName: 'active' }];

describe('who the split starts with', () => {
  it('is the person being worked on, not the first in the list', () => {
    expect(defaultSplitPerson(persons, 'active', 'start')).toBe('active');
  });

  it('falls back to the start person, then the first', () => {
    expect(defaultSplitPerson(persons, null, 'start')).toBe('start');
    expect(defaultSplitPerson(persons, 'deleted', 'start')).toBe('start');
    expect(defaultSplitPerson(persons, 'deleted', undefined)).toBe('first');
    expect(defaultSplitPerson([], 'active', 'start')).toBe('');
  });
});

describe('names of split charts', () => {
  it('puts the prefix first, and leaves the name alone without one', () => {
    expect(splitChartName(' Reunion ', 'Generations 1–3')).toBe('Reunion: Generations 1–3');
    expect(splitChartName('  ', 'Generations 1–3')).toBe('Generations 1–3');
  });
});
