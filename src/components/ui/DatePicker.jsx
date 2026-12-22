import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatInteger, getCurrentLocalization, localeWithExtensions } from '../../lib/i18n.js';
import { cn } from '../../lib/utils.js';
import { Select } from './Select.jsx';
import { buttonClasses } from './Button.jsx';
import { AnchoredPopover } from './AnchoredPopover.jsx';
import { SegmentedButtons } from './SegmentedButtons.jsx';
import {
  PREFIX,
  PREFIX_LABELS,
  ERA,
  isRangePrefix,
  parseQualifiedDate,
  formatQualifiedDate,
} from '../../lib/dateQualifiers.js';
import { normalizeDateDigits } from '../../lib/dateWords.js';
import { formatHijriInput, hijriReadingOf, isHijriDate, parseGenealogyDate } from '../../lib/genealogyDate.js';
import { gregorianToHijri, gregorianToJdn, hijriMonthLength, hijriToGregorian } from '../../lib/hijriCalendar.js';
import { translate } from '../../lib/translate.js';
import { formatEventDate, usesHijriCalendar } from '../../utils/formatDate.js';

const GREGORIAN = 'gregorian';
const HIJRI = 'hijri';
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1);

function pad(n) { return String(n).padStart(2, '0'); }

function parseISO(value) {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  if (!match) return null;
  const [_, y, m, d] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d));
  return Number.isFinite(date.getTime()) ? date : null;
}

/** The text stored for a picked day, whole month or whole year. */
function storedText(calendar, { year, month = null, day = null }) {
  if (calendar === HIJRI) return formatHijriInput({ year, month, day });
  return [String(year).padStart(4, '0'), month && pad(month), day && pad(day)].filter(Boolean).join('-');
}

function todayParts() {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

function inCalendar(calendar, gregorian) {
  if (calendar === GREGORIAN) return gregorian;
  return gregorianToHijri({ year: gregorian.year, month: gregorian.month || 1, day: gregorian.day || 1 });
}

function samePart(a, b) {
  return Boolean(a && b) && a.year === b.year && a.month === b.month && a.day === b.day;
}

function formatDisplay(raw, locale) {
  if (!raw) return '';
  const parts = parseQualifiedDate(raw);
  const fmtAtomic = (atomic) => {
    const iso = parseISO(atomic);
    if (iso) {
      return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(iso);
    }
    return atomic;
  };
  const { prefix, date1, date2, era, phrase } = parts;
  const d1 = date1 ? fmtAtomic(date1) : '';
  const d2 = date2 ? fmtAtomic(date2) : '';
  let body;
  if (isRangePrefix(prefix)) {
    const sep = prefix === PREFIX.BET ? 'and' : 'to';
    body = [d1, sep, d2].filter(Boolean).join(' ');
    body = `${prefix.toLowerCase() === 'bet' ? 'between' : 'from'} ${body}`.trim();
  } else if (prefix) {
    body = `${(PREFIX_LABELS[prefix] || prefix).replace(/\s*\(.*\)\s*$/, '').toLowerCase()} ${d1}`.trim();
  } else {
    body = d1;
  }
  if (era === ERA.BC && body) body = `${body} BC`;
  if (phrase) body = body ? `${body} (${phrase})` : `(${phrase})`;
  return body;
}

/**
 * DatePicker — calendar popover with optional GEDCOM qualifier controls
 * (ABT, BEF, AFT, BET…AND, FROM…TO, CAL, EST, INT + BC era + phrase).
 *
 * value/onChange transport a single GEDCOM-style token string
 * ("", "1820", "ABT 1820", "BET 1701 AND 1704"). A date picked in the Hijri
 * calendar is stored as such ("12 Ramadan 1380 AH"), never converted. When
 * `qualifiers` is false the picker degrades to plain Gregorian ISO dates.
 */
export function DatePicker({
  value,
  onChange,
  placeholder,
  className,
  ariaLabel,
  id,
  disabled = false,
  qualifiers = true,
}) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState('date1');
  // What is being typed, spaces and all: the stored value is trimmed, so a
  // field bound straight to it could never get past "12 ".
  const [draft, setDraft] = useState(null);
  const [calendar, setCalendar] = useState(GREGORIAN);
  const [view, setView] = useState(todayParts);
  const buttonRef = useRef(null);
  const popRef = useRef(null);
  const localization = getCurrentLocalization();
  const locale = localeWithExtensions(localization);
  const gregorianLocale = localeWithExtensions({ ...localization, calendar: 'gregory' });
  const t = (key, params) => translate(key, params, { localization });

  const parsed = useMemo(() => parseQualifiedDate(value), [value]);
  const reading = useMemo(() => parseGenealogyDate(value), [value]);
  const rangeActive = qualifiers && isRangePrefix(parsed.prefix);
  const activeField = rangeActive ? field : 'date1';
  const activeText = parsed[activeField];
  const activeDate = activeField === 'date2' ? reading.end : (reading.start || reading.end);

  const weekdays = useMemo(() => Array.from({ length: 7 }, (_, index) => (
    new Intl.DateTimeFormat(gregorianLocale, { weekday: 'short' }).format(new Date(2020, 5, 7 + index))
  )), [gregorianLocale]);
  const monthOptions = useMemo(() => MONTHS.map((month) => ({
    value: month,
    label: calendar === HIJRI
      ? translate(`dates.hijriMonths.${month}`, {}, { localization })
      : new Intl.DateTimeFormat(gregorianLocale, { month: 'long' }).format(new Date(2020, month - 1, 1)),
  })), [calendar, gregorianLocale, localization]);

  const showIn = (nextCalendar, gregorian) => {
    setCalendar(nextCalendar);
    const parts = inCalendar(nextCalendar, gregorian);
    if (parts) setView({ year: parts.year, month: parts.month || 1 });
  };

  useEffect(() => {
    if (!open) { setDraft(null); return; }
    const startInHijri = qualifiers && (activeDate?.hijri || (!value && usesHijriCalendar(localization)));
    const from = activeDate?.comparable?.year > 0 ? activeDate.comparable : todayParts();
    showIn(startInHijri ? HIJRI : GREGORIAN, from);
  }, [open, activeField]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const onDocClick = (event) => {
      if (buttonRef.current?.contains(event.target)) return;
      if (popRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const grid = useMemo(() => {
    const first = calendar === HIJRI ? hijriToGregorian({ ...view, day: 1 }) : { ...view, day: 1 };
    if (!first) return [];
    const startDay = (gregorianToJdn(first) + 1) % 7;
    const days = calendar === HIJRI
      ? hijriMonthLength(view.year, view.month)
      : new Date(view.year, view.month, 0).getDate();
    return [...Array(startDay).fill(null), ...Array.from({ length: days }, (_, index) => index + 1)];
  }, [calendar, view]);

  const stepMonth = (delta) => {
    const index = view.year * 12 + (view.month - 1) + delta;
    if (index >= 12) setView({ year: Math.floor(index / 12), month: (index % 12) + 1 });
  };

  const commit = (next) => {
    onChange?.(formatQualifiedDate(next));
  };

  const store = (text, era = parsed.era) => {
    setDraft(null);
    commit({ ...parsed, era, [activeField]: text });
  };

  const pick = (parts) => {
    store(storedText(calendar, parts), calendar === HIJRI ? ERA.AD : parsed.era);
    if (!rangeActive) {
      setOpen(false);
      buttonRef.current?.focus();
    }
  };

  const today = inCalendar(calendar, todayParts());
  const selected = calendar === HIJRI ? activeDate?.hijri : activeDate?.comparable;
  const suggestion = qualifiers && !activeDate?.hijri ? hijriReadingOf(activeText) : null;
  // eslint-disable-next-line no-control-regex
  const showReading = qualifiers && activeDate?.comparable && (isHijriDate(value) || /[^\x00-\x7f]/.test(value));
  const displayText = usesHijriCalendar(localization) || isHijriDate(value)
    ? formatEventDate(value, localization)
    : formatDisplay(value, locale);
  const fieldClass = 'w-full h-9 rounded-md bg-secondary text-xs px-2.5 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20';
  const stepClass = 'h-9 w-8 shrink-0 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground inline-flex items-center justify-center text-lg leading-none transition-colors';
  const footerClass = 'h-9 flex-1 rounded-md border border-input text-sm hover:bg-accent transition-colors';

  const rangeButton = (name, emptyLabel) => (
    <button
      type="button"
      aria-pressed={activeField === name}
      onClick={() => { setDraft(null); setField(name); }}
      className={cn(
        'flex-1 h-9 rounded-md border text-start px-2.5 truncate transition-colors',
        activeField === name
          ? 'border-primary bg-primary/10 text-foreground font-medium'
          : 'border-border bg-secondary text-muted-foreground hover:bg-accent'
      )}
    >
      {parsed[name] || emptyLabel}
    </button>
  );

  return (
    <div className={cn('relative', className)}>
      <button
        id={id}
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={cn(
          'w-full h-10 rounded-md bg-secondary text-foreground text-sm ps-3 pe-10 text-start inline-flex items-center relative',
          'outline-none focus:border-primary focus:ring-2 focus:ring-primary/20',
          'hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed'
        )}
      >
        <span className={cn('truncate flex-1', !value && 'text-muted-foreground')}>
          {displayText || placeholder || t('datePicker.placeholder')}
        </span>
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="absolute end-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground">
          <path d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm-2 6h12v8H4V8z" />
        </svg>
      </button>
      {open ? (
        <AnchoredPopover
          anchorRef={buttonRef}
          align="start"
          maxHeight={620}
          ref={popRef}
          role="dialog"
          aria-label={t('datePicker.title')}
          className="w-80 rounded-md border border-border bg-popover text-popover-foreground shadow-lg p-3"
        >
          {qualifiers ? (
            <div className="mb-3 space-y-2 border-b border-border pb-3">
              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-1">
                  <div className="block text-2xs font-semibold text-muted-foreground">{t('datePicker.qualifier')}</div>
                  <Select
                    value={parsed.prefix}
                    onChange={(next) => {
                      const updated = { ...parsed, prefix: next };
                      if (!isRangePrefix(updated.prefix)) updated.date2 = '';
                      commit(updated);
                    }}
                    options={Object.values(PREFIX).map((p) => ({ value: p, label: t(`datePicker.prefix.${p || 'EXACT'}`) }))}
                    ariaLabel={t('datePicker.qualifier')}
                    triggerClassName="h-9 text-xs"
                  />
                </div>
                <div className="w-24 space-y-1">
                  <div className="block text-2xs font-semibold text-muted-foreground">{t('datePicker.era')}</div>
                  <Select
                    value={parsed.era}
                    onChange={(next) => commit({ ...parsed, era: next })}
                    options={[
                      { value: ERA.AD, label: t('datePicker.eraAd') },
                      { value: ERA.BC, label: t('datePicker.eraBc') },
                    ]}
                    ariaLabel={t('datePicker.era')}
                    align="end"
                    triggerClassName="h-9 text-xs"
                  />
                </div>
              </div>
              {rangeActive ? (
                <div className="flex items-center gap-1.5 text-xs">
                  {rangeButton('date1', t('datePicker.rangeStart'))}
                  <span className="text-2xs font-semibold text-muted-foreground">
                    {parsed.prefix === PREFIX.BET ? t('datePicker.and') : t('datePicker.to')}
                  </span>
                  {rangeButton('date2', t('datePicker.rangeEnd'))}
                </div>
              ) : null}
              <input
                type="text"
                dir="auto"
                value={draft ?? activeText}
                onChange={(e) => {
                  setDraft(e.target.value);
                  commit({ ...parsed, [activeField]: e.target.value });
                }}
                onBlur={() => setDraft(null)}
                aria-label={t('datePicker.typeDate')}
                placeholder={t('datePicker.typePlaceholder')}
                className={fieldClass}
              />
              {showReading ? (
                <p className="text-2xs text-muted-foreground" aria-live="polite">
                  {t('datePicker.readsAs', { date: formatEventDate(value, localization) })}
                </p>
              ) : null}
              {suggestion ? (
                <button
                  type="button"
                  onClick={() => { store(suggestion, ERA.AD); setCalendar(HIJRI); }}
                  className="w-full rounded-md border border-dashed border-input px-2.5 py-2 text-start text-2xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  {t('datePicker.hijriOffer', { date: formatEventDate(suggestion, localization) })}
                </button>
              ) : null}
              {parsed.prefix === PREFIX.INT ? (
                <input
                  type="text"
                  dir="auto"
                  value={parsed.phrase}
                  onChange={(e) => commit({ ...parsed, phrase: e.target.value })}
                  aria-label={t('datePicker.phrase')}
                  placeholder={t('datePicker.phrasePlaceholder')}
                  className={fieldClass}
                />
              ) : null}
              <SegmentedButtons
                ariaLabel={t('datePicker.calendar')}
                value={calendar}
                onChange={(next) => {
                  const shown = calendar === HIJRI ? hijriToGregorian({ ...view, day: 15 }) : { ...view, day: 15 };
                  showIn(next, shown || todayParts());
                }}
                options={[
                  { value: GREGORIAN, label: t('datePicker.gregorian') },
                  { value: HIJRI, label: t('datePicker.hijri') },
                ]}
              />
            </div>
          ) : null}

          <div className="flex items-center gap-1 mb-2">
            <button type="button" onClick={() => stepMonth(-1)} className={stepClass} aria-label={t('datePicker.previousMonth')}>‹</button>
            <Select
              className="min-w-0 flex-1"
              value={view.month}
              onChange={(month) => setView((current) => ({ ...current, month }))}
              options={monthOptions}
              ariaLabel={t('datePicker.month')}
              triggerClassName="h-9 text-xs font-semibold"
            />
            <YearInput
              year={view.year}
              onChange={(year) => setView((current) => ({ ...current, year }))}
              ariaLabel={t('datePicker.year')}
            />
            <button type="button" onClick={() => stepMonth(1)} className={stepClass} aria-label={t('datePicker.nextMonth')}>›</button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center mb-1">
            {weekdays.map((d) => (
              <div key={d} className="text-2xs font-semibold text-muted-foreground py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {grid.map((day, index) => {
              if (!day) return <div key={`blank-${index}`} />;
              const parts = { ...view, day };
              const isSelected = samePart(parts, selected);
              const isToday = samePart(parts, today);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => pick(parts)}
                  aria-pressed={isSelected}
                  className={cn(
                    'aspect-square rounded-md text-sm inline-flex items-center justify-center transition-colors',
                    isSelected
                      ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                      : isToday
                        ? 'border border-primary text-interactive font-medium hover:bg-accent'
                        : 'text-foreground hover:bg-accent'
                  )}
                >
                  {formatInteger(day, localization)}
                </button>
              );
            })}
          </div>
          {qualifiers ? (
            <div className="mt-2 flex items-center gap-2">
              <button type="button" onClick={() => pick(view)} className={cn(footerClass, 'text-xs')}>
                {t('datePicker.wholeMonth')}
              </button>
              <button type="button" onClick={() => pick({ year: view.year })} className={cn(footerClass, 'text-xs')}>
                {t('datePicker.wholeYear')}
              </button>
            </div>
          ) : null}
          <div className="flex items-center gap-2 mt-3 pt-3 border-t border-border">
            <button type="button" onClick={() => pick(today)} className={footerClass}>
              {t('datePicker.today')}
            </button>
            <button type="button" onClick={() => { onChange?.(''); setOpen(false); }} className={footerClass}>
              {t('datePicker.clear')}
            </button>
            {qualifiers ? (
              <button
                type="button"
                onClick={() => { setOpen(false); buttonRef.current?.focus(); }}
                className={buttonClasses({ variant: 'primary', size: 'md', className: 'h-9 flex-1' })}
              >
                {t('datePicker.done')}
              </button>
            ) : null}
          </div>
        </AnchoredPopover>
      ) : null}
    </div>
  );
}

/** Year box beside the month: birth dates are too far back to page to. */
function YearInput({ year, onChange, ariaLabel }) {
  const [draft, setDraft] = useState(null);
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      value={draft ?? String(year)}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = Number(normalizeDateDigits(event.target.value));
        if (Number.isInteger(next) && next >= 1 && next <= 9999) onChange(next);
      }}
      onBlur={() => setDraft(null)}
      className="h-9 w-16 shrink-0 rounded-md bg-secondary px-2 text-center text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/20"
    />
  );
}

export default DatePicker;
