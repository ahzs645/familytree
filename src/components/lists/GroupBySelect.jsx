import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Select } from '../ui/Select.jsx';
import { cn } from '../../lib/utils.js';

export function GroupBySelect({ value, onChange, options, label, className = '' }) {
  const { t } = useTranslation();
  if (!options?.length) return null;
  const resolvedLabel = label || t('lists.groupBy');
  return (
    <label className={cn('flex min-w-0 max-w-full items-center gap-2', className)}>
      <span className="shrink-0 text-xs text-muted-foreground">{resolvedLabel}</span>
      <Select
        value={value}
        onChange={onChange}
        ariaLabel={resolvedLabel}
        options={options.map((option) => ({ value: option.key, label: option.label }))}
        className="min-w-0 flex-1"
      />
    </label>
  );
}

export default GroupBySelect;
