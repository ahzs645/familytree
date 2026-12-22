// @ts-check
import { parseEventDate } from '../utils/formatDate.js';
import { parseQualifiedDate } from './dateQualifiers.js';
import { gregorianDateText } from './genealogyDate.js';

/**
 * Build stable sections from rows that have already been sorted. Keeping the
 * input order is important: changing grouping must never silently replace the
 * user's active sort profile inside a section.
 *
 * @template T
 * @param {T[]} rows
 * @param {((row: T) => string | { key?: string, label?: string }) | undefined} getGroup
 * @param {string} fallbackLabel
 */
export function sectionRows(rows, getGroup, fallbackLabel) {
  if (!getGroup) return [{ key: 'all', label: '', rows: [...rows] }];
  /** @type {Map<string, { key: string, label: string, rows: T[] }>} */
  const sections = new Map();
  for (const row of rows) {
    const raw = getGroup(row);
    const descriptor = typeof raw === 'object' && raw
      ? { key: String(raw.key || raw.label || 'unknown'), label: String(raw.label || fallbackLabel) }
      : { key: String(raw || 'unknown'), label: String(raw || fallbackLabel) };
    if (!sections.has(descriptor.key)) sections.set(descriptor.key, { ...descriptor, rows: [] });
    sections.get(descriptor.key)?.rows.push(row);
  }
  return [...sections.values()];
}

/** @param {unknown} value */
export function yearFromListDate(value) {
  const match = gregorianDateText(value).match(/(?:^|\D)(\d{3,4})(?:\D|$)/);
  return match ? Number(match[1]) : null;
}

/** @param {unknown} value */
export function decadeDescriptor(value) {
  const year = typeof value === 'number' ? value : yearFromListDate(value);
  if (!Number.isFinite(year)) return null;
  const decade = Math.floor(Number(year) / 10) * 10;
  return { key: String(decade), year: decade };
}

/**
 * @param {unknown} dueDate
 * @param {unknown} status
 * @param {Date} [today]
 */
export function todoScheduleBucket(dueDate, status, today = new Date()) {
  if (/^(done|completed|complete|closed)$/i.test(String(status || ''))) return 'completed';
  const raw = gregorianDateText(dueDate || '').trim();
  if (!raw) return 'noDueDate';
  const match = raw.match(/(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
  if (!match) return 'noDueDate';
  const due = new Date(Number(match[1]), Number(match[2] || 1) - 1, Number(match[3] || 1));
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return due < start ? 'overdue' : 'upcoming';
}

/** @param {unknown} value */
export function initialDescriptor(value) {
  const text = String(value || '').trim();
  return text ? text[0].toLocaleUpperCase() : null;
}


/** A cell with nothing in it: these go to the end of a list, whichever way it is sorted. @param {unknown} value */
export function isBlankListValue(value) {
  return value == null || value === '' || (typeof value === 'number' && Number.isNaN(value));
}

/**
 * Order two cells. Blanks are last in both directions, so sorting by a column
 * that is mostly empty still opens on the rows that have something to show.
 *
 * @param {unknown} a
 * @param {unknown} b
 * @param {'asc' | 'desc'} [direction]
 * @param {(a: unknown, b: unknown) => number} [compare] used for text
 */
export function compareListValues(a, b, direction = 'asc', compare = (x, y) => String(x).localeCompare(String(y))) {
  const aBlank = isBlankListValue(a);
  const bBlank = isBlankListValue(b);
  if (aBlank || bBlank) return Number(aBlank) - Number(bBlank);
  const result = (typeof a === 'number' && typeof b === 'number') || (typeof a === 'boolean' && typeof b === 'boolean')
    ? Number(a) - Number(b)
    : compare(a, b);
  return direction === 'desc' ? -result : result;
}

/**
 * A recorded date as a number that sorts by time, or null when it holds no
 * year. Dates are stored as typed ("ABT 1900", "12 March 1931", "1931-03-12"),
 * so comparing the text puts them in no useful order.
 *
 * @param {unknown} value
 */
export function dateSortValue(value) {
  if (!value) return null;
  const { date1, era } = parseQualifiedDate(value);
  const parsed = parseEventDate(date1 || value);
  const year = parsed?.year ?? yearFromListDate(value);
  if (!year) return null;
  if (era === 'BC') return -year * 10000;
  return year * 10000 + (parsed?.month || 0) * 100 + (parsed?.day || 0);
}
