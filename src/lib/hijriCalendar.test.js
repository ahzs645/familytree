import { describe, expect, it } from 'vitest';
import {
  gregorianToHijri,
  hijriGregorianRange,
  hijriMonthLength,
  hijriMonthNumber,
  hijriToGregorian,
} from './hijriCalendar.js';

// Dates published in both calendars at the time (official statements, state
// calendars, widely documented events), not values computed by another library.
const PUBLISHED_PAIRS = [
  ['Death of King Abdulaziz', [1373, 3, 2], [1953, 11, 9]],
  ['Assassination of King Faisal', [1395, 3, 13], [1975, 3, 25]],
  ['Seizure of the Grand Mosque', [1400, 1, 1], [1979, 11, 20]],
  ['Accession of King Fahd', [1402, 8, 21], [1982, 6, 13]],
  ['Saudi Basic Law, royal decree A/90', [1412, 8, 27], [1992, 3, 1]],
  ['Umm al-Qura calendar reform', [1423, 1, 1], [2002, 3, 15]],
  ['Accession of King Abdullah', [1426, 6, 26], [2005, 8, 1]],
  ['Death of King Abdullah, royal court statement', [1436, 4, 3], [2015, 1, 23]],
  ['Eid al-Adha 1445', [1445, 12, 10], [2024, 6, 16]],
  ['First of Ramadan 1445', [1445, 9, 1], [2024, 3, 11]],
  ['Islamic new year 1447', [1447, 1, 1], [2025, 6, 26]],
  // Tabular part. Julian originals: 16 Jul 622, 10 Feb 1258.
  ['Epoch of the calendar', [1, 1, 1], [622, 7, 19]],
  ['Fall of Baghdad', [656, 2, 4], [1258, 2, 17]],
  ['Start of the 14th century AH', [1300, 1, 1], [1882, 11, 12]],
];

const parts = ([year, month, day]) => ({ year, month, day });

describe('hijriCalendar', () => {
  it.each(PUBLISHED_PAIRS)('%s', (_label, hijri, gregorian) => {
    expect(hijriToGregorian(parts(hijri))).toEqual(parts(gregorian));
    expect(gregorianToHijri(parts(gregorian))).toEqual(parts(hijri));
  });

  it('can be a day off what an official document printed', () => {
    // The proclamation of Saudi Arabia is dated 21 Jumada I 1351 = 23 September
    // 1932. This is why converted days are shown as approximate.
    expect(hijriToGregorian({ year: 1351, month: 5, day: 21 })).toEqual({ year: 1932, month: 9, day: 22 });
  });

  it('converts every tabled day there and back, with no gap between months', () => {
    for (let year = 1343; year <= 1500; year += 1) {
      for (let month = 1; month <= 12; month += 1) {
        const length = hijriMonthLength(year, month);
        expect(length).toBeGreaterThanOrEqual(28);
        expect(length).toBeLessThanOrEqual(31);
        for (const day of [1, length]) {
          const date = { year, month, day };
          expect(gregorianToHijri(hijriToGregorian(date))).toEqual(date);
        }
      }
    }
  });

  it('joins the tabled years to the tabular ones', () => {
    expect(hijriToGregorian({ year: 1501, month: 1, day: 1 })).toEqual({ year: 2077, month: 11, day: 17 });
    expect(gregorianToHijri({ year: 2077, month: 11, day: 16 })).toEqual({ year: 1500, month: 12, day: 30 });
    expect(gregorianToHijri({ year: 1924, month: 7, day: 31 })).toMatchObject({ year: 1342, month: 12 });
    expect(gregorianToHijri({ year: 1924, month: 8, day: 1 })).toEqual({ year: 1343, month: 1, day: 1 });
  });

  it('gives the Gregorian range of a Hijri year and month', () => {
    expect(hijriGregorianRange({ year: 1380 })).toEqual({
      start: { year: 1960, month: 6, day: 25 },
      end: { year: 1961, month: 6, day: 13 },
      middle: { year: 1960, month: 12, day: 18 },
    });
    const ramadan = hijriGregorianRange({ year: 1380, month: 9 });
    expect(ramadan.start.year).toBe(1961);
    expect(ramadan.start.month).toBe(2);
    expect(ramadan.end.month).toBe(3);
  });

  it('refuses dates that cannot exist', () => {
    expect(hijriToGregorian({ year: 1380, month: 13, day: 1 })).toBeNull();
    expect(hijriToGregorian({ year: 1380, month: 9, day: 32 })).toBeNull();
    expect(hijriToGregorian({ year: 0, month: 9, day: 1 })).toBeNull();
    expect(hijriGregorianRange({ year: 9999 })).toBeNull();
    expect(gregorianToHijri({ year: 600, month: 1, day: 1 })).toBeNull();
  });

  it('reads month names in Arabic, romanized, and GEDCOM form', () => {
    for (const name of ['رمضان', 'رَمَضان', 'رمضان المبارك', 'Ramadan', 'RAMAD', 'Ramaḍān']) {
      expect(hijriMonthNumber(name)).toBe(9);
    }
    expect(hijriMonthNumber('ربيع الأول')).toBe(3);
    expect(hijriMonthNumber('ربيع الآخر')).toBe(4);
    expect(hijriMonthNumber('جمادى الأولى')).toBe(5);
    expect(hijriMonthNumber('جمادى الآخرة')).toBe(6);
    expect(hijriMonthNumber('ذو القعدة')).toBe(11);
    expect(hijriMonthNumber('ذي الحجة')).toBe(12);
    expect(hijriMonthNumber("Sha'ban")).toBe(8);
    expect(hijriMonthNumber('Dhu al-Hijjah')).toBe(12);
    expect(hijriMonthNumber('March')).toBeNull();
  });
});
