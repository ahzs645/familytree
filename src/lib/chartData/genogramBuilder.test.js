import { describe, expect, it } from 'vitest';
import { genogramAnnotations, normalizeGenogramConfig } from './genogramBuilder.js';

describe('genogram presentation options', () => {
  it('normalizes Mac event position and background choices', () => {
    expect(normalizeGenogramConfig({ eventPosition: 'below', eventBackground: 'filled' })).toMatchObject({ eventPosition: 'below', eventBackground: 'filled' });
    expect(normalizeGenogramConfig({ eventPosition: 'above', eventBackground: 'other' })).toMatchObject({ eventPosition: 'right', eventBackground: 'none' });
  });
});

describe('genogram annotations', () => {
  it('names events and facts in words, never by their stored identifier', () => {
    const lines = genogramAnnotations({
      events: [{ type: 'Birth', year: 1931 }],
      facts: [{ type: 'Occupation', value: 'Farmer' }],
    });
    expect(lines).toEqual(['Birth 1931', 'Occupation: Farmer']);
    expect(genogramAnnotations({ events: [{ type: 'PersonEvent_Birth', year: 1931 }] })[0]).not.toContain('_');
  });

  it('leaves out lines that say nothing and keeps to the limit', () => {
    expect(genogramAnnotations({ facts: [{ type: 'Occupation', value: '' }] })).toEqual([]);
    expect(genogramAnnotations({ events: [1, 2, 3, 4].map((n) => ({ type: 'Birth', year: 1900 + n })) })).toHaveLength(3);
    expect(genogramAnnotations({ events: [{ type: 'Baptism' }, { type: 'Baptism', placeName: 'Springfield' }] })).toEqual(['Baptism Springfield']);
    expect(genogramAnnotations(null)).toEqual([]);
  });
});
