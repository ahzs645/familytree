/**
 * Hijri (lunar Islamic) calendar arithmetic. No `Intl`: the mobile app runs on
 * Hermes, whose Intl has no Islamic calendar, and browsers disagree with each
 * other (and with the calendars that were actually printed) by a day.
 *
 * One rule, used everywhere in the app:
 *
 *   - 1343–1500 AH (1 Aug 1924 – 16 Nov 2077): the Umm al-Qura calendar as
 *     published in Saudi Arabia. The month lengths include the 28- and 31-day
 *     months that really were printed when a sighting corrected the calendar.
 *   - Every other year: the tabular ("civil") calendar — 30-year cycle, leap
 *     years 2 5 7 10 13 16 18 21 24 26 29, epoch 16 July 622 Julian.
 *
 * Neither proves what a village registrar wrote in 1310 or in Baghdad in 1960:
 * months began on local moon sightings, so a converted *day* can be off by one,
 * sometimes two. Callers therefore mark converted days as approximate.
 *
 * Month lengths are repacked from the `hijridate` project's table
 * (https://github.com/dralshehri/hijridate, MIT, © Mohammed Alshehri), which was
 * checked against archived Umm al-Qura newspapers and KACST's calendars.
 */
import { foldArabic } from './dateWords.js';

const TABLE_FIRST_YEAR = 1343;
const TABLE_LAST_YEAR = 1500;
const TABLE_FIRST_JDN = 2423999; // 1 Muharram 1343 = 1 August 1924 (Gregorian)
const TABULAR_EPOCH_JDN = 1948440; // 1 Muharram 1 = 16 July 622 (Julian)
const MAX_YEAR = 1700;

// Three months per character; each month is a base-4 digit holding length − 28.
const PACK_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const PACKED_MONTH_LENGTHS = ''
  + 'mmoqWZmZmdimWmlpWmmlmZpcmZqOZlmmmZWmmZmZmmaWZmmZmZmmWZpZmZmapllpqZZZmZmamZmZmZmZ'
  + 'mZmamZipmZmamZmZmZmZmZmamZppmZmZmWZqZmWaZmZmmZpamZlpZamZlmaamZmZZmZmmZmZmmWZmmlm'
  + 'ZpmZmZmZmlmppZmaWZmaaZmZmZmamZplmZmaWZmamVmamZlpmmWZmplmZpmZmZpmZmZpplmaZmWZqZlm'
  + 'amZZaamWWmmZmZmmZmZmmZlmmmZZmpmWZppllpqZZaaaWWamZlmmmZlmmaZlmamZZmmmZZqmWVqmllam'
  + 'mZZmmmWZmmaZZmmmWZppllqaZZaaaWZmaZmWamZlmmmZZmmlmZmmZmZmmlmWmpZZmpmWZqZlmaaZZmaZ'
  + 'mZmaZpZmamWWamllmpmZZppmWZppmWZpplmZqZZmalmZamZmWmaZlmamZZaamWWmpllppmZaZpmZmZmm'
  + 'ZZppmWZqZllqmZZmmmWZmmZmWmmllpmpZZppmZZpmmWZpplmZqZZZqaWWaallmmmZZmmaWZmaaZZmmmW'
  + 'WmpllpppZaZqWZmaZmWaaZlmamZZmmmWZmmaWZmmlmWmpZZmpmWZqZlmaaWZmaZmZmZppZZq';

let tableStarts = null;

/** JDN of the first day of each tabled month, plus the day after the last one. */
function monthStarts() {
  if (tableStarts) return tableStarts;
  const starts = [TABLE_FIRST_JDN];
  for (const char of PACKED_MONTH_LENGTHS) {
    const packed = PACK_ALPHABET.indexOf(char);
    for (const digit of [packed >> 4, (packed >> 2) & 3, packed & 3]) {
      starts.push(starts[starts.length - 1] + 28 + digit);
    }
  }
  tableStarts = starts;
  return starts;
}

function tabularMonthStart(year, month) {
  return TABULAR_EPOCH_JDN + (year - 1) * 354 + Math.floor((3 + 11 * year) / 30) + Math.ceil(29.5 * (month - 1));
}

function hijriMonthStart(year, month) {
  if (year >= TABLE_FIRST_YEAR && year <= TABLE_LAST_YEAR) {
    return monthStarts()[(year - TABLE_FIRST_YEAR) * 12 + (month - 1)];
  }
  return tabularMonthStart(year, month);
}

/** Days in a Hijri month, or 0 for a month that does not exist. */
export function hijriMonthLength(year, month) {
  if (!isHijriMonth(year, month)) return 0;
  const next = month === 12 ? hijriMonthStart(year + 1, 1) : hijriMonthStart(year, month + 1);
  return next - hijriMonthStart(year, month);
}

function isHijriMonth(year, month) {
  return Number.isInteger(year) && year >= 1 && year <= MAX_YEAR
    && Number.isInteger(month) && month >= 1 && month <= 12;
}

export function gregorianToJdn({ year, month, day }) {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return day + Math.floor((153 * m + 2) / 5) + 365 * y
    + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
}

export function jdnToGregorian(jdn) {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return {
    year: 100 * b + d - 4800 + Math.floor(m / 10),
    month: m + 3 - 12 * Math.floor(m / 10),
    day: e - Math.floor((153 * m + 2) / 5) + 1,
  };
}

/**
 * Gregorian day for a full Hijri date, or null when the date cannot exist.
 * A 30th in a month this calendar gives 29 days is accepted (local sightings
 * did produce it) and lands on the first of the next month.
 */
export function hijriToGregorian({ year, month, day }) {
  if (!isHijriMonth(year, month) || !Number.isInteger(day)) return null;
  if (day < 1 || day > Math.max(30, hijriMonthLength(year, month))) return null;
  return jdnToGregorian(hijriMonthStart(year, month) + day - 1);
}

/** Hijri day for a Gregorian date, or null before 1 Muharram 1. */
export function gregorianToHijri({ year, month, day }) {
  const jdn = gregorianToJdn({ year, month, day });
  if (!Number.isFinite(jdn) || jdn < TABULAR_EPOCH_JDN) return null;
  let hijriYear = Math.max(1, Math.floor((jdn - TABULAR_EPOCH_JDN) / 354.367) + 1);
  while (hijriMonthStart(hijriYear + 1, 1) <= jdn) hijriYear += 1;
  while (hijriYear > 1 && hijriMonthStart(hijriYear, 1) > jdn) hijriYear -= 1;
  if (hijriYear > MAX_YEAR) return null;
  let hijriMonth = 12;
  while (hijriMonth > 1 && hijriMonthStart(hijriYear, hijriMonth) > jdn) hijriMonth -= 1;
  return { year: hijriYear, month: hijriMonth, day: jdn - hijriMonthStart(hijriYear, hijriMonth) + 1 };
}

/**
 * The Gregorian days a Hijri date covers — one day, a month, or a year (which
 * always spans two Gregorian years) — and the day in the middle, which is what
 * year-based statistics use. Null when the date cannot exist.
 */
export function hijriGregorianRange({ year, month = null, day = null }) {
  if (day != null) {
    const exact = hijriToGregorian({ year, month, day });
    return exact ? { start: exact, end: exact, middle: exact } : null;
  }
  if (!isHijriMonth(year, month ?? 1)) return null;
  const first = hijriMonthStart(year, month ?? 1);
  const last = month == null ? hijriMonthStart(year + 1, 1) - 1 : first + hijriMonthLength(year, month) - 1;
  return {
    start: jdnToGregorian(first),
    end: jdnToGregorian(last),
    middle: jdnToGregorian(Math.floor((first + last) / 2)),
  };
}

/** English month names, also the form written when a date is picked. */
export const HIJRI_MONTH_NAMES = Object.freeze([
  null, 'Muharram', 'Safar', 'Rabi I', 'Rabi II', 'Jumada I', 'Jumada II',
  'Rajab', 'Shaban', 'Ramadan', 'Shawwal', 'Dhu al-Qadah', 'Dhu al-Hijjah',
]);

/** Month codes of the de-facto `@#DHIJRI@` GEDCOM escape (PhpGedView, webtrees). */
export const HIJRI_GEDCOM_MONTHS = Object.freeze([
  null, 'MUHAR', 'SAFAR', 'RABIA', 'RABIT', 'JUMAA', 'JUMAT',
  'RAJAB', 'SHAAB', 'RAMAD', 'SHAWW', 'DHUAQ', 'DHUAH',
]);

// Keys are written the way foldMonthName() leaves them.
const MONTH_ALIASES = new Map(Object.entries({
  1: 'محرم|المحرم|محرم الحرام|muhar|muharram|moharram|al muharram|muharrem',
  2: 'صفر|صفر الخير|صفر المظفر|safar|safer',
  3: 'ربيع الاول|ربيع اول|ربيع1|rabia|rabi i|rabi al awwal|rabi al awal|rabi ul awwal|rabi ul awal|rabi 1|rabii i|rabi1',
  4: 'ربيع الثاني|ربيع الاخر|ربيع ثاني|ربيع اخر|ربيع2|rabit|rabi ii|rabi al thani|rabi ath thani|rabi al akhir|rabi ul thani|rabi ul akhir|rabi 2|rabii ii|rabi2',
  5: 'جمادي الاولي|جمادي الاول|جماد الاول|جماد اول|جمادي اول|جمادي اولي|جمادي1|jumaa|jumada i|jumada al ula|jumada al awwal|jumada ul ula|jumada ul awwal|jumada 1',
  6: 'جمادي الاخره|جمادي الثانيه|جمادي الاخر|جمادي الثاني|جماد الاخر|جماد الثاني|جماد ثاني|جمادي2|jumat|jumada ii|jumada al akhirah|jumada al akhira|jumada al thani|jumada al thaniyah|jumada ath thaniyah|jumada ul akhir|jumada ul thani|jumada 2',
  7: 'رجب|رجب المرجب|رجب الفرد|rajab|rejeb',
  8: 'شعبان|شعبان المعظم|shaab|shaban|sha ban|shaaban',
  9: 'رمضان|رمضان المبارك|ramad|ramadan|ramadhan|ramazan|ramzan',
  10: 'شوال|شوال المكرم|shaww|shawwal|shawal',
  11: 'ذو القعده|ذي القعده|ذوالقعده|ذيالقعده|القعده|ذو القعده الحرام|dhuaq|dhu al qadah|dhu al qada|dhul qadah|dhul qada|dhu l qadah|dhu l qada|zul qadah|zulqadah|dhulqadah|dhu al qi dah|zilkade',
  12: 'ذو الحجه|ذي الحجه|ذوالحجه|ذيالحجه|الحجه|ذو الحجه الحرام|dhuah|dhu al hijjah|dhu al hijja|dhul hijjah|dhul hijja|dhu l hijjah|dhu l hijja|zul hijjah|zulhijjah|dhulhijjah|zilhicce',
}).flatMap(([month, names]) => names.split('|').map((name) => [name, Number(month)])));

/**
 * Fold a month name for lookup: hamza forms, ta marbuta, alef maqsura,
 * diacritics, tatweel, apostrophes, hyphens and case all disappear.
 */
export function foldMonthName(name) {
  return foldArabic(String(name ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, ''))
    .replace(/['’‘ʿʾ`.]/g, '')
    .replace(/[-_\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

/** 1–12 for a Hijri month written in Arabic, a common romanization, or GEDCOM code. */
export function hijriMonthNumber(name) {
  return MONTH_ALIASES.get(foldMonthName(name)) || null;
}
