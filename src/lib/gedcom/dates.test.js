import { describe, expect, it } from 'vitest';
import { fromGedcomDate, toGedcomDate } from './dates.js';

describe('toGedcomDate', () => {
  it.each([
    ['2000-04-10', '10 APR 2000'],
    ['2000-04', 'APR 2000'],
    ['2000', '2000'],
    ['10 04 2000', '10 APR 2000'],
    ['28/11/1957', '28 NOV 1957'],
    ['September 2014', 'SEP 2014'],
    ['١٢ آذار ١٩٦١', '12 MAR 1961'],
    ['ABT 1950', 'ABT 1950'],
    ['CAL 1950', 'CAL 1950'],
    ['EST 1950-05', 'EST MAY 1950'],
    ['BEF 1950-05-01', 'BEF 1 MAY 1950'],
    ['AFT 1950', 'AFT 1950'],
    ['BET 1950 AND 1955-02-03', 'BET 1950 AND 3 FEB 1955'],
    ['FROM 1950 TO 1955', 'FROM 1950 TO 1955'],
    ['حوالي 1950', 'ABT 1950'],
    ['1380', '1380'],
  ])('%s', (raw, value) => {
    expect(toGedcomDate(raw, '5.5.1')).toEqual({ value, phrase: '', hijri: false });
    expect(toGedcomDate(raw, '7.0')).toEqual({ value, phrase: '', hijri: false });
  });

  it('spells eras and calendars the way each version does', () => {
    expect(toGedcomDate('44 BC', '5.5.1').value).toBe('44 B.C.');
    expect(toGedcomDate('44 BC', '7.0').value).toBe('44 BCE');
    expect(toGedcomDate('@#DJULIAN@ 1 JAN 1700', '5.5.1').value).toBe('@#DJULIAN@ 1 JAN 1700');
    expect(toGedcomDate('@#DJULIAN@ 1 JAN 1700', '7.0').value).toBe('JULIAN 1 JAN 1700');
  });

  it('writes Hijri dates as the Gregorian days they cover and keeps the wording', () => {
    const cases = {
      '12 رمضان 1380 هـ': '27 FEB 1961',
      '١٣٨٠ هـ': 'BET 25 JUN 1960 AND 13 JUN 1961',
      'قبل 1380 هـ': 'BEF 25 JUN 1960',
      'بعد 1380 هـ': 'AFT 13 JUN 1961',
      'حوالي 1380 هـ': 'ABT 1960',
      'BET 1380 AND 1385 AH': 'BET 25 JUN 1960 AND 20 APR 1966',
    };
    for (const [raw, value] of Object.entries(cases)) {
      for (const version of ['5.5.1', '7.0']) {
        expect(toGedcomDate(raw, version), raw).toEqual({ value, phrase: raw, hijri: true });
      }
    }
  });

  it('keeps text that is not a date as a phrase', () => {
    expect(toGedcomDate('غير معروف', '7.0')).toEqual({ value: '', phrase: 'غير معروف', hijri: false });
    expect(toGedcomDate('(unknown)', '5.5.1')).toEqual({ value: '', phrase: 'unknown', hijri: false });
    expect(toGedcomDate('INT 1820 (census)', '7.0')).toEqual({ value: '1820', phrase: 'census', hijri: false });
    expect(toGedcomDate('', '7.0')).toBeNull();
  });
});

describe('fromGedcomDate', () => {
  it('restores the wording a Hijri date was recorded with', () => {
    expect(fromGedcomDate('INT 27 FEB 1961 (12 رمضان 1380)', { hijri: '12 رمضان 1380' })).toBe('12 رمضان 1380');
    expect(fromGedcomDate('27 FEB 1961', { phrase: '12 رمضان 1380' })).toBe('12 رمضان 1380');
  });

  it('keeps other phrases beside the date', () => {
    expect(fromGedcomDate('1820', { phrase: 'census' })).toBe('INT 1820 (census)');
    expect(fromGedcomDate('', { phrase: 'unknown' })).toBe('unknown');
    expect(fromGedcomDate('(unknown)')).toBe('unknown');
    expect(fromGedcomDate('BET 1950 AND 1955')).toBe('BET 1950 AND 1955');
  });
});
