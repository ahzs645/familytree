import { describe, expect, it, vi } from 'vitest';
import { additionalNameSuffix, decorateSummaryName, loadAdditionalNameSuffixes } from './additionalNames.js';

const names = vi.hoisted(() => ({ records: [] }));
vi.mock('./data/AppDataClient.js', () => ({ getAppDataClient: () => ({ records: { query: async () => ({ records: names.records }) } }) }));

describe('loadAdditionalNameSuffixes', () => {
  it('knows the types of trees imported from MacFamilyTree', async () => {
    // Their ids start with "UniqueID_", which hid every single-type choice.
    const name = (type, value) => ({ fields: { person: { value: 'p1---Person' }, name: { value }, conclusionType: { value: type } } });
    names.records = [
      name('UniqueID_AdditionalName_Nickname---ConclusionAdditionalNameType', 'Abu Ali'),
      name('MarriedName---ConclusionAdditionalNameType', 'Khalil'),
    ];
    expect((await loadAdditionalNameSuffixes('nickname')).get('p1')).toBe(' “Abu Ali”');
    expect((await loadAdditionalNameSuffixes('married-name')).get('p1')).toBe(' (Khalil)');
    expect((await loadAdditionalNameSuffixes('all')).get('p1')).toBe(' “Abu Ali” (Khalil)');
    expect(await loadAdditionalNameSuffixes('none')).toBe(null);
  });
});

describe('additionalNameSuffix', () => {
  it('quotes nicknames and parenthesises other variants', () => {
    expect(additionalNameSuffix([{ type: 'nickname', value: 'Abu Ali' }])).toBe(' “Abu Ali”');
    expect(additionalNameSuffix([{ type: 'marriedname', value: 'Khalil' }])).toBe(' (Khalil)');
  });

  it('joins multiple variants and dedupes repeated values', () => {
    expect(additionalNameSuffix([
      { type: 'nickname', value: 'Abu Ali' },
      { type: 'marriedname', value: 'Khalil' },
      { type: 'familyname', value: 'Khalil' },
    ])).toBe(' “Abu Ali” (Khalil)');
  });

  it('returns empty for no entries', () => {
    expect(additionalNameSuffix([])).toBe('');
    expect(additionalNameSuffix(null)).toBe('');
  });
});

describe('decorateSummaryName', () => {
  it('appends the suffix for a mapped person and leaves others untouched', () => {
    const suffixes = new Map([['p1', ' “Abu Ali”']]);
    expect(decorateSummaryName({ recordName: 'p1', fullName: 'Ali' }, suffixes).fullName).toBe('Ali “Abu Ali”');
    expect(decorateSummaryName({ recordName: 'p2', fullName: 'Omar' }, suffixes).fullName).toBe('Omar');
  });

  it('is a no-op without a map', () => {
    const summary = { recordName: 'p1', fullName: 'Ali' };
    expect(decorateSummaryName(summary, null)).toBe(summary);
  });
});
