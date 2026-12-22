/**
 * Recorded dates ↔ GEDCOM dates.
 *
 * GEDCOM 5.5.1 and 7.0 both want "10 APR 2000", "ABT 1950" and
 * "BET 1950 AND 1955". Neither has a Hijri calendar: `@#DHIJRI@` is an escape
 * some programs invented and most ignore. So a Hijri date is written as the
 * Gregorian day or span it covers, which every program can sort by, with the
 * original wording beside it — `PHRASE` in 7.0, `_HIJRI` in 5.5.1 — and the
 * importer takes the wording back.
 */
import { PREFIX, parseQualifiedDate } from '../dateQualifiers.js';
import { CALENDAR, DATE_PRECISION, isHijriDate, parseGenealogyDate } from '../genealogyDate.js';

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const CALENDAR_PREFIX = {
  '5.5.1': { [CALENDAR.JULIAN]: '@#DJULIAN@ ', [CALENDAR.HEBREW]: '@#DHEBREW@ ', [CALENDAR.FRENCH]: '@#DFRENCH R@ ' },
  '7.0': { [CALENDAR.JULIAN]: 'JULIAN ', [CALENDAR.HEBREW]: 'HEBREW ', [CALENDAR.FRENCH]: 'FRENCH_R ' },
};

/** A Gregorian year-month-day in GEDCOM words. Years before 1 are astronomical. */
export function gedcomDay({ year, month = null, day = null }, version = '5.5.1') {
  const era = year > 0 ? '' : version === '7.0' ? ' BCE' : ' B.C.';
  return [month && day, month && MONTHS[month - 1], year > 0 ? year : 1 - year].filter(Boolean).join(' ') + era;
}

/**
 * @param {unknown} raw the date as recorded
 * @param {'5.5.1' | '7.0'} version
 * @returns {{ value: string, phrase: string, hijri: boolean } | null} `value`
 *   is a valid GEDCOM date, or empty when the text is not a date; `phrase` is
 *   the wording to keep beside it.
 */
export function toGedcomDate(raw, version = '5.5.1') {
  const text = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  // Old Style / New Style years are 5.5.1 syntax this app does not compute with.
  if (version === '5.5.1' && /^(?:(?:\d{1,2} )?[A-Z]{3} )?\d{3,4}\/\d{2}$/.test(text)) {
    return { value: text, phrase: '', hijri: false };
  }

  const parsed = parseGenealogyDate(text);
  const start = parsed.start?.comparable ? parsed.start : null;
  const end = parsed.end?.comparable ? parsed.end : null;
  if (!start && !end) return { value: '', phrase: text.replace(/^\((.*)\)$/, '$1'), hijri: false };

  const hijri = Boolean(start?.hijri || end?.hijri);
  const first = start && atomText(start, 'start', version);
  const last = end && atomText(end, 'end', version);
  let value;
  switch (parsed.precision) {
    case DATE_PRECISION.ABOUT: value = `${aboutKeyword(text)} ${middleText(start || end, version)}`; break;
    case DATE_PRECISION.BEFORE: value = `BEF ${atomText(start || end, 'start', version)}`; break;
    case DATE_PRECISION.AFTER: value = `AFT ${atomText(start || end, 'end', version)}`; break;
    case DATE_PRECISION.BETWEEN: value = first && last ? `BET ${first} AND ${last}` : first || last; break;
    case DATE_PRECISION.FROM_TO:
    case DATE_PRECISION.PERIOD:
      value = [first && `FROM ${first}`, last && `TO ${last}`].filter(Boolean).join(' ');
      break;
    default: value = exactText(start || end, version);
  }
  return { value, phrase: hijri ? text : parsed.phrase || '', hijri };
}

function aboutKeyword(text) {
  const { prefix } = parseQualifiedDate(text);
  return prefix === PREFIX.CAL || prefix === PREFIX.EST ? prefix : 'ABT';
}

/** One end of a range: a Hijri year starts and ends on a day, not on a year. */
function atomText(atom, edge, version) {
  if (atom.calendar === CALENDAR.HIJRI) {
    return gedcomDay(edge === 'end' ? atom.comparableEnd : atom.comparable, version);
  }
  const prefix = CALENDAR_PREFIX[version][atom.calendar];
  if (prefix) return prefix + atom.normalized;
  return gedcomDay(atom.comparable, version);
}

/** "About 1380 AH" is about the year its middle falls in. */
function middleText(atom, version) {
  if (atom.calendar !== CALENDAR.HIJRI || atom.hijri.day) return atomText(atom, 'start', version);
  const { year, month } = atom.middle;
  return gedcomDay({ year, month: atom.hijri.month ? month : null }, version);
}

/** A whole Hijri month or year is a span of Gregorian days, so it is written as one. */
function exactText(atom, version) {
  const from = atomText(atom, 'start', version);
  const to = atomText(atom, 'end', version);
  return atom.calendar === CALENDAR.HIJRI && from !== to ? `BET ${from} AND ${to}` : from;
}

/**
 * The date text to store for an imported DATE structure.
 *
 * @param {string} value the DATE payload
 * @param {{ phrase?: string, hijri?: string }} [beside] `PHRASE` and `_HIJRI`
 */
export function fromGedcomDate(value, { phrase = '', hijri = '' } = {}) {
  const date = String(value || '').trim();
  if (hijri && isHijriDate(hijri)) return hijri;
  if (phrase && (!date || isHijriDate(phrase))) return phrase;
  if (phrase) return `INT ${date} (${phrase})`;
  // "(unknown)" is how 5.5.1 spells a date that is only words.
  return date.replace(/^\(([^()]*)\)$/, '$1');
}
