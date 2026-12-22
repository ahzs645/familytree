/**
 * Genealogical dates: GEDCOM strings, free text in Latin or Arabic script, and
 * three ways of writing the year. A date is stored as the text that was typed
 * or picked; its calendar is part of that text ("1380 هـ", "12 Ramadan 1380 AH",
 * "@#DHIJRI@ 12 RAMAD 1380"). Everything derived — sorting, ages, statistics,
 * GEDCOM — goes through here so it is computed on Gregorian days.
 *
 * A bare "1380" is a Gregorian year. It is never reinterpreted, only offered
 * as a Hijri one (hijriReadingOf) for the reader to accept.
 */
import {
  arabicGregorianMonthNumber,
  arabicQualifiersToGedcom,
  consumeCalendarMarker,
  normalizeDateDigits,
  stripLeadingDateWords,
} from './dateWords.js';
import {
  HIJRI_GEDCOM_MONTHS,
  HIJRI_MONTH_NAMES,
  hijriGregorianRange,
  hijriMonthNumber,
} from './hijriCalendar.js';

export const DATE_PRECISION = Object.freeze({
  EXACT: 'exact',
  ABOUT: 'about',
  BEFORE: 'before',
  AFTER: 'after',
  BETWEEN: 'between',
  FROM_TO: 'from-to',
  PERIOD: 'period',
  UNKNOWN: 'unknown',
});

export const CALENDAR = Object.freeze({
  GREGORIAN: 'gregorian',
  JULIAN: 'julian',
  HIJRI: 'hijri',
  HEBREW: 'hebrew',
  FRENCH_REPUBLICAN: 'french-republican',
  ROMAN: 'roman',
  UNKNOWN: 'unknown',
});

const MONTHS = Object.freeze({
  JAN: 1,
  JANUARY: 1,
  FEB: 2,
  FEBRUARY: 2,
  MAR: 3,
  MARCH: 3,
  APR: 4,
  APRIL: 4,
  MAY: 5,
  JUN: 6,
  JUNE: 6,
  JUL: 7,
  JULY: 7,
  AUG: 8,
  AUGUST: 8,
  SEP: 9,
  SEPT: 9,
  SEPTEMBER: 9,
  OCT: 10,
  OCTOBER: 10,
  NOV: 11,
  NOVEMBER: 11,
  DEC: 12,
  DECEMBER: 12,
});

const MONTH_NAMES = Object.freeze([
  null,
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
]);

const PREFIXES = Object.freeze({
  ABT: DATE_PRECISION.ABOUT,
  ABOUT: DATE_PRECISION.ABOUT,
  CIRCA: DATE_PRECISION.ABOUT,
  CA: DATE_PRECISION.ABOUT,
  C: DATE_PRECISION.ABOUT,
  EST: DATE_PRECISION.ABOUT,
  CAL: DATE_PRECISION.ABOUT,
  BEF: DATE_PRECISION.BEFORE,
  BEFORE: DATE_PRECISION.BEFORE,
  AFT: DATE_PRECISION.AFTER,
  AFTER: DATE_PRECISION.AFTER,
});

const CALENDAR_TAGS = Object.freeze({
  DGREGORIAN: CALENDAR.GREGORIAN,
  DJULIAN: CALENDAR.JULIAN,
  DHIJRI: CALENDAR.HIJRI,
  DHEBREW: CALENDAR.HEBREW,
  'DFRENCH R': CALENDAR.FRENCH_REPUBLICAN,
  DROMAN: CALENDAR.ROMAN,
  DUNKNOWN: CALENDAR.UNKNOWN,
});

const PRECISION_SORT_WEIGHT = Object.freeze({
  [DATE_PRECISION.BEFORE]: 0,
  [DATE_PRECISION.EXACT]: 1,
  [DATE_PRECISION.ABOUT]: 2,
  [DATE_PRECISION.BETWEEN]: 3,
  [DATE_PRECISION.FROM_TO]: 4,
  [DATE_PRECISION.PERIOD]: 5,
  [DATE_PRECISION.AFTER]: 6,
  [DATE_PRECISION.UNKNOWN]: 7,
});

export function parseGenealogyDate(raw) {
  const original = raw == null ? '' : String(raw);
  const empty = buildResult({
    original,
    normalized: '',
    precision: DATE_PRECISION.UNKNOWN,
    calendar: CALENDAR.GREGORIAN,
  });
  let text = arabicQualifiersToGedcom(compactSpaces(normalizeDateDigits(original)));
  if (!text) return empty;

  const phrased = parsePhrasedDate(original, text);
  if (phrased) return phrased;
  const dual = parseDualDate(original, text);
  if (dual) return dual;
  const spread = text.match(/^(\d{3,4})\s*[-–—]\s*(\d{3,4}\D+)$/);
  if (spread && consumeCalendarMarker(spread[2]).marker) text = `BET ${spread[1]} AND ${spread[2]}`;

  const calendarParse = consumeCalendar(text);
  const calendar = calendarParse.calendar;
  text = calendarParse.rest;

  const between = text.match(/^BET(?:WEEN)?\s+(.+?)\s+(?:AND|TO)\s+(.+)$/i);
  if (between) {
    return buildRangeResult({
      original,
      precision: DATE_PRECISION.BETWEEN,
      calendar,
      startRaw: between[1],
      endRaw: between[2],
      prefix: 'BET',
      separator: 'AND',
    });
  }

  const fromTo = text.match(/^FROM\s+(.+?)\s+TO\s+(.+)$/i);
  if (fromTo) {
    return buildRangeResult({
      original,
      precision: DATE_PRECISION.FROM_TO,
      calendar,
      startRaw: fromTo[1],
      endRaw: fromTo[2],
      prefix: 'FROM',
      separator: 'TO',
    });
  }

  const fromOnly = text.match(/^FROM\s+(.+)$/i);
  if (fromOnly) {
    const start = parseAtomicDate(fromOnly[1], calendar);
    return buildResult({
      original,
      normalized: joinDateParts(['FROM', start.normalized]),
      precision: DATE_PRECISION.PERIOD,
      calendar,
      start,
      end: null,
    });
  }

  const toOnly = text.match(/^TO\s+(.+)$/i);
  if (toOnly) {
    const end = parseAtomicDate(toOnly[1], calendar);
    return buildResult({
      original,
      normalized: joinDateParts(['TO', end.normalized]),
      precision: DATE_PRECISION.PERIOD,
      calendar,
      start: null,
      end,
    });
  }

  const prefixed = text.match(/^([A-Za-z.]+)\s+(.+)$/);
  if (prefixed) {
    const prefix = normalizePrefix(prefixed[1]);
    const precision = PREFIXES[prefix];
    if (precision) {
      const date = parseAtomicDate(prefixed[2], calendar);
      return buildResult({
        original,
        normalized: joinDateParts([canonicalPrefix(precision), date.normalized]),
        precision,
        calendar,
        start: date,
        end: date,
      });
    }
  }

  const exact = parseAtomicDate(text, calendar);
  return buildResult({
    original,
    normalized: exact.normalized,
    precision: exact.comparable ? DATE_PRECISION.EXACT : DATE_PRECISION.UNKNOWN,
    calendar,
    start: exact,
    end: exact,
  });
}

export function normalizeDateString(raw) {
  return parseGenealogyDate(raw).normalized;
}

export function normalizeGedcomDateLine(line) {
  const raw = line == null ? '' : String(line);
  const match = raw.match(/^(\s*\d+\s+DATE)(?:\s+(.+))?$/i);
  if (!match) return raw.trimEnd();
  const normalizedDate = normalizeDateString(match[2] || '');
  return normalizedDate ? `${match[1].toUpperCase()} ${normalizedDate}` : match[1].toUpperCase();
}

export function compareGenealogyDates(a, b) {
  const left = typeof a === 'object' && a ? a : parseGenealogyDate(a);
  const right = typeof b === 'object' && b ? b : parseGenealogyDate(b);
  const leftKey = sortKey(left);
  const rightKey = sortKey(right);
  for (let index = 0; index < leftKey.length; index += 1) {
    if (leftKey[index] < rightKey[index]) return -1;
    if (leftKey[index] > rightKey[index]) return 1;
  }
  return 0;
}

export function sortGenealogyDates(values) {
  return [...values].sort(compareGenealogyDates);
}

export function ageInYears(birthDate, deathDate) {
  const birth = parseGenealogyDate(birthDate);
  const death = parseGenealogyDate(deathDate);
  const birthParts = representativeParts(birth, 'start');
  const deathParts = representativeParts(death, 'start');
  if (birthParts?.year == null || deathParts?.year == null) return null;

  let age = deathParts.year - birthParts.year;
  if (age < 0) return null;
  if (birthParts.month && birthParts.day && deathParts.month && deathParts.day) {
    const birthdayPassed = deathParts.month > birthParts.month
      || (deathParts.month === birthParts.month && deathParts.day >= birthParts.day);
    if (!birthdayPassed) age -= 1;
  }
  return age >= 0 ? age : null;
}

export function extractComparableDate(raw) {
  const parsed = typeof raw === 'object' && raw ? raw : parseGenealogyDate(raw);
  const start = parsed.start?.comparable || null;
  const end = parsed.end?.comparable || null;
  if (!start && !end) return null;
  return { start, end, precision: parsed.precision, calendar: parsed.calendar };
}

const MAYBE_CONVERTIBLE_RE = /[^\x00-\x7f]|@#DHIJRI|\bA\.?\s?H\b|\d\s*H\.?(?:\s|\)|$)|hijri|\b(?:muh|saf|rab|jum|raj|ram|sha|dhu|zul)[a-z]/i;

/**
 * The same date as plain Gregorian text ("1961-02-28", "ABT 1960", "BET 1960
 * AND 1965") for code that looks for a year or a day inside a string. Text
 * that holds no Hijri date and no Arabic wording comes back exactly as it was.
 *
 * A Hijri year or month becomes the Gregorian year or month its middle falls
 * in, so statistics are not biased half a year early.
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function gregorianDateText(raw) {
  const text = raw == null ? '' : String(raw);
  if (!MAYBE_CONVERTIBLE_RE.test(text)) return text;
  const parsed = parseGenealogyDate(text);
  const start = isoText(parsed.start);
  const end = isoText(parsed.end);
  if (!start && !end) return normalizeDateDigits(text);
  // Plain Latin text without a Hijri date in it was already usable.
  if (!parsed.start?.hijri && !parsed.end?.hijri && !/[^\x00-\x7f]/.test(text)) return text;
  switch (parsed.precision) {
    case DATE_PRECISION.ABOUT: return `ABT ${start}`;
    case DATE_PRECISION.BEFORE: return `BEF ${start}`;
    case DATE_PRECISION.AFTER: return `AFT ${start}`;
    case DATE_PRECISION.BETWEEN: return [start, end].filter(Boolean).length === 2 ? `BET ${start} AND ${end}` : start || end;
    case DATE_PRECISION.FROM_TO: return [start, end].filter(Boolean).length === 2 ? `FROM ${start} TO ${end}` : start || end;
    case DATE_PRECISION.PERIOD: return start ? `FROM ${start}` : `TO ${end}`;
    default: return start || end;
  }
}

function isoText(atom) {
  if (!atom?.comparable) return '';
  const parts = atom.recordedGregorian || atom.middle || atom.comparable;
  const { month, day } = atom.hijri && !atom.recordedGregorian
    ? { month: atom.hijri.month ? parts.month : null, day: atom.hijri.day ? parts.day : null }
    : parts;
  if (parts.year <= 0) return `${1 - parts.year} BC`;
  return [String(parts.year).padStart(4, '0'), month, month && day]
    .filter(Boolean)
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
}

/** Whether the text records a date in the Hijri calendar. */
export function isHijriDate(raw) {
  const text = raw == null ? '' : String(raw);
  if (!MAYBE_CONVERTIBLE_RE.test(text)) return false;
  const parsed = parseGenealogyDate(text);
  return Boolean(parsed.start?.hijri || parsed.end?.hijri);
}

/**
 * The Hijri reading of an unmarked numeric date, for the date picker to offer:
 * "1380" → "1380 AH". Null when the text already says what it is, or when the
 * year is outside 1200–1500 AH (1785–2077), where nobody would mean Hijri.
 * Only ever a suggestion: the stored text keeps meaning what it says.
 */
export function hijriReadingOf(raw) {
  const text = normalizeDateDigits(raw).trim();
  const year = text.match(/^(\d{4})$/)?.[1]
    || text.match(/^\d{1,2}[-/.\s]\d{1,2}[-/.\s](\d{4})$/)?.[1]
    || text.match(/^(\d{4})[-/.\s]\d{1,2}(?:[-/.\s]\d{1,2})?$/)?.[1];
  if (!year || Number(year) < 1200 || Number(year) > 1500) return null;
  const parsed = parseGenealogyDate(`${text} AH`);
  return parsed.start?.hijri ? formatHijriInput(parsed.start.hijri) : null;
}

/** The text stored when a Hijri date is picked: readable, and unambiguous. */
export function formatHijriInput({ year, month = null, day = null }) {
  return [month && day, month && HIJRI_MONTH_NAMES[month], year, 'AH'].filter(Boolean).join(' ');
}

function buildRangeResult({ original, precision, calendar, startRaw, endRaw, prefix, separator }) {
  let start = parseAtomicDate(startRaw, calendar);
  const end = parseAtomicDate(endRaw, calendar);
  // "1380–1385 هـ": one marker, written once, for both years.
  if (end.hijri && !start.hijri && !start.marked && start.comparable && start.comparable.year <= end.hijri.year) {
    start = parseAtomicDate(startRaw, CALENDAR.HIJRI);
  }
  const mixed = start.calendar !== end.calendar;
  const text = (atom) => (mixed ? calendarPrefix(atom.calendar, atom.normalized) : atom.normalized);
  return buildResult({
    original,
    normalized: joinDateParts([prefix, text(start), separator, text(end)]),
    precision,
    calendar,
    start,
    end,
  });
}

function buildResult({ original, normalized, precision, calendar, start = null, end = null }) {
  const atoms = [start, end].filter(Boolean);
  const calendars = new Set(atoms.map((atom) => atom.calendar));
  const resolved = calendars.size === 1 ? atoms[0].calendar : calendar;
  return {
    original,
    normalized: calendars.size > 1 ? normalized : calendarPrefix(resolved, normalized),
    precision,
    calendar: resolved,
    start,
    end,
    comparable: {
      start: start?.comparable || null,
      end: end?.comparableEnd || end?.comparable || null,
    },
    ...(atoms.some((atom) => atom.approximate) ? { approximate: true } : {}),
  };
}

function parseAtomicDate(raw, defaultCalendar = CALENDAR.GREGORIAN) {
  const original = compactSpaces(raw);
  const tagged = consumeCalendar(original);
  const inherited = tagged.rest === original ? defaultCalendar : tagged.calendar;
  const { marker, rest } = consumeCalendarMarker(tagged.rest);
  if (marker === 'unsupported') return unreadableAtom(original, CALENDAR.UNKNOWN);

  const hijri = marker === 'gregorian' || marker === 'bc'
    ? null
    : parseHijriParts(stripLeadingDateWords(rest), marker === 'hijri' || inherited === CALENDAR.HIJRI);
  if (hijri) return hijriAtom(original, hijri);
  if (marker === 'hijri' || (inherited === CALENDAR.HIJRI && !marker)) return unreadableAtom(original, CALENDAR.HIJRI);

  const calendar = inherited === CALENDAR.HIJRI ? CALENDAR.GREGORIAN : inherited;
  const era = consumeEra(stripLeadingDateWords(rest));
  if (marker === 'bc') era.era = 'BC';
  // Unreadable text keeps its own spelling; only a date that parsed is folded.
  const comparable = comparableParts(era.rest, era.era, calendar);
  const text = comparable ? era.rest : consumeEra(original).rest;
  return {
    original,
    normalized: normalizeAtomicText(text, era.era),
    calendar,
    era: era.era,
    comparable,
    ...(marker ? { marked: true } : {}),
  };
}

function unreadableAtom(original, calendar) {
  return { original, normalized: original, calendar, era: 'AD', comparable: null };
}

function hijriAtom(original, hijri) {
  const range = hijriGregorianRange(hijri);
  return {
    original,
    normalized: [hijri.day, hijri.month && HIJRI_GEDCOM_MONTHS[hijri.month], hijri.year].filter(Boolean).join(' '),
    calendar: CALENDAR.HIJRI,
    era: 'AD',
    hijri,
    comparable: range.start,
    comparableEnd: range.end,
    middle: range.middle,
    // A month or a year is shown as a range, which is right as it stands; only
    // a single converted day claims more than the calendar can promise.
    ...(hijri.day ? { approximate: true } : {}),
  };
}

/**
 * Read a Hijri day, month or year. Without a marker the text must name a Hijri
 * month: numbers alone never count as Hijri.
 */
function parseHijriParts(text, marked) {
  const value = compactSpaces(text.replace(/[،,]/g, ' '));
  let match = value.match(/^(?:(\d{1,2})\s+)?(?:من\s+)?([^\d]+?)\s+(?:سنه\s+|عام\s+)?(\d{1,4})$/u);
  if (match) {
    return validHijri(Number(match[3]), hijriMonthNumber(match[2]), match[1] ? Number(match[1]) : null, true);
  }
  match = value.match(/^([^\d]+?)\s+(\d{1,2})\s+(\d{3,4})$/u);
  if (match) return validHijri(Number(match[3]), hijriMonthNumber(match[1]), Number(match[2]), true);
  if (!marked) return null;

  match = value.match(/^(\d{1,2})[-/.\s](\d{1,2})[-/.\s](\d{3,4})$/);
  if (match) return validHijri(Number(match[3]), Number(match[2]), Number(match[1]), true);
  match = value.match(/^(\d{3,4})[-/.\s](\d{1,2})(?:[-/.\s](\d{1,2}))?$/);
  if (match) return validHijri(Number(match[1]), Number(match[2]), match[3] ? Number(match[3]) : null, true);
  match = value.match(/^(\d{1,2})[-/.](\d{3,4})$/);
  if (match) return validHijri(Number(match[2]), Number(match[1]), null, true);
  match = value.match(/^(\d{1,4})$/);
  if (match) return validHijri(Number(match[1]), null, null, false);
  return null;
}

function validHijri(year, month, day, needsMonth) {
  if (needsMonth && !month) return null;
  // "رمضان 1961" is a Hijri month in a Gregorian year, not the year 1961 AH.
  if (year > 1600) return null;
  const parts = { year, month: month || null, day: day || null };
  return hijriGregorianRange(parts) ? parts : null;
}

/** "INT 27 FEB 1961 (12 رمضان 1380 هـ)", "1820 (census)", "(unknown)". */
function parsePhrasedDate(original, text) {
  const match = text.match(/^(?:INT(?:ERPRETED)?\s+)?(.*?)\s*\(([^()]*)\)$/i) || text.match(/^INT(?:ERPRETED)?\s+(.+)$/i);
  if (!match) return null;
  const phrase = compactSpaces(match[2] || '');
  const body = match[1];
  const inner = phrase ? parseGenealogyDate(phrase) : null;
  if (!body) return inner?.comparable.start ? { ...inner, original } : null;
  const outer = parseGenealogyDate(body);
  const pair = pairCalendars(original, inner, outer);
  if (pair) return pair;
  if (!outer.comparable.start && !outer.comparable.end) return null;
  return { ...outer, original, ...(phrase ? { phrase } : {}) };
}

/** "12 رمضان 1380 هـ الموافق 27 فبراير 1961 م", "1380 هـ / 1960 م". */
function parseDualDate(original, text) {
  const split = text.match(/^(.+?)\s*(?:الموافق(?:\s+ل)?|الموافقه|الموافقة|موافق|=|(?<!\d)\/|\/(?!\s*\d{1,2}(?!\d)))\s*(.+)$/u);
  if (!split) return null;
  return pairCalendars(original, parseGenealogyDate(split[1]), parseGenealogyDate(split[2]));
}

/** One date recorded in both calendars: the recorded Gregorian side wins. */
function pairCalendars(original, a, b) {
  if (!a || !b) return null;
  const hijri = [a, b].find((date) => date.calendar === CALENDAR.HIJRI && date.start?.hijri);
  const gregorian = [a, b].find((date) => date.calendar === CALENDAR.GREGORIAN && date.start?.comparable);
  if (!hijri || !gregorian || hijri.start !== hijri.end || gregorian.start !== gregorian.end) return null;
  const given = gregorian.start.comparable;
  // Two readings of one date agree to within a year; otherwise the text was
  // not a pair ("12/9" and "1380 هـ").
  if (Math.abs(given.year - hijri.start.middle.year) > 1) return null;
  if (hijri.start.hijri.day && !given.day) return { ...hijri, original };
  const { approximate: _converted, ...atom } = hijri.start;
  const start = { ...atom, comparable: given, comparableEnd: given, middle: given, recordedGregorian: given };
  return buildResult({
    original,
    normalized: hijri.precision === DATE_PRECISION.ABOUT ? `ABT ${atom.normalized}` : atom.normalized,
    precision: hijri.precision,
    calendar: CALENDAR.HIJRI,
    start,
    end: start,
  });
}

function comparableParts(text, era, calendar) {
  if (calendar === CALENDAR.HEBREW || calendar === CALENDAR.FRENCH_REPUBLICAN || calendar === CALENDAR.ROMAN) {
    return parseYearOnly(text, era);
  }

  let match = text.match(/^(?:(\d{1,2})\s+)?(?:من\s+)?([\u0600-\u06ff][^\d]*?)[\s،,]+(?:سنه\s+|عام\s+)?(\d{1,6})$/u);
  if (match) {
    const month = monthNumber(match[2]);
    if (month) return validParts(toYear(match[3], era), month, match[1] ? Number(match[1]) : null);
    // A Hijri month in a year that can only be Gregorian: keep the year.
    return hijriMonthNumber(match[2]) ? validParts(toYear(match[3], era), null, null) : null;
  }

  match = text.match(/^(\d{1,2})\s+([A-Za-z.]+)\s+(-?\d{1,6})$/);
  if (match) return validParts(toYear(match[3], era), monthNumber(match[2]), Number(match[1]));

  match = text.match(/^([A-Za-z.]+)\s+(\d{1,2}),?\s+(-?\d{1,6})$/);
  if (match) return validParts(toYear(match[3], era), monthNumber(match[1]), Number(match[2]));

  match = text.match(/^(-?\d{1,6})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/);
  if (match) return validParts(toYear(match[1], era), Number(match[2]), match[3] ? Number(match[3]) : null);

  // Day first, the order the app has always displayed these in. Swapped only
  // when the second number cannot be a month.
  match = text.match(/^(\d{1,2})[-/.\s](\d{1,2})[-/.\s](\d{4,6})$/);
  if (match) {
    const [day, month] = Number(match[2]) > 12 && Number(match[1]) <= 12 ? [match[2], match[1]] : [match[1], match[2]];
    return validParts(toYear(match[3], era), Number(month), Number(day));
  }

  match = text.match(/^(\d{1,2})[-/.\s](\d{4,6})$/);
  if (match) return validParts(toYear(match[2], era), Number(match[1]), null);

  match = text.match(/^([A-Za-z.]+)\s+(-?\d{1,6})$/);
  if (match) return validParts(toYear(match[2], era), monthNumber(match[1]), null);

  return parseYearOnly(text, era);
}

function parseYearOnly(text, era) {
  const match = text.match(/^(-?\d{1,6})$/);
  if (!match) return null;
  return validParts(toYear(match[1], era), null, null);
}

function validParts(year, month, day) {
  if (!Number.isInteger(year)) return null;
  if (month != null && (!Number.isInteger(month) || month < 1 || month > 12)) return null;
  if (day != null && (!Number.isInteger(day) || day < 1 || day > 31)) return null;
  return { year, month: month || null, day: day || null };
}

function normalizeAtomicText(text, era) {
  const parts = comparableParts(text, era, CALENDAR.GREGORIAN);
  if (!parts) return compactSpaces(text).toUpperCase();
  return formatComparableParts(parts);
}

function formatComparableParts({ year, month, day }) {
  const displayYear = year <= 0 ? `${Math.abs(year - 1)} BC` : String(year);
  if (month && day) return `${day} ${MONTH_NAMES[month]} ${displayYear}`;
  if (month) return `${MONTH_NAMES[month]} ${displayYear}`;
  return displayYear;
}

function sortKey(parsed) {
  const comparable = parsed.comparable?.start || parsed.comparable?.end;
  if (!comparable) return [1, Infinity, Infinity, Infinity, PRECISION_SORT_WEIGHT[parsed.precision] ?? 99, parsed.normalized || ''];
  return [
    0,
    comparable.year,
    comparable.month || 0,
    comparable.day || 0,
    PRECISION_SORT_WEIGHT[parsed.precision] ?? 99,
    parsed.normalized || '',
  ];
}

function representativeParts(parsed, side) {
  return parsed.comparable?.[side] || parsed.comparable?.start || parsed.comparable?.end || null;
}

function consumeCalendar(text) {
  const match = text.match(/^@#([^@]+)@\s*(.*)$/i);
  if (!match) {
    const v7 = text.match(/^(GREGORIAN|JULIAN|HEBREW|FRENCH_R)\s+(.+)$/);
    if (v7) return { calendar: CALENDAR_TAGS[`D${v7[1].replace('_', ' ')}`], rest: compactSpaces(v7[2]) };
    return { calendar: CALENDAR.GREGORIAN, rest: text };
  }
  const tag = match[1].trim().toUpperCase();
  return {
    calendar: CALENDAR_TAGS[tag] || CALENDAR.UNKNOWN,
    rest: compactSpaces(match[2]),
  };
}

function consumeEra(text) {
  const match = text.match(/^(.+?)\s+(BC|BCE|B\.C\.?|AD|A\.D\.?|CE)$/i);
  if (!match) return { era: 'AD', rest: text };
  const era = /^B/i.test(match[2]) ? 'BC' : 'AD';
  return { era, rest: compactSpaces(match[1]) };
}

function calendarPrefix(calendar, normalized) {
  if (!normalized) return '';
  if (calendar === CALENDAR.JULIAN) return `@#DJULIAN@ ${normalized}`;
  if (calendar === CALENDAR.HIJRI) return `@#DHIJRI@ ${normalized}`;
  if (calendar === CALENDAR.HEBREW) return `@#DHEBREW@ ${normalized}`;
  if (calendar === CALENDAR.FRENCH_REPUBLICAN) return `@#DFRENCH R@ ${normalized}`;
  if (calendar === CALENDAR.ROMAN) return `@#DROMAN@ ${normalized}`;
  if (calendar === CALENDAR.UNKNOWN) return `@#DUNKNOWN@ ${normalized}`;
  return normalized;
}

function normalizePrefix(token) {
  return String(token || '').replace(/\.$/, '').toUpperCase();
}

function canonicalPrefix(precision) {
  if (precision === DATE_PRECISION.ABOUT) return 'ABT';
  if (precision === DATE_PRECISION.BEFORE) return 'BEF';
  if (precision === DATE_PRECISION.AFTER) return 'AFT';
  return '';
}

function monthNumber(token) {
  const key = String(token || '').replace(/\.$/, '').toUpperCase();
  return MONTHS[key] || arabicGregorianMonthNumber(token);
}

function toYear(value, era) {
  const year = Number(value);
  if (!Number.isInteger(year)) return null;
  return era === 'BC' ? 1 - year : year;
}

function joinDateParts(parts) {
  return parts.filter(Boolean).join(' ').trim();
}

function compactSpaces(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}
