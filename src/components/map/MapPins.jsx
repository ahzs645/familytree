/** The pins of a map: dots, rings for several at once, and what a pressed one says. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMap } from '@pgmaps/geo-toolkit/map/map-context';
import { fitMapToPoints } from '@pgmaps/geo-toolkit/map/map-fit';
import { MapMarker, MapPopup, MarkerContent } from '@pgmaps/geo-toolkit/map/map-markers';
import { useMapViewport } from '@pgmaps/geo-toolkit/map/use-map-viewport';
import { renderDonutSvg } from '@pgmaps/geo-toolkit/visualizations/donut';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../lib/i18n.js';
import { BdiText } from '../BdiText.jsx';
import { groupColors, groupPins, groupRadius, isOneSpot } from './pinGroups.js';

const SETTLED = ['moveend', 'zoomend', 'resize'];
const CLUSTER_RADIUS = 40;
/** Zooming in past this shows streets, not places. */
const SPLIT_ZOOM = 14;
const MAX_LISTED = 100;

/**
 * `cluster` also gathers pins that are merely close. A pin that can be dragged
 * has to stay itself, so then nothing is grouped. `onGroups` is told what is
 * drawn, for a picture of the map.
 */
export function MapPins({ pins, cluster, globe, onGroups }) {
  const { map, isLoaded } = useMap();
  const { t, localization } = useTranslation();
  const [openKey, setOpenKey] = useState(null);
  const viewport = useMapViewport(map, { events: SETTLED, initial: 'always', refreshKey: isLoaded });
  const radius = pins.some((pin) => pin.draggable) ? null : cluster ? CLUSTER_RADIUS : 1;
  const groups = useMemo(() => groupPins(pins, { map, viewport, radius, globe }), [pins, map, viewport, radius, globe]);
  useEffect(() => { onGroups?.(groups); }, [groups, onGroups]);

  const close = useCallback(() => setOpenKey(null), []);
  const activate = (group) => {
    const [pin] = group.items;
    if (group.items.length === 1) {
      if (pin.onClick) pin.onClick(pin);
      else if (pin.popup) setOpenKey((key) => (key === group.key ? null : group.key));
    } else if (isOneSpot(group) || map.getZoom() >= SPLIT_ZOOM) {
      setOpenKey((key) => (key === group.key ? null : group.key));
    } else {
      setOpenKey(null);
      fitMapToPoints(map, group.items.map(({ lng, lat }) => [lng, lat]), { padding: 80, maxZoom: SPLIT_ZOOM, minSpan: 0.01, duration: 350 });
    }
  };

  const open = groups.find((group) => group.key === openKey);
  return (
    <>
      {groups.map((group) => (group.items.length === 1
        ? <Pin key={group.key} pin={group.items[0]} label={group.items[0].popup || t('map.marker')} onPress={() => activate(group)} />
        : (
          <PinGroup
            key={group.key}
            group={group}
            count={formatInteger(group.items.length, localization)}
            label={t('map.pinsTogether', { count: formatInteger(group.items.length, localization) })}
            onPress={() => activate(group)}
          />
        )))}
      {open ? <PinPopup key={open.key} group={open} onClose={close} /> : null}
    </>
  );
}

/** The element MapLibre moves; its place in the pile is ours to choose. */
function onTop(level) {
  return (node) => {
    const marker = node?.closest('.maplibregl-marker');
    if (marker) marker.style.zIndex = level;
  };
}

function Pin({ pin, label, onPress }) {
  const { size, color } = pin;
  const raise = useMemo(() => onTop(pin.draggable ? 3 : size > 16 ? 1 : 0), [pin.draggable, size]);
  return (
    <MapMarker
      longitude={pin.lng}
      latitude={pin.lat}
      opacityWhenCovered="0"
      draggable={Boolean(pin.draggable)}
      onClick={onPress}
      onDragEnd={pin.onDragEnd}
    >
      <MarkerContent>
        <button
          ref={raise}
          type="button"
          data-map-pin=""
          aria-label={label}
          title={pin.popup || undefined}
          className="relative block rounded-full border-2 border-white shadow-[0_1px_3px_rgb(0_0_0/0.5)] before:absolute before:-inset-2.5 before:content-['']"
          style={{ width: size, height: size, background: color }}
        />
      </MarkerContent>
    </MapMarker>
  );
}

function PinGroup({ group, count, label, onPress }) {
  const colors = useMemo(() => groupColors(group), [group]);
  const { svg, size } = renderDonutSvg({
    counts: colors.map(([, number]) => number),
    colors: colors.map(([color]) => color),
    radius: groupRadius(group),
    innerRatio: 0.72,
    label: count,
    fontSize: 12,
  });
  const raise = useMemo(() => onTop(2), []);
  return (
    <MapMarker longitude={group.lng} latitude={group.lat} opacityWhenCovered="0" onClick={onPress}>
      <MarkerContent>
        <button
          ref={raise}
          type="button"
          data-map-pin="group"
          aria-label={label}
          title={label}
          className="block rounded-full"
          style={{ width: size, height: size }}
          // The number is written by formatInteger and the colours are the app's.
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </MarkerContent>
    </MapMarker>
  );
}

function PinPopup({ group, onClose }) {
  const { t, localization } = useTranslation();
  const { items } = group;
  const more = items.length - MAX_LISTED;
  return (
    <MapPopup longitude={group.lng} latitude={group.lat} onClose={onClose} offset={14} className="max-w-72 rounded-xl border-0 p-0 text-sm">
      {items.length === 1 ? <div className="px-3 py-2"><BdiText>{items[0].popup}</BdiText></div> : (
        <ul className="max-h-60 overflow-y-auto p-1" aria-label={t('map.pinsTogether', { count: formatInteger(items.length, localization) })}>
          {items.slice(0, MAX_LISTED).map((pin) => (
            <li key={pin.key}>
              <PopupRow pin={pin} onPress={pin.onClick ? () => { onClose(); pin.onClick(pin); } : null} fallback={t('map.marker')} />
            </li>
          ))}
          {more > 0 ? <li className="px-2 py-1.5 text-xs text-muted-foreground">{t('map.morePins', { count: formatInteger(more, localization) })}</li> : null}
        </ul>
      )}
    </MapPopup>
  );
}

function PopupRow({ pin, onPress, fallback }) {
  const content = (
    <>
      <span aria-hidden="true" className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: pin.color }} />
      <BdiText>{pin.popup || fallback}</BdiText>
    </>
  );
  const row = 'flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-start';
  return onPress
    ? <button type="button" onClick={onPress} className={`${row} hover:bg-accent max-md:min-h-11`}>{content}</button>
    : <div className={row}>{content}</div>;
}
