import React from 'react';
import { cn } from '../../lib/utils.js';

/**
 * A small either/or switch: one control made of buttons (see `.segmented`).
 * On touch screens each segment is 44px high inside the 48px track.
 */
export function SegmentedButtons({ value, onChange, options, ariaLabel, className }) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn('segmented flex h-9 max-md:h-12 items-center rounded-md bg-secondary p-0.5', className)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'h-full flex-1 rounded px-2.5 text-xs transition-colors',
            option.value === value
              ? 'bg-card text-foreground font-medium shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
