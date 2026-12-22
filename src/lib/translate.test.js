import { describe, expect, it } from 'vitest';
import { flattenKeys, flattenMessages, MESSAGE_CATALOGS, translate } from './translate.js';
import { SUPPORTED_LOCALES } from './i18n.js';

const TRANSLATIONS = SUPPORTED_LOCALES.map(({ value }) => value).filter((value) => value !== 'en');

describe('translation catalogs', () => {
  it.each(TRANSLATIONS)('keeps the %s catalog keys aligned with English', (language) => {
    const en = flattenKeys(MESSAGE_CATALOGS.en).sort();
    expect(flattenKeys(MESSAGE_CATALOGS[language]).sort()).toEqual(en);
  });

  // A dropped or renamed placeholder silently loses the value it stood for.
  // Plural sets are compared as a whole: "one" may legitimately omit {count}.
  it.each(TRANSLATIONS)('keeps the %s placeholders aligned with English', (language) => {
    const names = (message) => [...new Set(JSON.stringify(message).match(/\{\w+\}/g) || [])].sort();
    const at = (catalog, key) => key.split('.').reduce((node, part) => node?.[part], catalog);
    const drift = flattenKeys(MESSAGE_CATALOGS.en).filter((key) => (
      names(at(MESSAGE_CATALOGS.en, key)).join() !== names(at(MESSAGE_CATALOGS[language], key)).join()
    ));
    expect(drift).toEqual([]);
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

describe('catalog values are catalog text, not source code', () => {
  // `t(key, { defaultValue: `${a} of ${b}` })` is a template literal evaluated
  // at runtime, so the fallback is correct — but a tool that harvests those
  // defaults into the catalog by reading the source captures the unevaluated
  // text. The catalog then wins over the fallback and the UI renders a literal
  // `${markers.length}`. Four keys reached this state before it was caught.
  it('has no unevaluated template expressions', () => {
    for (const [locale, catalog] of Object.entries(MESSAGE_CATALOGS)) {
      const offenders = flattenMessages(catalog)
        .filter(([, value]) => typeof value === 'string' && value.includes('${'));
      expect(offenders, `${locale}: \${...} survives in ${offenders.map(([k]) => k).join(', ')}`).toEqual([]);
    }
  });

  // interpolate() substitutes {name}; anything else in braces is printed
  // verbatim, so a mismatched placeholder is a visible defect rather than a
  // silently empty string.
  it('uses only simple {name} placeholders', () => {
    const BRACED = /\{([^}]*)\}/g;
    for (const [locale, catalog] of Object.entries(MESSAGE_CATALOGS)) {
      for (const [key, value] of flattenMessages(catalog)) {
        if (typeof value !== 'string') continue;
        for (const [, inner] of value.matchAll(BRACED)) {
          expect(inner, `${locale}: ${key} has placeholder {${inner}}`).toMatch(/^\w+$/);
        }
      }
    }
  });
});
