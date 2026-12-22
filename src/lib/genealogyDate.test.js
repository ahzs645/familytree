import { describe, expect, it } from 'vitest';
import {
  CALENDAR,
  DATE_PRECISION,
  ageInYears,
  compareGenealogyDates,
  extractComparableDate,
  gregorianDateText,
  hijriReadingOf,
  isHijriDate,
  normalizeDateString,
  normalizeGedcomDateLine,
  parseGenealogyDate,
  sortGenealogyDates,
} from './genealogyDate.js';

describe('genealogyDate', () => {
  it('parses exact dates with day, month, and year precision', () => {
    const parsed = parseGenealogyDate('4 jan 1900');

    expect(parsed).toMatchObject({
      precision: DATE_PRECISION.EXACT,
      calendar: CALENDAR.GREGORIAN,
      normalized: '4 JAN 1900',
    });
    expect(parsed.comparable.start).toEqual({ year: 1900, month: 1, day: 4 });
  });

  it('parses partial dates and keeps only known comparable parts', () => {
    expect(parseGenealogyDate('APR 1850').comparable.start).toEqual({ year: 1850, month: 4, day: null });
    expect(parseGenealogyDate('1850').comparable.start).toEqual({ year: 1850, month: null, day: null });
    expect(parseGenealogyDate('1850-04').normalized).toBe('APR 1850');
  });

  it('parses approximate, before, and after dates', () => {
    expect(parseGenealogyDate('about 1820')).toMatchObject({
      precision: DATE_PRECISION.ABOUT,
      normalized: 'ABT 1820',
    });
    expect(parseGenealogyDate('BEFORE 1900')).toMatchObject({
      precision: DATE_PRECISION.BEFORE,
      normalized: 'BEF 1900',
    });
    expect(parseGenealogyDate('aft 1 Feb 1900')).toMatchObject({
      precision: DATE_PRECISION.AFTER,
      normalized: 'AFT 1 FEB 1900',
    });
  });

  it('parses between and from-to ranges', () => {
    const between = parseGenealogyDate('BET 1701 and 1704');
    expect(between).toMatchObject({
      precision: DATE_PRECISION.BETWEEN,
      normalized: 'BET 1701 AND 1704',
    });
    expect(between.comparable).toEqual({
      start: { year: 1701, month: null, day: null },
      end: { year: 1704, month: null, day: null },
    });

    const fromTo = parseGenealogyDate('FROM 1 Mar 1901 TO 1905');
    expect(fromTo).toMatchObject({
      precision: DATE_PRECISION.FROM_TO,
      normalized: 'FROM 1 MAR 1901 TO 1905',
    });
    expect(fromTo.comparable.start).toEqual({ year: 1901, month: 3, day: 1 });
    expect(fromTo.comparable.end).toEqual({ year: 1905, month: null, day: null });
  });

  it('parses period dates with only a start or an end', () => {
    expect(parseGenealogyDate('FROM 1901')).toMatchObject({
      precision: DATE_PRECISION.PERIOD,
      normalized: 'FROM 1901',
      comparable: { start: { year: 1901, month: null, day: null }, end: null },
    });
    expect(parseGenealogyDate('TO 1905')).toMatchObject({
      precision: DATE_PRECISION.PERIOD,
      normalized: 'TO 1905',
      comparable: { start: null, end: { year: 1905, month: null, day: null } },
    });
  });

  it('keeps lightweight calendar placeholders without converting calendars', () => {
    const julian = parseGenealogyDate('@#DJULIAN@ 4 OCT 1582');
    expect(julian.calendar).toBe(CALENDAR.JULIAN);
    expect(julian.normalized).toBe('@#DJULIAN@ 4 OCT 1582');
    expect(julian.comparable.start).toEqual({ year: 1582, month: 10, day: 4 });

    const hebrew = parseGenealogyDate('@#DHEBREW@ 5700');
    expect(hebrew.calendar).toBe(CALENDAR.HEBREW);
    expect(hebrew.normalized).toBe('@#DHEBREW@ 5700');
    expect(hebrew.comparable.start).toEqual({ year: 5700, month: null, day: null });
  });

  it('normalizes date strings and GEDCOM DATE lines', () => {
    expect(normalizeDateString('  circa   10 september  1840 ')).toBe('ABT 10 SEP 1840');
    expect(normalizeDateString('44 BC')).toBe('44 BC');
    expect(parseGenealogyDate('44 BC').comparable.start).toEqual({ year: -43, month: null, day: null });
    expect(normalizeGedcomDateLine('2 date bet 1701 and 1704')).toBe('2 DATE BET 1701 AND 1704');
    expect(normalizeGedcomDateLine('1 NAME Ada /Lovelace/')).toBe('1 NAME Ada /Lovelace/');
  });

  it('compares and sorts by comparable date parts', () => {
    expect(compareGenealogyDates('1899', '1 JAN 1900')).toBeLessThan(0);
    expect(compareGenealogyDates('1 JAN 1900', 'FEB 1900')).toBeLessThan(0);

    expect(sortGenealogyDates(['ABT 1900', '1900', 'BEF 1900', 'AFT 1899', 'not a date'])).toEqual([
      'AFT 1899',
      'BEF 1900',
      '1900',
      'ABT 1900',
      'not a date',
    ]);
  });

  it('extracts comparable date ranges for callers that only need sort fields', () => {
    expect(extractComparableDate('FROM 1901 TO 1905')).toEqual({
      precision: DATE_PRECISION.FROM_TO,
      calendar: CALENDAR.GREGORIAN,
      start: { year: 1901, month: null, day: null },
      end: { year: 1905, month: null, day: null },
    });
    expect(extractComparableDate('date unknown')).toBeNull();
  });

  it('computes age in years from exact and partial birth/death dates', () => {
    expect(ageInYears('10 JUN 1900', '9 JUN 1950')).toBe(49);
    expect(ageInYears('10 JUN 1900', '10 JUN 1950')).toBe(50);
    expect(ageInYears('1900', '1950')).toBe(50);
    expect(ageInYears('ABT 1900', 'BEF 1950')).toBe(50);
    expect(ageInYears('1950', '1900')).toBeNull();
    expect(ageInYears('unknown', '1900')).toBeNull();
  });
});

describe('Hijri dates', () => {
  const day = { hijri: { year: 1380, month: 9, day: 12 }, comparable: { year: 1961, month: 2, day: 27 } };

  it.each([
    '12 رمضان 1380',
    '١٢ رمضان ١٣٨٠',
    '۱۲ رمضان ۱۳۸۰ هـ',
    '12 رمضان، 1380هـ',
    'الاثنين 12 رمضان 1380 هـ',
    '12/9/1380 هـ',
    '١٢/٩/١٣٨٠ هـ',
    '1380/9/12 هـ',
    '12 Ramadan 1380 AH',
    '12 Ramadan 1380',
    'Ramadan 12, 1380 A.H.',
    '@#DHIJRI@ 12 RAMAD 1380',
  ])('reads %s as one day', (text) => {
    const parsed = parseGenealogyDate(text);
    expect(parsed).toMatchObject({
      original: text,
      calendar: CALENDAR.HIJRI,
      precision: DATE_PRECISION.EXACT,
      normalized: '@#DHIJRI@ 12 RAMAD 1380',
      approximate: true,
    });
    expect(parsed.start.hijri).toEqual(day.hijri);
    expect(parsed.comparable).toEqual({ start: day.comparable, end: day.comparable });
    expect(gregorianDateText(text)).toBe('1961-02-27');
  });

  it('gives a month or a year the Gregorian range it covers', () => {
    for (const text of ['1380 هـ', '١٣٨٠هـ', '1380 AH', '1380 H', 'سنة 1380 هجرية', '1380 للهجرة', '@#DHIJRI@ 1380']) {
      const parsed = parseGenealogyDate(text);
      expect(parsed.start.hijri).toEqual({ year: 1380, month: null, day: null });
      expect(parsed.comparable).toEqual({
        start: { year: 1960, month: 6, day: 25 },
        end: { year: 1961, month: 6, day: 13 },
      });
      expect(parsed.approximate).toBeUndefined();
      expect(gregorianDateText(text)).toBe('1960');
    }
    const month = parseGenealogyDate('رمضان ١٣٨٠');
    expect(month.start.hijri).toEqual({ year: 1380, month: 9, day: null });
    expect(month.normalized).toBe('@#DHIJRI@ RAMAD 1380');
    expect(month.comparable.start.month).toBe(2);
    expect(month.comparable.end.month).toBe(3);
  });

  it('takes statistics years from the middle of the Hijri year', () => {
    // 1400 AH ran 20 Nov 1979 – 8 Nov 1980.
    expect(gregorianDateText('1400 هـ')).toBe('1980');
  });

  it('never reinterprets an unmarked number', () => {
    for (const text of ['1380', '١٣٨٠', '۱۳۸۰']) {
      const parsed = parseGenealogyDate(text);
      expect(parsed.calendar).toBe(CALENDAR.GREGORIAN);
      expect(parsed.comparable.start).toEqual({ year: 1380, month: null, day: null });
      expect(isHijriDate(text)).toBe(false);
      expect(hijriReadingOf(text)).toBe('1380 AH');
    }
    expect(hijriReadingOf('12/9/1380')).toBe('12 Ramadan 1380 AH');
    expect(hijriReadingOf('1380 هـ')).toBeNull();
    expect(hijriReadingOf('1961')).toBeNull();
    expect(hijriReadingOf('ABT 1380')).toBeNull();
    expect(hijriReadingOf('')).toBeNull();
  });

  it('reads qualifiers and ranges in Arabic and GEDCOM', () => {
    expect(parseGenealogyDate('حوالي 1380 هـ')).toMatchObject({ precision: DATE_PRECISION.ABOUT, calendar: CALENDAR.HIJRI });
    expect(parseGenealogyDate('قبل ١٣٨٠ هـ').precision).toBe(DATE_PRECISION.BEFORE);
    expect(parseGenealogyDate('بعد 1950').normalized).toBe('AFT 1950');
    expect(parseGenealogyDate('1950 تقريباً').normalized).toBe('ABT 1950');
    for (const text of ['بين 1380 و1385 هـ', 'BET 1380 AND 1385 AH', '1380–1385 هـ', 'BET @#DHIJRI@ 1380 AND @#DHIJRI@ 1385', '@#DHIJRI@ BET 1380 AND 1385']) {
      const parsed = parseGenealogyDate(text);
      expect(parsed.start.hijri.year).toBe(1380);
      expect(parsed.end.hijri.year).toBe(1385);
      expect(parsed.comparable.end.year).toBe(1966);
    }
    // The first year is not covered by the marker when it cannot be Hijri.
    expect(parseGenealogyDate('BET 1950 AND 1385 AH').start.calendar).toBe(CALENDAR.GREGORIAN);
  });

  it('uses the Gregorian date when both are recorded', () => {
    for (const text of ['12 رمضان 1380 هـ الموافق 28 فبراير 1961 م', '12 رمضان 1380 هـ (28 شباط 1961)', 'INT 28 FEB 1961 (12 رمضان 1380 هـ)']) {
      const parsed = parseGenealogyDate(text);
      expect(parsed.start.hijri).toEqual(day.hijri);
      expect(parsed.comparable.start).toEqual({ year: 1961, month: 2, day: 28 });
      expect(parsed.approximate).toBeUndefined();
      expect(gregorianDateText(text)).toBe('1961-02-28');
    }
    expect(parseGenealogyDate('1380 هـ / 1961 م').comparable.start).toEqual({ year: 1961, month: null, day: null });
    expect(parseGenealogyDate('1380هـ/1961م').comparable.start).toEqual({ year: 1961, month: null, day: null });
  });

  it('does not take solar Hijri or impossible dates for lunar ones', () => {
    expect(parseGenealogyDate('1340 هـ.ش').comparable.start).toBeNull();
    expect(parseGenealogyDate('10 ق.هـ').comparable.start).toBeNull();
    expect(parseGenealogyDate('32 رمضان 1380 هـ').comparable.start).toBeNull();
    expect(parseGenealogyDate('رمضان 1961')).toMatchObject({
      calendar: CALENDAR.GREGORIAN,
      comparable: { start: { year: 1961, month: null, day: null } },
    });
  });

  it('sorts and computes ages on Gregorian days', () => {
    expect(sortGenealogyDates(['1962', '1380 هـ', '1 JAN 1961', '1379 هـ'])).toEqual(['1379 هـ', '1380 هـ', '1 JAN 1961', '1962']);
    // 70 Hijri years are just under 68 solar ones.
    expect(ageInYears('1 محرم 1380', '1 محرم 1450')).toBe(67);
  });
});

describe('Arabic wording in Gregorian dates', () => {
  it.each([
    ['١٢ آذار ١٩٦١', '12 MAR 1961'],
    ['5 كانون الثاني 1950', '5 JAN 1950'],
    ['كانون الأول ١٩٥٠', 'DEC 1950'],
    ['3 شباط 1950', '3 FEB 1950'],
    ['نيسان 1950', 'APR 1950'],
    ['أيار 1950', 'MAY 1950'],
    ['حزيران 1950', 'JUN 1950'],
    ['تموز 1950', 'JUL 1950'],
    ['1 آب 1950', '1 AUG 1950'],
    ['أيلول 1950', 'SEP 1950'],
    ['تشرين الأول 1950', 'OCT 1950'],
    ['تشرين الثاني 1950', 'NOV 1950'],
    ['10 يناير 1950 م', '10 JAN 1950'],
    ['٢٠ أبريل ٢٠٠٠ ميلادي', '20 APR 2000'],
    ['١٩٦١ م', '1961'],
    ['28/11/1957', '28 NOV 1957'],
    ['۲۸/۱۱/۱۹۵۷', '28 NOV 1957'],
    ['31 12 1961', '31 DEC 1961'],
    ['11/28/1957', '28 NOV 1957'],
  ])('%s', (text, normalized) => {
    expect(parseGenealogyDate(text).normalized).toBe(normalized);
    expect(parseGenealogyDate(text).calendar).toBe(CALENDAR.GREGORIAN);
  });

  it('leaves text it cannot improve exactly as it was', () => {
    for (const text of ['', '1961', '10 04 2000', 'ABT 1820', 'BET 1701 AND 1704', '5 septembre 1789', 'Shanghai 1920', '44 BC']) {
      expect(gregorianDateText(text)).toBe(text);
    }
    expect(gregorianDateText(null)).toBe('');
    expect(gregorianDateText('غير معروف')).toBe('غير معروف');
  });
});
