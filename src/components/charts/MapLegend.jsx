/** What the colours of a map mean. A child of <Map>, in its bottom corner above
 * the credit of the map's makers. `items` is [color, label] pairs. */
import React from 'react';

export function MapLegend({ title, items }) {
  if (!items?.length) return null;
  return (
    <div className="pointer-events-none absolute bottom-[calc(var(--map-bottom-right-controls-height,0px)+0.75rem)] start-3 z-10 max-w-[calc(100%-13rem)] rounded-xl bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md max-md:max-w-36">
      {title ? <div className="mb-1 text-muted-foreground">{title}</div> : null}
      <ul className="flex flex-wrap gap-x-3 gap-y-1 max-md:flex-col">
        {items.map(([color, label]) => (
          <li key={label} className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}
