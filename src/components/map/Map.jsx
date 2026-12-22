/**
 * The map of every page that has one: geo-toolkit's map with this app's
 * backgrounds, pins, options and languages.
 *
 *   <Map center={[lon, lat]} zoom={9} markers={[{ lng, lat, id, popup, onClick }]} onClick={handler} />
 *
 * `bounds` ([[west, south], [east, north]]) wins over `center` and `zoom`. The
 * background comes from the network; without it the outline of the continents
 * is drawn, and everything of the tree stays on it. Children, such as a legend,
 * are placed on the map.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { Map as ToolkitMap, useMap } from '@pgmaps/geo-toolkit/map/map';
import { MapMarker, MarkerContent } from '@pgmaps/geo-toolkit/map/map-markers';
// By path: the package offers only its source, which needs a build of its own.
import rtlTextPluginUrl from '../../../node_modules/@mapbox/mapbox-gl-rtl-text/dist/mapbox-gl-rtl-text.js?url';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { formatInteger } from '../../lib/i18n.js';
import {
  DEFAULT_MAP_PREFERENCES,
  MAP_PREFERENCES_EVENT,
  getMapPreferences,
  saveMapPreferences,
} from '../../lib/placeGeocoding.js';
import { cn } from '../../lib/utils.js';
import { MAP_ACCENT } from '../../lib/visualViewOptions.js';
import { Button } from '../ui/Button.jsx';
import { ConnectionsLayer, HeatLayer, ImageryUnderLabels, NightLayer, PlaceNames } from './layers.jsx';
import { CLUSTER_FROM, MapControls } from './MapControls.jsx';
import { MapPins } from './MapPins.jsx';
import { useBasemap } from './useBasemap.js';
import './map.css';

// A bundler renames the worker file, so MapLibre cannot find it by itself.
maplibregl.setWorkerUrl(maplibreWorkerUrl);

const NO_ITEMS = [];

export function Map({
  center = [0, 20],
  zoom = 1.5,
  bounds = null,
  markers = NO_ITEMS,
  onClick,
  className = '',
  interactive = true,
  projection,
  background,
  showControls = true,
  showMarkers = true,
  heatmap = null,
  connections = NO_ITEMS,
  connectionOptions = null,
  sunMode = 'noon',
  tileNames = 'auto',
  mapType = 'standard',
  displayCurrentLocation = false,
  emptyMessage = '',
  children,
}) {
  const { theme } = useTheme();
  const { t, localization } = useTranslation();
  const [preferences, updatePreference] = useMapPreferences();
  const basemap = useBasemap({ theme, preferences, mapType, forceDark: Boolean(heatmap?.enabled && heatmap.darkHeatMap) });
  const globe = projection?.type === 'globe';

  const pins = useMemo(() => markers.flatMap((marker, index) => (
    Number.isFinite(marker.lng) && Number.isFinite(marker.lat)
      ? [{ ...marker, key: String(marker.id ?? index), color: marker.color || MAP_ACCENT, size: marker.size || 14 }]
      : []
  )), [markers]);

  const view = useMemo(
    () => ({ center, zoom, bounds: validBounds(bounds) }),
    // By value: a page may hand over a new array with the same numbers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [center[0], center[1], zoom, JSON.stringify(bounds)],
  );

  // What a picture of the map has to paint itself.
  const drawnGroups = useRef(NO_ITEMS);
  const keepGroups = useCallback((groups) => { drawnGroups.current = groups; }, []);
  const picture = () => ({
    groups: showMarkers ? drawnGroups.current : NO_ITEMS,
    connections,
    arrows: String(connectionOptions?.pattern).startsWith('arrows'),
    formatCount: (count) => formatInteger(count, localization),
    background,
  });

  return (
    <div className={cn('relative h-full w-full', className)} style={{ background }}>
      <ToolkitMap
        {...basemap.mapProps}
        theme={theme === 'dark' ? 'dark' : 'light'}
        rtlTextPlugin={rtlTextPluginUrl}
        projection={projection}
        renderWorldCopies={!globe}
        interactive={interactive}
        {...(view.bounds ? { bounds: view.bounds, fitBoundsOptions: FRAME } : { center, zoom })}
        controls={null}
        showLoadingOverlay={false}
      >
        {basemap.key === 'hybrid' ? <ImageryUnderLabels /> : null}
        <PlaceNames mode={tileNames} language={localization.locale.split('-')[0]} />
        {sunMode === 'noon' ? null : <NightLayer bright={sunMode === 'currentBright'} />}
        {heatmap?.enabled && pins.length ? <HeatLayer markers={pins} options={heatmap} /> : null}
        {connections.length ? <ConnectionsLayer connections={connections} options={connectionOptions} /> : null}
        {showMarkers ? (
          <MapPins pins={pins} cluster={preferences.markerClustering && pins.length >= CLUSTER_FROM} globe={globe} onGroups={keepGroups} />
        ) : null}
        {displayCurrentLocation ? <MyLocation label={t('map.youAreHere')} /> : null}
        {onClick ? <MapClicks onClick={onClick} /> : null}
        <Framing view={view}>
          {(reset) => (showControls ? (
            <MapControls pins={pins} preferences={preferences} onPreference={updatePreference} onFit={reset} picture={picture} />
          ) : null)}
        </Framing>
        {children}
      </ToolkitMap>
      {emptyMessage && pins.length === 0 ? (
        <div className="pointer-events-none absolute inset-x-4 top-1/2 z-10 mx-auto max-w-md -translate-y-1/2 rounded-xl bg-popover p-4 text-center text-sm text-muted-foreground shadow-md">
          {emptyMessage}
        </div>
      ) : null}
      {basemap.status === 'ok' ? null : <BasemapNotice failed={basemap.status === 'failed'} onRetry={basemap.retry} />}
    </div>
  );
}

function useMapPreferences() {
  const [preferences, setPreferences] = useState(DEFAULT_MAP_PREFERENCES);
  useEffect(() => {
    let mounted = true;
    getMapPreferences().then((saved) => { if (mounted) setPreferences(saved); });
    const onChanged = (event) => setPreferences(event.detail || DEFAULT_MAP_PREFERENCES);
    window.addEventListener(MAP_PREFERENCES_EVENT, onChanged);
    return () => {
      mounted = false;
      window.removeEventListener(MAP_PREFERENCES_EVENT, onChanged);
    };
  }, []);
  const update = useCallback(async (patch) => setPreferences(await saveMapPreferences(patch)), []);
  return [preferences, update];
}

function validBounds(bounds) {
  const corners = Array.isArray(bounds) && bounds.length === 2 && bounds.every(Array.isArray) ? bounds.map(([lng, lat]) => [lng, lat]) : null;
  return corners?.flat().every(Number.isFinite) ? corners : null;
}

const FRAME = { padding: 48, maxZoom: 9 };

/** Moves the camera when the page asks for another view, and back to it on reset. */
function Framing({ view, children }) {
  const { map } = useMap();
  const framed = useRef(null);
  const frame = useCallback((duration) => {
    const level = { bearing: 0, pitch: 0, duration };
    if (view.bounds) map.fitBounds(view.bounds, { ...FRAME, ...level });
    else map.easeTo({ center: view.center, zoom: view.zoom, ...level });
  }, [map, view]);
  // The map is made before the page has finished laying itself out, and panels
  // open beside it: the frame follows its size until somebody moves the map.
  useEffect(() => {
    if (!map) return undefined;
    const camera = () => `${map.getCenter().lng},${map.getCenter().lat},${map.getZoom()}`;
    const reframe = () => {
      frame(0);
      framed.current = camera();
    };
    const onResize = () => { if (framed.current === camera()) reframe(); };
    reframe();
    map.on('resize', onResize);
    return () => map.off('resize', onResize);
  }, [map, frame]);
  return map ? children(() => frame(350)) : null;
}

/** Presses on the background, in ordinary longitudes on every copy of the world. */
function MapClicks({ onClick }) {
  const { map } = useMap();
  const latest = useRef(onClick);
  useEffect(() => { latest.current = onClick; });
  useEffect(() => {
    if (!map) return undefined;
    const handler = ({ lngLat: { lng, lat } }) => latest.current({ lng: lng - 360 * Math.round(lng / 360), lat });
    map.on('click', handler);
    return () => map.off('click', handler);
  }, [map]);
  return null;
}

/** A mark where this person is, if the browser is allowed to say so. */
function MyLocation({ label }) {
  const [position, setPosition] = useState(null);
  useEffect(() => {
    let mounted = true;
    navigator.geolocation?.getCurrentPosition(
      ({ coords }) => { if (mounted) setPosition(coords); },
      () => { /* not allowed, or not known: no mark */ },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
    return () => { mounted = false; };
  }, []);
  if (!position) return null;
  return (
    <MapMarker longitude={position.longitude} latitude={position.latitude}>
      <MarkerContent className="cursor-default">
        <div
          role="img"
          aria-label={label}
          title={label}
          className="h-4 w-4 rounded-full border-[3px] border-white"
          style={{ background: MAP_ACCENT, boxShadow: `0 0 0 4px ${MAP_ACCENT}55, 0 1px 3px rgb(0 0 0 / 0.5)` }}
        />
      </MarkerContent>
    </MapMarker>
  );
}

/** Says what is missing without covering what still works: presses go through to the pins. */
function BasemapNotice({ failed, onRetry }) {
  const { t } = useTranslation();
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex justify-center">
      <div
        role="status"
        aria-live="polite"
        className="flex max-w-md flex-wrap items-center justify-center gap-2 rounded-xl bg-popover px-3 py-2 text-center text-xs text-muted-foreground shadow-md"
      >
        <span>{t(failed ? 'map.basemapError.message' : 'map.basemapError.unavailable')}</span>
        {failed ? (
          <Button variant="secondary" onClick={onRetry} className="pointer-events-auto h-10 px-2 py-0 fine:h-8" title={t('map.basemapError.retryHint')}>
            {t('map.basemapError.retry')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
