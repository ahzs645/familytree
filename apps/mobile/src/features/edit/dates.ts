/** Turns a stored date into its parts and back. Stored form: GEDCOM, "ABT 12 MAR 1950". */
import { parseEventDate } from '@core-src/utils/formatDate.js';
import { parseQualifiedDate } from '@core/dateQualifiers.js';

export type Precision = '' | 'ABT' | 'BEF' | 'AFT' | 'BET';

export interface DateParts {
  day: string;
  month: number | null;
  year: string;
}

export interface DateValue {
  precision: Precision;
  first: DateParts;
  second: DateParts;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const EMPTY_PARTS: DateParts = { day: '', month: null, year: '' };

/** ٠-٩ and ۰-۹ as typed on Arabic and Persian keyboards. */
export const latinDigits = (text: string) => text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 0xf));

const partsOf = (raw: string): DateParts | null => {
  const parsed = parseEventDate(raw) as { year: number | null; month: number | null; day: number | null } | null;
  if (!parsed?.year) return null;
  const month = parsed.month && parsed.month <= 12 ? parsed.month : null;
  return { day: month && parsed.day ? String(parsed.day) : '', month, year: String(parsed.year) };
};

/** Null when the text says more than the fields can hold; it is then edited as text. */
export function readDate(raw: string): DateValue | null {
  if (!raw.trim()) return { precision: '', first: EMPTY_PARTS, second: EMPTY_PARTS };
  const { prefix, date1, date2, era, phrase } = parseQualifiedDate(raw) as Record<'prefix' | 'date1' | 'date2' | 'era' | 'phrase', string>;
  if (era || phrase || !['', 'ABT', 'BEF', 'AFT', 'BET'].includes(prefix)) return null;
  const first = partsOf(date1);
  if (!first) return null;
  // A lone number left over means the parser only found the year in free text.
  if (!first.month && !/^\s*\d{4}\s*$/.test(date1)) return null;
  const second = date2 ? partsOf(date2) : null;
  if (date2 && !second) return null;
  return { precision: prefix as Precision, first, second: second ?? EMPTY_PARTS };
}

const writeParts = ({ day, month, year }: DateParts) => (
  year ? [month && day ? day : '', month ? MONTHS[month - 1] : '', year.padStart(4, '0')].filter(Boolean).join(' ') : ''
);

export function writeDate({ precision, first, second }: DateValue): string {
  const start = writeParts(first);
  if (!start) return '';
  if (precision !== 'BET') return precision ? `${precision} ${start}` : start;
  const end = writeParts(second);
  return end ? `BET ${start} AND ${end}` : `AFT ${start}`;
}

/** Which part, if any, cannot be right. */
export function dateProblem({ precision, first, second }: DateValue): 'year' | 'day' | null {
  for (const parts of precision === 'BET' ? [first, second] : [first]) {
    if (!parts.year) {
      if (parts.day || parts.month) return 'year';
      continue;
    }
    if (!/^\d{1,4}$/.test(parts.year) || Number(parts.year) < 1) return 'year';
    if (parts.day) {
      const day = Number(parts.day);
      if (!parts.month || !(day >= 1 && day <= new Date(Date.UTC(Number(parts.year), parts.month, 0)).getUTCDate())) return 'day';
    }
  }
  return null;
}
