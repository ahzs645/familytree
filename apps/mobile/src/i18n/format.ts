import { parseEventDate } from '@core-src/utils/formatDate.js';
import { parseQualifiedDate, PREFIX } from '@core/dateQualifiers.js';
import { localeWithExtensions } from '@core/i18n.js';
import { normalizeConclusionTypeId } from '@core/catalogs.js';
import { loadLanguage, translate, type Language } from './messages';

export interface Localization {
  locale: Language;
  direction: 'ltr' | 'rtl';
  numberingSystem: 'auto' | 'latn' | 'arab';
  calendar: 'gregory' | 'islamic-umalqura';
}

type Params = Record<string, string | number | null | undefined>;

export interface Formatter {
  localization: Localization;
  rtl: boolean;
  /**
   * Mobile strings by key. Numbers are written in the chosen digits; `count`
   * picks the plural form and is available in the text as `{n}`.
   */
  t(key: string, params?: Params): string;
  number(value: number, digits?: number): string;
  percent(share: number): string;
  year(value: number | null): string;
  date(raw: string): string;
  dayMonth(month: number, day: number): string;
  month(month: number, width?: 'long' | 'short'): string;
  /** "1920 – 1990", "b. 1950", or nothing. */
  lifeSpan(birth: number | null, death: number | null, deceased?: boolean): string;
  typeLabel(type: string, stored?: string): string;
  compare(a: string, b: string): number;
  list(items: string[]): string;
}

const cache = <A,>(make: (key: string) => A) => {
  const made = new Map<string, A>();
  return (key: string) => {
    let value = made.get(key);
    if (!value) made.set(key, value = make(key));
    return value;
  };
};

export function createFormatter(localization: Localization): Formatter {
  loadLanguage(localization.locale);
  const locale = localeWithExtensions(localization as never) as string;
  const gregorian = localeWithExtensions({ ...localization, calendar: 'gregory' } as never) as string;
  const hijri = localization.calendar !== 'gregory';
  const decimals = cache((digits) => new Intl.NumberFormat(gregorian, { maximumFractionDigits: Number(digits) }));
  const plainYear = new Intl.NumberFormat(gregorian, { useGrouping: false, maximumFractionDigits: 0 });
  const share = new Intl.NumberFormat(gregorian, { style: 'percent', maximumFractionDigits: 0 });
  const collator = new Intl.Collator(localization.locale, { numeric: true, sensitivity: 'base' });
  const dates = cache((parts) => new Intl.DateTimeFormat(locale, {
    year: 'numeric', month: 'short', ...(parts === 'day' ? { day: 'numeric' as const } : {}),
  }));
  const months = cache((width) => new Intl.DateTimeFormat(gregorian, { month: width as 'long' | 'short', timeZone: 'UTC' }));
  const dayMonths = new Intl.DateTimeFormat(gregorian, { month: 'long', day: 'numeric', timeZone: 'UTC' });

  const number = (value: number, digits = 0) => decimals(String(digits)).format(value);
  const year = (value: number | null) => (value == null ? '' : plainYear.format(value));

  const t = (key: string, params: Params = {}) => {
    const shown: Params = {};
    for (const [name, value] of Object.entries(params)) {
      shown[name] = typeof value === 'number' && name !== 'count' ? number(value) : (value ?? '');
    }
    if (typeof params.count === 'number') shown.n = number(params.count);
    const write = (path: string) => translate(path, shown, { localization: localization as never }) as string;
    // Only Arabic has a grammatical zero, but "No events" beats "0 events" everywhere.
    if (params.count === 0) {
      const none = write(`m.${key}.zero`);
      if (none !== `m.${key}.zero`) return none;
    }
    return write(`m.${key}`);
  };

  const atomic = (raw: string) => {
    const parsed = parseEventDate(raw) as { year: number | null; month: number | null; day: number | null } | null;
    if (!parsed || parsed.year == null) return raw;
    const { year: y, month, day } = parsed;
    if (month && month >= 1 && month <= 12) {
      if (day) return dates('day').format(new Date(y, month - 1, day, 12));
      // A Gregorian month straddles two Hijri ones, so it stays as recorded.
      if (!hijri) return dates('month').format(new Date(y, month - 1, 1, 12));
      return `${months('short').format(new Date(Date.UTC(2001, month - 1, 15)))} ${year(y)}`;
    }
    return year(y);
  };

  const QUALIFIER: Record<string, string> = {
    [PREFIX.ABT]: 'about', [PREFIX.CAL]: 'about', [PREFIX.EST]: 'about', [PREFIX.BEF]: 'before', [PREFIX.AFT]: 'after', [PREFIX.INT]: 'about',
  };

  const date = (raw: string) => {
    if (!raw) return '';
    const parts = parseQualifiedDate(raw) as { prefix: string; date1: string; date2: string; era: string; phrase: string };
    const first = parts.date1 ? atomic(parts.date1) : '';
    const second = parts.date2 ? atomic(parts.date2) : '';
    let out = first;
    if (second) out = t(parts.prefix === PREFIX.FROM ? 'date.span' : 'date.between', { from: first, to: second });
    else if (parts.prefix === PREFIX.FROM) out = t('date.from', { date: first });
    else if (QUALIFIER[parts.prefix]) out = t(`date.${QUALIFIER[parts.prefix]}`, { date: first });
    if (parts.era === 'BC') out = t('date.bc', { date: out });
    return parts.phrase ? `${out} (${parts.phrase})`.trim() : out;
  };

  const typeLabel = (type: string, stored = '') => {
    const id = normalizeConclusionTypeId(type) as string;
    const label = id ? t(`types.${id}`) : '';
    if (label && label !== `m.types.${id}`) return label;
    return stored || id || t('types.GenericEvent');
  };

  return {
    localization,
    rtl: localization.direction === 'rtl',
    t,
    number,
    percent: (value) => share.format(value),
    year,
    date,
    dayMonth: (month, day) => dayMonths.format(new Date(Date.UTC(2000, month - 1, day))),
    month: (month, width = 'long') => months(width).format(new Date(Date.UTC(2001, month - 1, 15))),
    lifeSpan: (birth, death, deceased = false) => {
      if (birth != null && death != null) return t('life.span', { from: year(birth), to: year(death) });
      if (birth != null) return deceased ? t('life.bornDeceased', { year: year(birth) }) : t('life.born', { year: year(birth) });
      if (death != null) return t('life.died', { year: year(death) });
      return deceased ? t('life.deceased') : '';
    },
    typeLabel,
    compare: collator.compare,
    list: (items) => items.filter(Boolean).join(t('list.separator')),
  };
}
