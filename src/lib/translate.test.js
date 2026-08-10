import { describe, expect, it } from 'vitest';
import { flattenKeys, MESSAGE_CATALOGS, translate } from './translate.js';

describe('translation catalogs', () => {
  it('keeps English and Arabic catalog keys aligned', () => {
    const en = flattenKeys(MESSAGE_CATALOGS.en).sort();
    const ar = flattenKeys(MESSAGE_CATALOGS.ar).sort();
    expect(ar).toEqual(en);
  });

  // Guards the alignment test above against the bug it used to have: a
  // namespace containing a message called "other" was mistaken for a plural
  // form set, so flattenKeys stopped there and never enumerated its children.
  it('descends into namespaces that merely contain a plural-category name', () => {
    const keys = flattenKeys(MESSAGE_CATALOGS.en);
    expect(MESSAGE_CATALOGS.en.nav.other).toBeTypeOf('string');
    expect(keys).toContain('nav.other');
    expect(keys).toContain('nav.persons');
    expect(keys).not.toContain('nav');
  });

  it('still treats a real plural form set as one leaf key', () => {
    const keys = flattenKeys({ common: { records: { one: '1 record', other: '{count} records' } } });
    expect(keys).toEqual(['common.records']);
  });

  it('interpolates and pluralizes messages by locale', () => {
    expect(translate('common.records', { count: 1 }, { localization: { locale: 'en' } })).toBe('1 record');
    expect(translate('common.records', { count: 3 }, { localization: { locale: 'en' } })).toBe('3 records');
    expect(translate('persons.summary', { visible: '٢', total: '٥' }, { localization: { locale: 'ar' } })).toBe('٢ من ٥');
  });
});
