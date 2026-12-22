import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FAMILY_EVENT_TYPES, PERSON_EVENT_TYPES, PERSON_FACT_TYPES, ADDITIONAL_NAME_TYPES } from '@core/catalogs.js';
import { flattenKeys, flattenMessages } from '@core/translate.js';
import ar from '../src/locales/ar.json';
import en from '../src/locales/en.json';
import vi from '../src/locales/vi.json';
import { createFormatter, type Localization } from '../src/i18n/format';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (
  entry.isDirectory() ? files(path.join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [path.join(dir, entry.name)] : []
));
const keys = new Set(flattenKeys(en) as string[]);
const base: Localization = { locale: 'en', direction: 'ltr', numberingSystem: 'auto', calendar: 'gregory' };

describe('translations', () => {
  it('has every key, with the same placeholders, in all three languages', () => {
    for (const catalog of [ar, vi]) {
      expect(new Set(flattenKeys(catalog) as string[])).toEqual(keys);
      expect((flattenMessages(catalog) as [string, string][]).filter(([, message]) => !message.trim() && message !== ' ')).toEqual([]);
    }
    const holes = (catalog: object) => Object.fromEntries((flattenMessages(catalog) as [string, string][])
      .filter(([key]) => keys.has(key)).map(([key, message]) => [key, (message.match(/\{\w+\}/g) ?? []).sort().join()]));
    expect(holes(ar)).toEqual(holes(en));
    expect(holes(vi)).toEqual(holes(en));
  });

  it('defines every key the screens ask for', () => {
    const used = files(path.join(__dirname, '../src')).flatMap((file) => (
      [...readFileSync(file, 'utf8').matchAll(/\bt\((?:[^'"`()]*\? )?'([\w.]+)'(?: : '([\w.]+)')?/g)].flatMap((match) => [match[1]!, match[2]].filter(Boolean) as string[])
    ));
    expect(used.length).toBeGreaterThan(200);
    expect([...new Set(used)].filter((key) => !keys.has(key))).toEqual([]);
  });

  it('names every event, fact and name type', () => {
    const types = [...PERSON_EVENT_TYPES, ...FAMILY_EVENT_TYPES, ...PERSON_FACT_TYPES, ...ADDITIONAL_NAME_TYPES] as { id: string }[];
    expect(types.filter((type) => !keys.has(`types.${type.id}`))).toEqual([]);
  });
});

describe('formatting', () => {
  const english = createFormatter(base);
  const arabic = createFormatter({ ...base, locale: 'ar', direction: 'rtl', numberingSystem: 'arab' });

  it('writes qualified dates in the language of the interface', () => {
    expect(english.date('ABT 1820')).toBe('about 1820');
    expect(english.date('28/11/1957')).toBe('Nov 28, 1957');
    expect(arabic.date('BEF 1900')).toBe('قبل ١٩٠٠');
    expect(arabic.date('BET 1701 AND 1704')).toBe('بين ١٧٠١ و١٧٠٤');
  });

  it('picks Arabic plural forms and digits', () => {
    expect(arabic.t('people.count', { count: 2 })).toBe('شخصان');
    expect(arabic.t('people.count', { count: 5 })).toBe('٥ أشخاص');
    expect(arabic.t('people.count', { count: 836 })).toBe('٨٣٦ شخصًا');
    expect(english.t('people.count', { count: 1 })).toBe('1 person');
  });

  it('converts full dates to the Hijri calendar', () => {
    const hijri = createFormatter({ ...base, calendar: 'islamic-umalqura' });
    expect(hijri.date('2000-04-06')).toContain('1421');
    expect(hijri.date('1950')).toBe('1950');
  });

  it('falls back to the wording in the file for unknown types', () => {
    expect(english.typeLabel('UniqueID_PersonEvent_Birth')).toBe('Birth');
    expect(english.typeLabel('custom-1', 'First bicycle')).toBe('First bicycle');
  });
});
