import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';

const MAP_MODES = [
  { id: 'map', key: 'mapMode.map', label: 'Map' },
  { id: 'globe', key: 'mapMode.globe', label: 'Globe' },
  { id: 'statistics', key: 'mapMode.statistics', label: 'Statistics' },
];

/**
 * The only way into the Globe and Statistic Maps views — neither has a drawer
 * entry (see navigationConfig: Maps is the entry point, these are its tabs), so
 * this switch has to survive every viewport intact.
 *
 * `shrink-0` is load-bearing for that: as a flex item in a crowded phone header
 * it was being squeezed below its content width and the last segment rendered
 * clipped. The header wraps instead now.
 *
 * Heights follow the toolbar rungs the rest of the app uses (36px on touch,
 * 32px on desktop) so it lines up with the buttons and selects beside it. The
 * segments inside measure a couple of px less on purpose: they are inset within
 * the track's border and padding. The group is the control, not the segment.
 */
export function MapModeSwitch({ activeMode, onModeChange, modes = MAP_MODES }) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      className="inline-flex h-9 shrink-0 items-center rounded-md border border-input bg-secondary p-0.5 sm:h-8"
      aria-label={t('mapMode.label', { defaultValue: 'Map mode' })}
    >
      {modes.map((mode) => (
        <button
          key={mode.id}
          type="button"
          onClick={() => onModeChange(mode.id)}
          className={`flex h-full items-center rounded px-2.5 text-xs ${activeMode === mode.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
          aria-pressed={activeMode === mode.id}
        >
          {mode.key ? t(mode.key, { defaultValue: mode.label }) : mode.label}
        </button>
      ))}
    </div>
  );
}
