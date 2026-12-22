/**
 * How a full or partial Gregorian date is written on screen (Settings > Names
 * & dates). `auto` leaves it to the language; formatDate.js then uses Intl.
 */
export const DATE_STYLES = Object.freeze(['auto', 'long', 'day-first', 'month-first', 'iso']);
export const DEFAULT_DATE_STYLE = 'auto';

let activeDateStyle = DEFAULT_DATE_STYLE;

export function normalizeDateStyle(value) {
  return DATE_STYLES.includes(value) ? value : DEFAULT_DATE_STYLE;
}

export function setActiveDateStyle(value) {
  activeDateStyle = normalizeDateStyle(value);
}

/**
 * `{ year, month, day }` in the chosen style, or null when the language's own
 * form should be used: always for a bare year, and for the `auto` style.
 * `locale` is a BCP 47 tag, extensions included, so digits follow the settings.
 */
export function styledGregorianDate({ year, month, day }, locale, style = activeDateStyle) {
  if (!month || year == null || style === 'auto') return null;
  if (style === 'long') {
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', ...(day ? { day: 'numeric' } : {}) })
      .format(new Date(year, month - 1, day || 1));
  }
  // ISO is a fixed notation, and a hyphen between Arabic-Indic digits would
  // make the parts run right to left, so it keeps Latin digits.
  if (style === 'iso') return [String(year).padStart(4, '0'), two(month), day && two(day)].filter(Boolean).join('-');
  const digits = (value, minimumIntegerDigits) => new Intl.NumberFormat(locale, { useGrouping: false, minimumIntegerDigits }).format(value);
  const parts = style === 'month-first' ? [month, day] : [day, month];
  return [...parts.filter(Boolean).map((part) => digits(part, 2)), digits(year, 1)].join('/');
}

function two(value) {
  return String(value).padStart(2, '0');
}
