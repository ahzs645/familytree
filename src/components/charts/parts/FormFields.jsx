/**
 * The controls of the charts' side panels: a titled group, a slider, an on/off
 * row, a choice and a text field.
 */
import React from 'react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../../lib/i18n.js';
import { Input } from '../../ui/Input.jsx';
import { Select } from '../../ui/Select.jsx';

export function Section({ label, children }) {
  return (
    <section className="flex flex-col gap-3 pb-5">
      {label ? <h3 className="text-sm font-semibold">{label}</h3> : null}
      {children}
    </section>
  );
}

/** `format` is how the value is written beside the label; a plain number by default. */
export function RangeField({ label, value, min, max, step = 1, onChange, format }) {
  const { localization } = useTranslation();
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="flex items-baseline justify-between gap-3">
        <span>{label}</span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
          {format ? format(value) : formatInteger(value, localization)}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-6 w-full accent-primary max-md:h-9"
      />
    </label>
  );
}

export function CheckOption({ label, checked, onChange }) {
  return (
    <label className="flex min-h-7 cursor-pointer items-center gap-2.5 text-sm max-md:min-h-11">
      <input type="checkbox" checked={Boolean(checked)} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** `options` is a list of [value, label]. */
export function SelectOption({ label, value, onChange, options, disabled }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm">{label}</span>
      <Select
        value={value}
        onChange={onChange}
        disabled={disabled}
        options={options.map(([optionValue, optionLabel]) => ({ value: optionValue, label: optionLabel }))}
        ariaLabel={label}
      />
    </div>
  );
}

export function TextOption({ label, value, onChange, hint, ...props }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm">{label}</span>
      <Input value={value ?? ''} onChange={(event) => onChange(event.target.value)} {...props} />
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}
