/** The years a map shows: a button with the range on it, opening two sliders. */
import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { BdiText } from '../BdiText.jsx';
import { Button } from '../ui/Button.jsx';
import { PopoverMenu } from '../ui/PopoverMenu.jsx';
import { RangeField } from './parts/FormFields.jsx';

/** `range` null means all years; `onChange` is given null to go back to that. */
export function MapYears({ bounds, range, onChange, children }) {
  const { t } = useTranslation();
  if (!bounds) return null;
  const [from, to] = range || bounds;
  // Years are written as they are, without a thousands separator.
  const year = (value) => String(value);
  return (
    <PopoverMenu
      label={t('maps.years')}
      align="start"
      chevron
      active={Boolean(range)}
      panelClassName="w-72 p-4"
      trigger={range ? <BdiText>{t('maps.yearRange', { from, to })}</BdiText> : t('maps.allYears')}
    >
      <div className="flex flex-col gap-3">
        <RangeField label={t('maps.from')} min={bounds[0]} max={bounds[1]} value={from} format={year} onChange={(value) => onChange([Math.min(value, to), to])} />
        <RangeField label={t('maps.to')} min={bounds[0]} max={bounds[1]} value={to} format={year} onChange={(value) => onChange([from, Math.max(value, from)])} />
        <div className="flex flex-wrap gap-2">
          <Button className="max-md:h-11" disabled={!range} onClick={() => onChange(null)}>{t('maps.allYears')}</Button>
          {children}
        </div>
      </div>
    </PopoverMenu>
  );
}
