/**
 * What a settings section is made of: `Group`s of rows. A row is a label with
 * an optional line of explanation, and one control — beside it, or under it on
 * a phone when the control needs the width. Every control writes through
 * useSettings(), which saves at once.
 */
import React, { useEffect, useId, useState } from 'react';
import { Input } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';
import { Switch } from '../ui/Switch.jsx';
import { cn } from '../../lib/utils.js';

export function Group({ title, description, children, className }) {
  return (
    <section className={cn('rounded-xl bg-card p-4', className)}>
      {title ? <h3 className="text-base font-semibold">{title}</h3> : null}
      {description ? <p className="mt-1 max-w-prose text-sm text-muted-foreground">{description}</p> : null}
      <div className={cn('flex flex-col gap-4 sm:gap-3', (title || description) && 'mt-4')}>{children}</div>
    </section>
  );
}

/** A label, its explanation, and a control. `htmlFor` ties the label to it. */
export function Row({ label, hint, htmlFor, children, wide = false }) {
  return (
    <div className={cn('flex flex-col gap-1.5', !wide && 'sm:flex-row sm:items-center sm:justify-between sm:gap-6')}>
      <div className="min-w-0">
        <label htmlFor={htmlFor} className="block text-sm">{label}</label>
        {hint ? <p className="mt-0.5 max-w-prose text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <div className={cn('min-w-0', !wide && 'sm:w-64 sm:shrink-0')}>{children}</div>
    </div>
  );
}

export function SwitchRow({ label, hint, checked, onChange }) {
  const hintId = useId();
  return (
    <div>
      <Switch
        label={label}
        checked={checked}
        onChange={onChange}
        aria-describedby={hint ? hintId : undefined}
        className="border-0 bg-transparent px-0 py-0 hover:bg-transparent"
      />
      {hint ? <p id={hintId} className="max-w-prose pe-14 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function SelectRow({ label, hint, value, onChange, options, children }) {
  const id = useId();
  return (
    <Row label={label} hint={hint} htmlFor={id}>
      <Select id={id} ariaLabel={label} value={value} onChange={onChange} options={options} className="w-full" />
      {children}
    </Row>
  );
}

/** Saves each valid number as it is typed; leaving it empty or out of range puts the last one back. */
export function NumberRow({ label, hint, value, onChange, min, max, suffix }) {
  const id = useId();
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);
  const valid = (text) => text.trim() !== '' && Number.isFinite(Number(text)) && Number(text) >= min && Number(text) <= max;
  return (
    <Row label={label} hint={hint} htmlFor={id}>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={draft}
          aria-invalid={!valid(draft) || undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            if (valid(event.target.value)) onChange(Number(event.target.value));
          }}
          onBlur={() => { if (!valid(draft)) setDraft(String(value)); }}
          className="sm:w-24"
        />
        {suffix ? <span className="shrink-0 text-sm text-muted-foreground">{suffix}</span> : null}
      </div>
    </Row>
  );
}

export function TextRow({ label, hint, value, onChange, wide, ...props }) {
  const id = useId();
  return (
    <Row label={label} hint={hint} htmlFor={id} wide={wide}>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} {...props} />
    </Row>
  );
}

/** What the setting above will look like. */
export function Example({ children }) {
  const text = <bdi className="text-foreground">{children}</bdi>;
  return <p className="mt-1 text-xs text-muted-foreground">{text}</p>;
}
