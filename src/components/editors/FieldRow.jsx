/** Labelled field for the editors. Accepts any input-like child. */
import React from 'react';

export function FieldRow({ label, children, hint }) {
  return (
    <label className="block mb-3.5">
      <span className="block text-muted-foreground text-xs mb-1">
        {label}
      </span>
      {children}
      {hint && <span className="block text-muted-foreground text-xs mt-1">{hint}</span>}
    </label>
  );
}

export default FieldRow;
