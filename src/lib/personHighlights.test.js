import { describe, expect, it } from 'vitest';
import { Gender } from '../models/index.js';
import { defaultHighlightIds, filterByHighlights, withHighlights } from './personHighlights.js';

const person = (id, extra = {}) => ({ id, gender: Gender.Male, childrenCount: 0, marriageAge: null, fatherAgeAtBirth: null, motherAgeAtBirth: null, ...extra });

describe('distinctive persons', () => {
  const rows = withHighlights([
    person('plain'),
    person('elder', { birthYear: 1800, deathYear: 1890, birthDate: '1800', deathDate: '1890', lastName: 'Example' }),
    person('mother', { gender: Gender.Female, childrenCount: 7 }),
    person('late', { marriageAge: 52 }),
  ]);

  it('does not open on people whose record is merely incomplete', () => {
    // With no marker field the page used to fall back to "missing birth date",
    // which is nearly everyone in a real tree.
    expect(rows.find((row) => row.id === 'plain').highlights).toContain('missingBirth');
    expect(defaultHighlightIds()).not.toContain('missingBirth');
    expect(filterByHighlights(rows, defaultHighlightIds()).map((row) => row.id)).toEqual(['elder', 'mother', 'late']);
  });

  it('matches any or all of the chosen reasons, and everyone when none is chosen', () => {
    expect(filterByHighlights(rows, ['missingBirth', 'manyChildren'], 'all').map((row) => row.id)).toEqual(['mother']);
    expect(filterByHighlights(rows, [])).toHaveLength(4);
  });
});
