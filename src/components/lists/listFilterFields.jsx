import React, { useState } from 'react';
import { ArrowDownNarrowWide, ArrowUpNarrowWide, ChevronDown } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../lib/i18n.js';
import { cn } from '../../lib/utils.js';
import { Button } from '../ui/Button.jsx';
import { Select } from '../ui/Select.jsx';

/** A captioned control inside FiltersMenu. */
export function FilterField({ label, children }) {
  return (
    <div className="grid min-w-0 gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

export function FilterSelect({ label, value, onChange, options }) {
  return (
    <FilterField label={label}>
      <Select value={value} onChange={onChange} options={options} ariaLabel={label} />
    </FilterField>
  );
}

/** Sort key, with an optional direction toggle beside it. */
export function SortField({ value, onChange, options, direction = null, onDirectionChange = null, label }) {
  const { t } = useTranslation();
  const resolvedLabel = label || t('sortProfiles.label');
  const nextLabel = direction === 'desc' ? t('lists.sortAscendingAction') : t('lists.sortDescendingAction');
  return (
    <FilterField label={resolvedLabel}>
      <div className="flex items-center gap-2">
        <Select className="min-w-0 flex-1" value={value} onChange={onChange} options={options} ariaLabel={resolvedLabel} />
        {onDirectionChange ? (
          <Button
            size="icon"
            className="h-10 w-10"
            onClick={() => onDirectionChange(direction === 'desc' ? 'asc' : 'desc')}
            aria-label={nextLabel}
            title={nextLabel}
          >
            {direction === 'desc'
              ? <ArrowDownNarrowWide size={17} aria-hidden="true" />
              : <ArrowUpNarrowWide size={17} aria-hidden="true" />}
          </Button>
        ) : null}
      </div>
    </FilterField>
  );
}

/** Which columns (or row details) the list shows. Folded until asked for. */
export function ColumnField({ columns, isVisible, onToggle, onReset, label }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const shown = columns.filter((column) => isVisible(column.key)).length;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex h-10 w-full items-center gap-2 rounded-md bg-secondary px-3 text-start text-sm hover:bg-accent"
      >
        <span className="min-w-0 flex-1 truncate">{label || t('lists.columns')}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {t('lists.shownOfTotal', { shown: formatInteger(shown), total: formatInteger(columns.length) })}
        </span>
        <ChevronDown size={16} aria-hidden="true" className={cn('text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <div className="mt-1">
          {columns.map((column) => (
            <label key={column.key} className={cn('flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-3 text-sm hover:bg-accent', column.alwaysVisible && 'opacity-60')}>
              <input
                type="checkbox"
                checked={isVisible(column.key)}
                disabled={Boolean(column.alwaysVisible)}
                onChange={() => onToggle(column.key)}
              />
              <span className="min-w-0 flex-1">{column.label}</span>
            </label>
          ))}
          {onReset ? <Button variant="ghost" className="mt-1" onClick={onReset}>{t('lists.resetDefaults')}</Button> : null}
        </div>
      ) : null}
    </div>
  );
}
