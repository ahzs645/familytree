import { beforeAll, describe, expect, it } from 'vitest';
import { loadCatalog } from '../lib/translate.js';
import { formatEventDate, parseEventDate } from './formatDate.js';

const en = { locale: 'en', calendar: 'gregory', numberingSystem: 'latn' };
const enHijri = { ...en, calendar: 'islamic-umalqura' };
const ar = { locale: 'ar', calendar: 'gregory', numberingSystem: 'latn' };
const arHijri = { ...ar, calendar: 'islamic-umalqura' };

beforeAll(async () => {
  await Promise.all([loadCatalog('ar'), loadCatalog('vi')]);
});

describe('formatEventDate with the Gregorian setting', () => {
  it.each([
    ['1961', '1961'],
    ['1961-02', 'Feb 1961'],
    ['1961-02-27', 'Feb 27, 1961'],
    ['28/11/1957', 'Nov 28, 1957'],
    ['September 2014', 'Sep 2014'],
    ['ABT 1820', 'about 1820'],
    ['BET 1701 AND 1704', 'between 1701 and 1704'],
    ['44 BC', '44 BC'],
    ['unknown', 'unknown'],
    ['1380', '1380'],
  ])('%s', (raw, shown) => {
    expect(formatEventDate(raw, en)).toBe(shown);
  });

  it('shows both calendars for a date that was recorded in Hijri', () => {
    expect(formatEventDate('1380 هـ', en)).toBe('1380 AH (1960–1961)');
    expect(formatEventDate('1380 هـ', ar)).toBe('1380 هـ (1960–1961 م)');
    expect(formatEventDate('12 Ramadan 1380 AH', en)).toBe('12 Ramadan 1380 AH (≈ Feb 27, 1961)');
    expect(formatEventDate('رمضان ١٣٨٠', en)).toBe('Ramadan 1380 AH (Feb 1961 – Mar 1961)');
  });
});

describe('formatEventDate with a Hijri setting', () => {
  it('adds the Hijri date to a Gregorian one', () => {
    expect(formatEventDate('1961', enHijri)).toBe('1961 (1380–1381 AH)');
    expect(formatEventDate('1961', arHijri)).toBe('1961 م (1380–1381 هـ)');
    expect(formatEventDate('1961-02', enHijri)).toBe('Feb 1961 (Shaban – Ramadan 1380 AH)');
    expect(formatEventDate('1961-02-27', enHijri)).toBe('Feb 27, 1961 (≈ 12 Ramadan 1380 AH)');
    expect(formatEventDate('1380 هـ', arHijri)).toBe('1380 هـ (1960–1961 م)');
  });

  it('keeps qualifiers, ranges and phrases', () => {
    expect(formatEventDate('ABT 1961', enHijri)).toBe('about 1961 (1380–1381 AH)');
    expect(formatEventDate('حوالي 1380 هـ', ar)).toBe('حوالي 1380 هـ (1960–1961 م)');
    expect(formatEventDate('BET 1380 AND 1385 AH', en)).toBe('between 1380 AH (1960–1961) and 1385 AH (1965–1966)');
    expect(formatEventDate('INT 1961 (census)', enHijri)).toBe('1961 (1380–1381 AH) (census)');
  });

  it('does not call a recorded pair approximate', () => {
    expect(formatEventDate('12 رمضان 1380 هـ الموافق 28 فبراير 1961 م', en)).toBe('12 Ramadan 1380 AH (Feb 28, 1961)');
  });

  it('leaves dates that have no Hijri equivalent alone', () => {
    expect(formatEventDate('500', enHijri)).toBe('500');
    expect(formatEventDate('44 BC', enHijri)).toBe('44 BC');
    expect(formatEventDate('unknown', enHijri)).toBe('unknown');
  });
});

describe('parseEventDate', () => {
  it('always returns Gregorian parts', () => {
    expect(parseEventDate('12 رمضان 1380')).toEqual({ year: 1961, month: 2, day: 27 });
    expect(parseEventDate('1380 AH')).toEqual({ year: 1960, month: null, day: null });
    expect(parseEventDate('١٢ آذار ١٩٦١')).toEqual({ year: 1961, month: 3, day: 12 });
    expect(parseEventDate('١٣٨٠')).toEqual({ year: 1380, month: null, day: null });
    expect(parseEventDate('10 04 2000')).toEqual({ year: 2000, month: 4, day: 10 });
  });
});
