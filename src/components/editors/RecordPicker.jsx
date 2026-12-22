/**
 * Choosing one record out of hundreds: a button that names the chosen one and
 * opens a searchable list. Options are [{ value, label, meta }].
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatInteger, matchesSearchText } from '../../lib/i18n.js';
import { cn } from '../../lib/utils.js';
import { ListRowText } from '../lists/ListHeader.jsx';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Sheet } from '../ui/Sheet.jsx';

const ROWS_SHOWN = 100;

export function RecordPickerSheet({ title, subtitle, searchLabel, options, value = '', clearLabel = '', onPick, onClose }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement;
    searchRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeRef.current?.();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      opener?.focus?.();
    };
  }, []);

  const matches = useMemo(
    () => (query.trim() ? options.filter((option) => matchesSearchText([option.label, option.meta].filter(Boolean).join(' '), query)) : options),
    [options, query],
  );
  const shown = matches.slice(0, ROWS_SHOWN);
  const choose = (next) => { onPick?.(next); onClose?.(); };
  const rowClass = 'flex min-h-11 w-full items-center rounded-md px-3 py-1.5 text-start text-sm hover:bg-accent';

  return (
    <Sheet
      title={title}
      subtitle={subtitle}
      ariaLabel={title}
      maxWidth="max-w-lg"
      scroll="card"
      bodyClassName="flex min-h-0 flex-col p-0"
      footer={<Button size="md" onClick={onClose}>{t('common.cancel')}</Button>}
    >
      <div className="px-3 pb-2 pt-3">
        <Input ref={searchRef} type="search" dir="auto" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={searchLabel || t('common.search')} aria-label={searchLabel || t('common.search')} />
      </div>
      <div className="max-h-[50vh] overflow-y-auto px-2 pb-2">
        {clearLabel && !query ? <button type="button" onClick={() => choose('')} className={cn(rowClass, 'text-muted-foreground')}>{clearLabel}</button> : null}
        {shown.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => choose(option.value)}
            className={cn(rowClass, option.value === value && 'bg-secondary')}
          >
            <ListRowText title={option.label} meta={option.meta ? [option.meta] : null} />
          </button>
        ))}
        {!matches.length ? <p className="p-5 text-center text-sm text-muted-foreground">{t('common.noMatches')}</p> : null}
        {matches.length > shown.length ? <p className="px-3 py-2 text-xs text-muted-foreground">{t('recordPicker.more', { shown: formatInteger(shown.length), total: formatInteger(matches.length) })}</p> : null}
      </div>
    </Sheet>
  );
}

export function RecordPicker({ id, value, onChange, options, title, subtitle, searchLabel, placeholder, clearLabel, ariaLabel, disabled = false, className }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return (
    <>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-label={ariaLabel ? [ariaLabel, selected?.label].filter(Boolean).join(': ') : undefined}
        onClick={() => setOpen(true)}
        className={cn('flex h-10 w-full min-w-0 items-center gap-2 rounded-md bg-secondary px-3 text-start text-sm hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50', className)}
      >
        <span className={cn('min-w-0 flex-1 truncate', !selected && 'text-muted-foreground')}><bdi>{selected?.label || placeholder}</bdi></span>
        <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
      </button>
      {open ? (
        <RecordPickerSheet title={title || placeholder} subtitle={subtitle} searchLabel={searchLabel} options={options} value={value} clearLabel={clearLabel} onPick={onChange} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
