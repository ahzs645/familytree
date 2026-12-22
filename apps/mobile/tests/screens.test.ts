import { describe, expect, it } from 'vitest';
import { listAnniversaries } from '../src/data/anniversaries';
import { FamilyModel } from '../src/data/family';
import { dateProblem, latinDigits, readDate, writeDate } from '../src/features/edit/dates';
import { buildPeopleList, NO_FILTER } from '../src/features/people/listing';
import { createFormatter } from '../src/i18n/format';
import { decodeLegacy } from '../src/i18n/textDecoder';
import { person, sampleRecords } from './fixtures';

const formatter = (locale: 'en' | 'ar') => createFormatter({ locale, direction: locale === 'ar' ? 'rtl' : 'ltr', numberingSystem: 'latn', calendar: 'gregory' });

describe('date fields', () => {
  it('writes back what it read', () => {
    for (const raw of ['', '1950', 'MAR 1950', '12 MAR 1950', 'ABT 1820', 'BEF 3 JAN 1900', 'BET 1701 AND 1704']) {
      expect(writeDate(readDate(raw)!)).toBe(raw);
    }
  });

  it('leaves dates alone that say more than the fields can hold', () => {
    for (const raw of ['44 BC', 'spring of 1912, by the river', 'FROM 1901 TO 1903']) expect(readDate(raw)).toBeNull();
  });

  it('catches impossible days and accepts Arabic digits', () => {
    const at = (day: string, month: number | null, year: string) => ({ precision: '' as const, first: { day, month, year }, second: { day: '', month: null, year: '' } });
    expect(dateProblem(at('31', 4, '1950'))).toBe('day');
    expect(dateProblem(at('29', 2, '1952'))).toBeNull();
    expect(latinDigits('١٩٥٠')).toBe('1950');
  });
});

describe('people list', () => {
  const model = new FamilyModel(sampleRecords());
  const names = (items: ReturnType<typeof buildPeopleList>) => items.flatMap((item) => (item.kind === 'person' ? [item.person.id] : []));

  it('groups by letter, whatever form the alef has', () => {
    const items = buildPeopleList([...model.people], 'given', NO_FILTER, formatter('ar'));
    const letters = items.flatMap((item) => (item.kind === 'letter' ? [item.label] : []));
    expect(new Set(letters).size).toBe(letters.length);
    expect(letters).toContain('ا');
    expect(names(items)).toHaveLength(10);
  });

  it('sorts by age with undated people last, and filters', () => {
    expect(names(buildPeopleList(model.people, 'oldest', NO_FILTER, formatter('en'))).slice(0, 3)).toEqual(['adam', 'salim', 'omar']);
    expect(names(buildPeopleList(model.people, 'youngest', NO_FILTER, formatter('en'))).slice(0, 3)).toEqual(['omar', 'salim', 'adam']);
    expect(names(buildPeopleList(model.people, 'given', { ...NO_FILTER, sex: 'female' }, formatter('en'))).sort()).toEqual(['huda', 'layla', 'mona', 'noor', 'rana']);
  });
});

describe('anniversaries', () => {
  it('starts with the next one, across the turn of the year, and skips vague dates', () => {
    const born = (id: string, date: string) => person(id, id, 0, { cached_birthDate: { value: date, type: 'STRING' } });
    const model = new FamilyModel([born('a', '5 JAN 1950'), born('b', '20 DEC 1960'), born('c', 'ABT 1 JAN 1900'), born('d', '1970')]);
    const list = listAnniversaries(model, new Date(2026, 11, 22), () => '');
    expect(list.map((entry) => [entry.personId, entry.inDays, entry.years])).toEqual([['a', 14, 77], ['b', 363, 67]]);
  });
});

describe('legacy text', () => {
  it('decodes the encodings Hermes does not know', () => {
    expect(decodeLegacy(new Uint8Array([0x4a, 0xe9, 0x80]), 'windows-1252')).toBe('Jé€');
    expect(decodeLegacy(new Uint8Array([0x39, 0x06, 0x31, 0x06]), 'utf-16le')).toBe('عر');
    expect(decodeLegacy(new Uint8Array([0x4a, 0x8e]), 'macintosh')).toBe('Jé');
  });
});
