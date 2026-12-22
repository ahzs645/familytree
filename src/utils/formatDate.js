/**
 * Parse and format event dates consistently.
 *
 * MacFamilyTree event dates arrive in many shapes:
 *   "2014-09"
 *   "2000-10-04"
 *   "September 2014"
 *   "31 12 1961"
 *   "28/11/1957"
 *   "10 04 2000"
 *   "01/08/1990"
 *
 * `parseEventDate` returns { year, month, day } (month/day may be null) or null.
 * `formatEventDate` renders with the active locale when possible.
 */
import { styledGregorianDate } from '../lib/dateStyle.js';
import { getCurrentLocalization, localeWithExtensions } from '../lib/i18n.js';
import { parseQualifiedDate, hasQualifier, PREFIX, ERA, isRangePrefix } from '../lib/dateQualifiers.js';
import { CALENDAR, DATE_PRECISION, gregorianDateText, isHijriDate, parseGenealogyDate } from '../lib/genealogyDate.js';
import { gregorianToHijri } from '../lib/hijriCalendar.js';
import { translate } from '../lib/translate.js';

const MONTH_NAMES = [
  'january','february','march','april','may','june','july','august','september','october','november','december',
];

function monthIndex(token) {
  if (!token) return null;
  const t = String(token).trim().toLowerCase();
  if (!t) return null;
  const i = MONTH_NAMES.findIndex((m) => m.startsWith(t));
  return i >= 0 ? i + 1 : null;
}

function toInt(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}

export function parseEventDate(raw) {
  if (raw == null) return null;
  // Always Gregorian parts: a Hijri date is converted here, so ages, sorting
  // and anniversaries built on this never see a Hijri year.
  const s = gregorianDateText(raw).trim();
  if (!s) return null;

  // ISO-ish: 2014-09 or 2000-10-04
  const iso = s.match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/);
  if (iso) {
    return { year: toInt(iso[1]), month: toInt(iso[2]), day: toInt(iso[3]) };
  }

  // "September 2014" or "Sep 2014" or "04 September 2014"
  const monthTextMatch = s.match(/^(?:(\d{1,2})\s+)?([A-Za-z]+)\s+(\d{4})$/);
  if (monthTextMatch) {
    const m = monthIndex(monthTextMatch[2]);
    if (m) return { year: toInt(monthTextMatch[3]), month: m, day: toInt(monthTextMatch[1]) };
  }

  // Pure year: "2014"
  const yearOnly = s.match(/^(\d{4})$/);
  if (yearOnly) return { year: toInt(yearOnly[1]), month: null, day: null };

  // Split on [/ .-] or whitespace — DD MM YYYY, DD/MM/YYYY, YYYY/MM/DD
  const parts = s.split(/[\s/.\-]+/).filter(Boolean);
  if (parts.length === 3 && parts.every((p) => /^\d+$/.test(p))) {
    const [a, b, c] = parts.map(toInt);
    if (c >= 1000) return { year: c, month: b, day: a }; // DD MM YYYY
    if (a >= 1000) return { year: a, month: b, day: c }; // YYYY MM DD
  }
  if (parts.length === 2 && parts.every((p) => /^\d+$/.test(p))) {
    const [a, b] = parts.map(toInt);
    if (b >= 1000) return { year: b, month: a, day: null }; // MM YYYY
    if (a >= 1000) return { year: a, month: b, day: null }; // YYYY MM
  }

  // Fallback: scrape a 4-digit year.
  const yearMatch = s.match(/\b(\d{4})\b/);
  if (yearMatch) return { year: toInt(yearMatch[1]), month: null, day: null };
  return null;
}

function formatAtomicDate(raw, localization) {
  const d = parseEventDate(raw);
  if (!d || d.year == null) return raw ? String(raw) : '';
  return formatDateParts(d, localeWithExtensions(localization));
}

function formatDateParts(d, locale) {
  const styled = styledGregorianDate(d, locale);
  if (styled) return styled;
  if (d.day && d.month) {
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date(d.year, d.month - 1, d.day));
  }
  if (d.month) {
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short' }).format(new Date(d.year, d.month - 1, 1));
  }
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
    useGrouping: false,
  }).format(d.year);
}

const PREFIX_PROSE = {
  [PREFIX.ABT]: 'about',
  [PREFIX.CAL]: 'calculated',
  [PREFIX.EST]: 'estimated',
  [PREFIX.BEF]: 'before',
  [PREFIX.AFT]: 'after',
  [PREFIX.INT]: 'interpreted',
};

const PREFIX_PROSE_BY_LANGUAGE = {
  vi: {
    [PREFIX.ABT]: 'khoảng',
    [PREFIX.CAL]: 'tính toán',
    [PREFIX.EST]: 'ước tính',
    [PREFIX.BEF]: 'trước',
    [PREFIX.AFT]: 'sau',
    [PREFIX.INT]: 'diễn giải',
  },
};

export function formatEventDate(raw, localization = getCurrentLocalization()) {
  if (!raw) return '';
  if (usesHijriCalendar(localization) || isHijriDate(raw)) {
    const both = formatInBothCalendars(raw, localization);
    if (both) return both;
  }
  if (!hasQualifier(raw)) {
    return formatAtomicDate(raw, localization);
  }
  const lang = String(localization?.locale || localization || '').split('-')[0].toLowerCase();
  const prefixProse = PREFIX_PROSE_BY_LANGUAGE[lang] || PREFIX_PROSE;
  const { prefix, date1, date2, era, phrase } = parseQualifiedDate(raw);
  const d1 = date1 ? formatAtomicDate(date1, localization) : '';
  const d2 = date2 ? formatAtomicDate(date2, localization) : '';
  let text;
  if (isRangePrefix(prefix)) {
    const sep = lang === 'vi' ? (prefix === PREFIX.BET ? 'và' : 'đến') : (prefix === PREFIX.BET ? 'and' : 'to');
    const lead = lang === 'vi' ? (prefix === PREFIX.BET ? 'giữa' : 'từ') : (prefix === PREFIX.BET ? 'between' : 'from');
    text = [lead, d1, d2 ? sep : '', d2].filter(Boolean).join(' ');
  } else if (prefix) {
    text = `${prefixProse[prefix] || prefix.toLowerCase()} ${d1}`.trim();
  } else {
    text = d1;
  }
  if (era === ERA.BC && text) text = `${text} BC`;
  if (phrase) text = text ? `${text} (${phrase})` : `(${phrase})`;
  return text;
}

/** Whether the reader's calendar setting asks for Hijri dates. */
export function usesHijriCalendar(localization = getCurrentLocalization()) {
  return String(localization?.calendar || '').startsWith('islamic');
}

const QUALIFIER_KEYS = {
  [PREFIX.ABT]: 'about',
  [PREFIX.CAL]: 'calculated',
  [PREFIX.EST]: 'estimated',
  [PREFIX.BEF]: 'before',
  [PREFIX.AFT]: 'after',
  [PREFIX.INT]: 'interpreted',
};

/**
 * "1380 AH (1960–1961)": the date as recorded, then the other calendar in
 * parentheses. A converted single day carries "≈", because the month began on
 * a local sighting and the conversion can be off by a day. Null when the text
 * holds no date this can convert.
 */
function formatInBothCalendars(raw, localization) {
  const parsed = parseGenealogyDate(raw);
  if (!parsed.start?.comparable && !parsed.end?.comparable) return null;
  const describe = (atom) => (atom?.comparable ? describeAtom(atom, localization) : atom?.original || '');
  const from = describe(parsed.start);
  const to = describe(parsed.end);
  const say = (key, params) => translate(`dates.${key}`, params, { localization });
  const { prefix } = parseQualifiedDate(raw);
  let text;
  if (parsed.precision === DATE_PRECISION.BETWEEN && from && to) text = say('between', { from, to });
  else if (parsed.precision === DATE_PRECISION.FROM_TO && from && to) text = say('fromTo', { from, to });
  else if (parsed.precision === DATE_PRECISION.PERIOD) text = from ? say('since', { date: from }) : say('until', { date: to });
  else if (QUALIFIER_KEYS[prefix] && prefix !== PREFIX.INT) text = say(QUALIFIER_KEYS[prefix], { date: from || to });
  else text = from || to;
  return parsed.phrase ? `${text} (${parsed.phrase})` : text;
}

function describeAtom(atom, localization) {
  const say = (key, params) => translate(`dates.${key}`, params, { localization });
  const gregorianLocale = localeWithExtensions({ ...localization, calendar: 'gregory' });
  const number = (value) => new Intl.NumberFormat(gregorianLocale, { useGrouping: false, maximumFractionDigits: 0 }).format(value);
  const gregorian = (parts) => formatDateParts(parts, gregorianLocale);
  const monthName = (month) => say(`hijriMonths.${month}`);
  const both = (recorded, converted) => say('both', { recorded, converted });

  if (atom.hijri) {
    const { year, month, day } = atom.hijri;
    const recorded = day
      ? say('hijriDay', { day: number(day), month: monthName(month), year: number(year) })
      : month ? say('hijriMonth', { month: monthName(month), year: number(year) })
        : say('hijriYear', { year: number(year) });
    const { comparable: start, comparableEnd: end } = atom;
    if (atom.recordedGregorian) return both(recorded, say('gregorian', { date: gregorian(atom.recordedGregorian) }));
    if (day) return both(recorded, say('approximate', { date: say('gregorian', { date: gregorian(start) }) }));
    const span = month
      ? `${gregorian({ year: start.year, month: start.month })} – ${gregorian({ year: end.year, month: end.month })}`
      : `${number(start.year)}–${number(end.year)}`;
    return both(recorded, say('gregorian', { date: span }));
  }

  const parts = atom.comparable;
  if (parts.year <= 0) return `${gregorian({ ...parts, year: 1 - parts.year })} BC`;
  const recorded = say('gregorian', { date: gregorian(parts) });
  if (atom.calendar !== CALENDAR.GREGORIAN) return gregorian(parts);
  const first = gregorianToHijri({ year: parts.year, month: parts.month || 1, day: parts.day || 1 });
  if (!first) return gregorian(parts);
  if (parts.day) {
    return both(recorded, say('approximate', {
      date: say('hijriDay', { day: number(first.day), month: monthName(first.month), year: number(first.year) }),
    }));
  }
  const last = gregorianToHijri({
    year: parts.year,
    month: parts.month || 12,
    day: new Date(Date.UTC(parts.year, parts.month || 12, 0)).getUTCDate(),
  });
  if (!parts.month) {
    return both(recorded, say('hijriYear', { year: `${number(first.year)}–${number(last.year)}` }));
  }
  if (first.year === last.year && first.month === last.month) {
    return both(recorded, say('hijriMonth', { month: monthName(first.month), year: number(first.year) }));
  }
  const opening = first.year === last.year ? monthName(first.month) : `${monthName(first.month)} ${number(first.year)}`;
  return both(recorded, say('hijriMonth', { month: `${opening} – ${monthName(last.month)}`, year: number(last.year) }));
}

export default formatEventDate;
