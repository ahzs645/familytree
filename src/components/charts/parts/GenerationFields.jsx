import React from 'react';
import { RangeField } from './FormFields.jsx';

/** One slider for each depth the open chart has. */
export function GenerationFields({ depths }) {
  return (
    <div className="flex flex-col gap-3">
      {depths.map(({ key, ...field }) => <RangeField key={key} {...field} />)}
    </div>
  );
}
