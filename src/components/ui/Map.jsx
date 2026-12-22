/**
 * Theme-aware MapLibre wrapper. Pick light/dark basemaps from Carto's free
 * tile service, render markers, and forward clicks so callers can set
 * coordinates from the map.
 *
 * Every basemap asset comes from a remote host, so an offline user or a
 * blocked CDN would otherwise leave a blank canvas: see the basemap failure
 * detection below, which surfaces a retry banner and keeps the app's own
 * marker/cluster/heat/connection layers drawn.
 *
 * Usage:
 *   <Map center={[lon, lat]} zoom={9} markers={[{lng, lat, id, onClick}]} onClick={handler} />
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { cn } from '../../lib/utils.js';
import { Button } from './Button.jsx';
import {
  DEFAULT_MAP_PREFERENCES,
  MAP_PREFERENCES_EVENT,
  getMapPreferences,
  saveMapPreferences,
} from '../../lib/placeGeocoding.js';

const STYLE_URLS = {
  positron: {
    label: 'Light',
    labels: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json',
    noLabels: 'https://basemaps.cartocdn.com/gl/positron-nolabels-gl-style/style.json',
  },
  voyager: {
    label: 'Voyager',
    labels: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
    noLabels: 'https://basemaps.cartocdn.com/gl/voyager-nolabels-gl-style/style.json',
  },
  dark: {
    label: 'Dark',
    labels: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
    noLabels: 'https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json',
  },
};

// Esri World Imagery raster tiles for the satellite / hybrid "Map Type" presets.
// Hybrid layers a transparent Carto label overlay on top of the imagery.
const ESRI_IMAGERY_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_ATTRIBUTION = 'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community';
const CARTO_LABEL_OVERLAY_TILES = 'https://basemaps.cartocdn.com/gl/dark-matter-only-labels-gl-style/{z}/{x}/{y}.png';

function rasterImageryStyle(hybrid) {
  const sources = {
    'esri-imagery': {
      type: 'raster',
      tiles: [ESRI_IMAGERY_TILES],
      tileSize: 256,
      attribution: ESRI_ATTRIBUTION,
    },
  };
  const layers = [
    { id: 'esri-imagery', type: 'raster', source: 'esri-imagery' },
  ];
  if (hybrid) {
    sources['carto-labels'] = {
      type: 'raster',
      tiles: [CARTO_LABEL_OVERLAY_TILES],
      tileSize: 256,
    };
    layers.push({ id: 'carto-labels', type: 'raster', source: 'carto-labels' });
  }
  return {
    version: 8,
    glyphs: 'https://fonts.openmaptiles.org/{fontstack}/{range}.pbf',
    sources,
    layers,
  };
}

const CLUSTER_SOURCE_ID = 'ctw-marker-cluster-source';
const CLUSTER_LAYER_ID = 'ctw-marker-clusters';
const CLUSTER_COUNT_LAYER_ID = 'ctw-marker-cluster-count';
const POINT_LAYER_ID = 'ctw-marker-points';
const HEAT_SOURCE_ID = 'ctw-marker-heat-source';
const HEAT_LAYER_ID = 'ctw-marker-heat';
const CONNECTION_SOURCE_ID = 'ctw-marker-connections-source';
const CONNECTION_LAYER_ID = 'ctw-marker-connections';
const CONNECTION_ARROW_LAYER_ID = 'ctw-marker-connection-arrows';
const SUN_SOURCE_ID = 'ctw-sun-night-source';
const SUN_LAYER_ID = 'ctw-sun-night';
const MAPLIBRE_RTL_TEXT_PLUGIN_URL = 'https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js';

// Everything above this line is fetched from a remote host: the Carto style
// JSON, the Esri raster tiles, the openmaptiles glyphs, the RTL plugin. All of
// it fails together when the user is offline or a proxy blocks the CDN, and
// MapLibre funnels every one of those failures through a single, very liberal
// `error` event. Two signals are treated as "the basemap is gone":
//   * the style itself never loads — MapLibre then has nothing to draw at all;
//   * a sustained run of source/tile errors with no basemap tile ever arriving.
// A single failed tile is neither: MapLibre does not even fire `error` for a
// 404 tile (it falls back to the parent tile), so the ones that do arrive are
// real transport failures — but one of those still just means a request was
// cancelled mid-pan or a CDN edge hiccuped.
const BASEMAP_STYLE_GRACE_MS = 800;
const BASEMAP_STYLE_TIMEOUT_MS = 12000;
const BASEMAP_TILE_ERROR_WINDOW_MS = 8000;
const BASEMAP_TILE_ERROR_THRESHOLD = 4;

// Sources this component adds itself. They are local GeoJSON, so their errors
// say nothing about whether the basemap host is reachable.
const APP_SOURCE_IDS = new Set([CLUSTER_SOURCE_ID, HEAT_SOURCE_ID, CONNECTION_SOURCE_ID, SUN_SOURCE_ID]);

// Request-free style installed when the remote style could not be fetched.
// MapLibre never fires `load` for a style that never arrived, so without this
// the marker / cluster / heat / connection layers would never be added either
// and the user would lose their data along with the backdrop.
function offlineFallbackStyle() {
  return { version: 8, sources: {}, layers: [] };
}

// A bundler renames the worker file, so MapLibre cannot find it by itself.
maplibregl.setWorkerUrl(maplibreWorkerUrl);

let rtlTextPluginRequested = false;

function ensureRtlTextPlugin() {
  if (rtlTextPluginRequested || typeof maplibregl.setRTLTextPlugin !== 'function') return;
  rtlTextPluginRequested = true;
  maplibregl.setRTLTextPlugin(MAPLIBRE_RTL_TEXT_PLUGIN_URL, true).catch(() => {
    /* Map labels still render; Arabic/Hebrew shaping falls back if the plugin cannot load. */
  });
}

// Resolve the basemap to a stable identity key. Satellite/hybrid map types and
// the heat-map dark-basemap override take precedence over the user's basemap
// preference. Returns a string the memo can compare; resolveStyle() turns that
// key into the actual MapLibre style (URL string or inline raster style object).
function styleKeyFor(theme, preferences, mapType, forceDark) {
  if (mapType === 'satellite') return 'mapType:satellite';
  if (mapType === 'hybrid') return 'mapType:hybrid';
  if (forceDark) return preferences.showLabels ? 'dark:labels' : 'dark:noLabels';
  if (mapType === 'dark') return preferences.showLabels ? 'dark:labels' : 'dark:noLabels';
  if (mapType === 'muted') return preferences.showLabels ? 'positron:labels' : 'positron:noLabels';
  const preferred = preferences.basemap === 'auto'
    ? (theme === 'dark' ? 'dark' : 'positron')
    : preferences.basemap;
  const style = STYLE_URLS[preferred] || STYLE_URLS.positron;
  return `${preferred in STYLE_URLS ? preferred : 'positron'}:${preferences.showLabels ? 'labels' : 'noLabels'}`;
}

function resolveStyle(styleKey) {
  if (styleKey === 'mapType:satellite') return rasterImageryStyle(false);
  if (styleKey === 'mapType:hybrid') return rasterImageryStyle(true);
  const [base, variant] = styleKey.split(':');
  const style = STYLE_URLS[base] || STYLE_URLS.positron;
  return variant === 'noLabels' ? style.noLabels : style.labels;
}

function distanceSq(a, b) {
  const dx = a.lng - b.lng;
  const dy = a.lat - b.lat;
  return dx * dx + dy * dy;
}

function geojsonForMarkers(markers) {
  return {
    type: 'FeatureCollection',
    features: markers.flatMap((marker, markerIndex) => {
      if (typeof marker.lng !== 'number' || typeof marker.lat !== 'number') return [];
      return [{
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: [marker.lng, marker.lat],
        },
        properties: {
          id: String(marker.id ?? markerIndex),
          markerIndex,
          popup: marker.popup || '',
          color: marker.color || '#2563eb',
          size: Number.isFinite(marker.size) ? marker.size : 14,
        },
      }];
    }),
  };
}

function geojsonForConnections(connections) {
  return {
    type: 'FeatureCollection',
    features: connections.flatMap((connection, index) => {
      const from = connection.from || {};
      const to = connection.to || {};
      if (!Number.isFinite(from.lng) || !Number.isFinite(from.lat) || !Number.isFinite(to.lng) || !Number.isFinite(to.lat)) return [];
      return [{
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [[from.lng, from.lat], [to.lng, to.lat]],
        },
        properties: {
          id: String(connection.id ?? index),
          color: connection.color || '#2563eb',
        },
      }];
    }),
  };
}

function removeClusterLayers(map) {
  for (const layerId of [CLUSTER_COUNT_LAYER_ID, CLUSTER_LAYER_ID, POINT_LAYER_ID]) {
    if (map.getLayer(layerId)) map.removeLayer(layerId);
  }
  if (map.getSource(CLUSTER_SOURCE_ID)) map.removeSource(CLUSTER_SOURCE_ID);
}

function removeHeatLayer(map) {
  if (map.getLayer(HEAT_LAYER_ID)) map.removeLayer(HEAT_LAYER_ID);
  if (map.getSource(HEAT_SOURCE_ID)) map.removeSource(HEAT_SOURCE_ID);
}

function removeConnectionLayer(map) {
  stopConnectionAnimation(map);
  if (map.getLayer(CONNECTION_ARROW_LAYER_ID)) map.removeLayer(CONNECTION_ARROW_LAYER_ID);
  if (map.getLayer(CONNECTION_LAYER_ID)) map.removeLayer(CONNECTION_LAYER_ID);
  if (map.getSource(CONNECTION_SOURCE_ID)) map.removeSource(CONNECTION_SOURCE_ID);
}

// "Animate Connections" — marching-ants effect by cycling the line-dasharray.
const DASH_SEQUENCE = [
  [0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0],
];
function startConnectionAnimation(map) {
  stopConnectionAnimation(map);
  let i = 0;
  const tick = () => {
    if (!map.getLayer(CONNECTION_LAYER_ID)) { map.__ctwConnAnim = null; return; }
    i = (i + 1) % DASH_SEQUENCE.length;
    try { map.setPaintProperty(CONNECTION_LAYER_ID, 'line-dasharray', DASH_SEQUENCE[i]); } catch { /* layer gone */ }
    map.__ctwConnAnim = setTimeout(tick, 80);
  };
  map.__ctwConnAnim = setTimeout(tick, 80);
}
function stopConnectionAnimation(map) {
  if (map.__ctwConnAnim) { clearTimeout(map.__ctwConnAnim); map.__ctwConnAnim = null; }
}

function removeSunLayer(map) {
  if (map.getLayer(SUN_LAYER_ID)) map.removeLayer(SUN_LAYER_ID);
  if (map.getSource(SUN_SOURCE_ID)) map.removeSource(SUN_SOURCE_ID);
}

// Night-side polygon for the sun-simulation overlay: the solar terminator
// curve plus the dark pole. Subsolar longitude uses the mean-sun
// approximation (±4° vs. the equation of time — fine for a shading overlay).
function nightPolygon(date = new Date()) {
  const rad = Math.PI / 180;
  const dayMs = 86400000;
  const n = date.getTime() / dayMs + 2440587.5 - 2451545.0;
  const L = ((280.46 + 0.9856474 * n) % 360 + 360) % 360;
  const g = (((357.528 + 0.9856003 * n) % 360 + 360) % 360) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const epsilon = (23.439 - 0.0000004 * n) * rad;
  const decl = Math.asin(Math.sin(epsilon) * Math.sin(lambda));
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const subsolarLng = -15 * (utcHours - 12);
  const tanDecl = Math.tan(decl) || 1e-6;
  const points = [];
  for (let lng = -180; lng <= 180; lng += 2) {
    const hourAngle = (lng - subsolarLng) * rad;
    const lat = Math.atan(-Math.cos(hourAngle) / tanDecl) / rad;
    points.push([lng, Math.max(-89.9, Math.min(89.9, lat))]);
  }
  const darkPoleLat = decl > 0 ? -90 : 90;
  points.push([180, darkPoleLat], [-180, darkPoleLat], points[0]);
  return {
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [points] },
    properties: {},
  };
}

function addSunLayer(map, mode) {
  removeSunLayer(map);
  if (!mode || mode === 'noon') return;
  map.addSource(SUN_SOURCE_ID, { type: 'geojson', data: nightPolygon() });
  map.addLayer({
    id: SUN_LAYER_ID,
    type: 'fill',
    source: SUN_SOURCE_ID,
    paint: {
      'fill-color': '#0b1020',
      'fill-opacity': mode === 'currentBright' ? 0.16 : 0.34,
    },
  });
}

// Map-tile name localization: international (English where available) vs.
// national (local names). Best-effort rewrite of the basemap's symbol layers.
function applyTileNames(map, mode) {
  if (!mode || mode === 'auto') return;
  const layers = map.getStyle()?.layers || [];
  for (const layer of layers) {
    if (layer.type !== 'symbol') continue;
    let current;
    try { current = map.getLayoutProperty(layer.id, 'text-field'); } catch { continue; }
    if (!current || !JSON.stringify(current).includes('name')) continue;
    try {
      map.setLayoutProperty(layer.id, 'text-field', mode === 'national'
        ? ['coalesce', ['get', 'name'], ['get', 'name_en']]
        : ['coalesce', ['get', 'name_en'], ['get', 'name']]);
    } catch { /* read-only style layer */ }
  }
}

function addClusterLayers(map, data) {
  removeClusterLayers(map);
  map.addSource(CLUSTER_SOURCE_ID, {
    type: 'geojson',
    data,
    cluster: true,
    clusterMaxZoom: 12,
    clusterRadius: 48,
  });
  map.addLayer({
    id: CLUSTER_LAYER_ID,
    type: 'circle',
    source: CLUSTER_SOURCE_ID,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': [
        'step',
        ['get', 'point_count'],
        '#2563eb',
        100,
        '#0f766e',
        500,
        '#7c3aed',
      ],
      'circle-radius': [
        'step',
        ['get', 'point_count'],
        18,
        100,
        24,
        500,
        31,
      ],
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  });
  map.addLayer({
    id: CLUSTER_COUNT_LAYER_ID,
    type: 'symbol',
    source: CLUSTER_SOURCE_ID,
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
      'text-size': 12,
    },
    paint: {
      'text-color': '#ffffff',
    },
  });
  map.addLayer({
    id: POINT_LAYER_ID,
    type: 'circle',
    source: CLUSTER_SOURCE_ID,
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': ['coalesce', ['get', 'color'], '#2563eb'],
      'circle-radius': ['/', ['coalesce', ['get', 'size'], 14], 2],
      'circle-stroke-width': 2,
      'circle-stroke-color': '#ffffff',
    },
  });
}

function addHeatLayer(map, data, {
  radius = 34,
  opacity = 0.45,
  amplification = 3,
  autoRadius = true,
  fixedRadius = 42,
  gradient = 'red-yellow-white',
} = {}) {
  removeHeatLayer(map);
  const colors = heatGradientStops(gradient);
  const resolvedRadius = autoRadius
    ? ['interpolate', ['linear'], ['zoom'], 0, Math.max(8, radius * 0.4), 9, radius]
    : fixedRadius;
  map.addSource(HEAT_SOURCE_ID, {
    type: 'geojson',
    data,
  });
  map.addLayer({
    id: HEAT_LAYER_ID,
    type: 'heatmap',
    source: HEAT_SOURCE_ID,
    maxzoom: 12,
    paint: {
      'heatmap-weight': 1,
      'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 0.4 + amplification * 0.1, 9, 1 + amplification * 0.2],
      'heatmap-radius': resolvedRadius,
      'heatmap-opacity': opacity,
      'heatmap-color': [
        'interpolate',
        ['linear'],
        ['heatmap-density'],
        0,
        colors[0],
        0.25,
        colors[1],
        0.55,
        colors[2],
        0.8,
        colors[3],
        1,
        colors[4],
      ],
    },
  });
}

function heatGradientStops(gradient) {
  if (gradient === 'blue-green-red') return ['rgba(37,99,235,0)', '#2563eb', '#0f766e', '#facc15', '#b91c1c'];
  if (gradient === 'purple-gold') return ['rgba(88,28,135,0)', '#6d28d9', '#a855f7', '#f59e0b', '#fef3c7'];
  return ['rgba(127,29,29,0)', '#7f1d1d', '#dc2626', '#facc15', '#fff7ed'];
}

// Native VirtualGlobe connection options: pattern (Line / Arrows / Arrows 2 /
// Blobs) and width (Small / Medium / Large).
const CONNECTION_WIDTHS = { small: 1, medium: 1.6, large: 2.8 };

function addConnectionLayer(map, data, options = {}) {
  removeConnectionLayer(map);
  map.addSource(CONNECTION_SOURCE_ID, {
    type: 'geojson',
    data,
  });
  const width = CONNECTION_WIDTHS[options.width] || CONNECTION_WIDTHS.medium;
  const pattern = options.pattern || 'line';
  const color = ['coalesce', ['get', 'color'], '#2563eb'];
  if (pattern === 'blobs') {
    // Round-cap dot dashes read as the native "Blobs" bead chain.
    map.addLayer({
      id: CONNECTION_LAYER_ID,
      type: 'line',
      source: CONNECTION_SOURCE_ID,
      layout: { 'line-cap': 'round' },
      paint: {
        'line-color': color,
        'line-width': width * 2.4,
        'line-opacity': 0.55,
        'line-dasharray': [0, 2.2],
      },
    });
    return;
  }
  map.addLayer({
    id: CONNECTION_LAYER_ID,
    type: 'line',
    source: CONNECTION_SOURCE_ID,
    paint: {
      'line-color': color,
      'line-width': width,
      'line-opacity': pattern === 'line' ? 0.48 : 0.4,
      ...(pattern === 'line' ? { 'line-dasharray': [2, 2] } : {}),
    },
  });
  if (pattern === 'arrows' || pattern === 'arrows2') {
    map.addLayer({
      id: CONNECTION_ARROW_LAYER_ID,
      type: 'symbol',
      source: CONNECTION_SOURCE_ID,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': pattern === 'arrows' ? 90 : 45,
        'text-field': pattern === 'arrows' ? '►' : '➤',
        'text-size': Math.round(9 + width * 2.5),
        'text-keep-upright': false,
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': color,
        'text-opacity': 0.85,
      },
    });
  }
  if (options.animate && pattern !== 'blobs') startConnectionAnimation(map);
}

export function Map({
  center = [0, 20],
  zoom = 1.5,
  bounds = null,
  markers = [],
  onClick,
  className = '',
  interactive = true,
  projection,
  showControls = true,
  showMarkers = true,
  heatmap = null,
  connections = [],
  connectionOptions = null,
  sunMode = 'noon',
  tileNames = 'auto',
  mapType = 'standard',
  displayCurrentLocation = false,
  emptyMessage = '',
}) {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const [preferences, setPreferences] = useState(DEFAULT_MAP_PREFERENCES);
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRefs = useRef([]);
  const navControlRef = useRef(null);
  const isMobileRef = useRef(isMobile);
  const [ready, setReady] = useState(false);
  // 'ok' · 'failed' (the remote basemap could not be reached) · 'unavailable'
  // (the map engine itself never started, e.g. no WebGL context).
  const [basemapStatus, setBasemapStatus] = useState('ok');
  // Bumped by the retry button so the style effect re-attempts the same style.
  const [basemapAttempt, setBasemapAttempt] = useState(0);
  const basemapWatchRef = useRef({
    styleLoaded: false,
    fallbackActive: false,
    tileOk: false,
    tileErrors: [],
    graceTimer: null,
    styleTimer: null,
  });
  // A dark basemap is forced when an active heat map requests "always dark".
  const forceDarkBasemap = Boolean(heatmap?.enabled && heatmap?.darkHeatMap);
  const styleKey = useMemo(
    () => styleKeyFor(theme, preferences, mapType, forceDarkBasemap),
    [theme, preferences, mapType, forceDarkBasemap]
  );
  const styleUrl = useMemo(() => resolveStyle(styleKey), [styleKey]);
  // Identity of the current basemap attempt. The layer effects below re-add
  // their sources whenever the style is rebuilt; a retry rebuilds it without
  // changing the style key, so the attempt counter rides along.
  const styleGeneration = `${styleKey}#${basemapAttempt}`;
  const useSourceClustering = showMarkers && preferences.markerClustering && markers.length >= 60 && !markers.some((marker) => marker.draggable);
  const markerData = useMemo(() => geojsonForMarkers(markers), [markers]);
  const connectionData = useMemo(() => geojsonForConnections(connections), [connections]);

  useEffect(() => {
    let mounted = true;
    getMapPreferences().then((prefs) => {
      if (mounted) setPreferences(prefs);
    });
    const onChanged = (event) => setPreferences(event.detail || DEFAULT_MAP_PREFERENCES);
    window.addEventListener(MAP_PREFERENCES_EVENT, onChanged);
    return () => {
      mounted = false;
      window.removeEventListener(MAP_PREFERENCES_EVENT, onChanged);
    };
  }, []);

  const updatePreference = useCallback(async (patch) => {
    const saved = await saveMapPreferences(patch);
    setPreferences(saved);
  }, []);

  // Report a dead basemap. A style that never loaded leaves MapLibre with
  // nothing to draw, so a local empty style is swapped in: `load` then fires,
  // and the markers, clusters, heat and connection layers are still added — on
  // a blank backdrop instead of vanishing with the basemap. A tile-only failure
  // keeps its style (background colour, and any layer that did arrive), so
  // there is nothing to replace.
  const failBasemap = useCallback((reason) => {
    const watch = basemapWatchRef.current;
    if (watch.fallbackActive) return;
    watch.fallbackActive = true;
    if (watch.graceTimer) { clearTimeout(watch.graceTimer); watch.graceTimer = null; }
    if (watch.styleTimer) { clearTimeout(watch.styleTimer); watch.styleTimer = null; }
    setBasemapStatus('failed');
    if (reason !== 'style') return;
    const map = mapRef.current;
    if (!map) return;
    try { map.setStyle(offlineFallbackStyle()); } catch { /* map already torn down */ }
  }, []);

  // Start (or restart) failure detection for a fresh attempt at the remote
  // style: on mount, on every basemap swap, and on retry.
  const beginBasemapAttempt = useCallback(() => {
    const watch = basemapWatchRef.current;
    if (watch.graceTimer) clearTimeout(watch.graceTimer);
    if (watch.styleTimer) clearTimeout(watch.styleTimer);
    watch.styleLoaded = false;
    watch.fallbackActive = false;
    watch.tileOk = false;
    watch.tileErrors = [];
    watch.graceTimer = null;
    // A style request that never settles (captive portal, stalled proxy) emits
    // no error event at all, so the "no style ever arrived" case is timed out
    // explicitly rather than waited on forever.
    watch.styleTimer = setTimeout(() => {
      watch.styleTimer = null;
      if (!watch.styleLoaded) failBasemap('style');
    }, BASEMAP_STYLE_TIMEOUT_MS);
    setBasemapStatus((current) => (current === 'unavailable' ? current : 'ok'));
  }, [failBasemap]);

  const retryBasemap = useCallback(() => {
    setBasemapAttempt((attempt) => attempt + 1);
  }, []);

  // Initialize map once.
  useEffect(() => {
    if (!containerRef.current) return;
    ensureRtlTextPlugin();
    beginBasemapAttempt();
    let map;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: styleUrl,
        center,
        zoom,
        interactive,
        renderWorldCopies: !projection,
      });
    } catch {
      // No WebGL context, or the container disappeared mid-construction. There
      // is no map object to listen to, so report it straight away.
      const watch = basemapWatchRef.current;
      if (watch.styleTimer) { clearTimeout(watch.styleTimer); watch.styleTimer = null; }
      setBasemapStatus('unavailable');
      return;
    }
    mapRef.current = map;

    // MapLibre routes every failed request through `error`. Source and tile
    // failures carry the id of the source that failed; a style, sprite or
    // glyph failure does not — that is the only discriminator the event gives.
    const onMapError = (event) => {
      const watch = basemapWatchRef.current;
      if (watch.fallbackActive) return;
      const sourceId = event?.sourceId;
      if (sourceId && APP_SOURCE_IDS.has(sourceId)) return;
      if (!sourceId) {
        // Sprites and glyphs also fail this way, but only ever after the style
        // has loaded (MapLibre fires `style.load` synchronously at the end of
        // parsing, before any of those requests can settle), so `styleLoaded`
        // already rules them out. The short debounce is for the rest: a failed
        // basemap normally produces two of these back to back — the
        // constructor's own load and the setStyle that follows it — and a
        // swap-in-flight can trail one error from the style being replaced.
        if (watch.styleLoaded || watch.graceTimer) return;
        watch.graceTimer = setTimeout(() => {
          watch.graceTimer = null;
          if (!watch.styleLoaded) failBasemap('style');
        }, BASEMAP_STYLE_GRACE_MS);
        return;
      }
      const now = Date.now();
      watch.tileErrors = watch.tileErrors.filter((at) => now - at <= BASEMAP_TILE_ERROR_WINDOW_MS);
      watch.tileErrors.push(now);
      if (!watch.tileOk && watch.tileErrors.length >= BASEMAP_TILE_ERROR_THRESHOLD) failBasemap('tiles');
    };

    // One basemap tile arriving proves the host is reachable, which retires the
    // tile-error path for this attempt and covers the network coming back.
    const onMapData = (event) => {
      if (event?.dataType !== 'source' || !event.tile) return;
      if (event.sourceId && APP_SOURCE_IDS.has(event.sourceId)) return;
      const watch = basemapWatchRef.current;
      watch.tileOk = true;
      watch.tileErrors = [];
    };

    const onStyleLoad = () => {
      const watch = basemapWatchRef.current;
      // The local fallback style fires this too; only a style that brought
      // layers with it means a real basemap loaded.
      let layerCount = 0;
      try { layerCount = map.getStyle()?.layers?.length || 0; } catch { /* style torn down */ }
      if (watch.fallbackActive || layerCount === 0) return;
      watch.styleLoaded = true;
      if (watch.graceTimer) { clearTimeout(watch.graceTimer); watch.graceTimer = null; }
      if (watch.styleTimer) { clearTimeout(watch.styleTimer); watch.styleTimer = null; }
    };

    map.on('error', onMapError);
    map.on('data', onMapData);
    map.on('style.load', onStyleLoad);
    // Phones put +/- at the bottom-right, within thumb reach and stacked over
    // MapLibre's own attribution, which already lives in that corner. Our
    // chrome is all top-anchored (see the overlay stack in the render), so the
    // corner is theirs alone. Desktop keeps the conventional top-right.
    const navControl = new maplibregl.NavigationControl({ showCompass: !!projection });
    navControlRef.current = navControl;
    map.addControl(navControl, isMobileRef.current ? 'bottom-right' : 'top-right');
    // Globe projection has to be applied after the style has finished parsing;
    // passing it in the constructor (or calling setProjection from 'load')
    // leaves the tile manager in mercator mode and no tiles get requested.
    let projectionTimer = null;
    const applyProjection = () => {
      if (projectionTimer) clearTimeout(projectionTimer);
      projectionTimer = setTimeout(() => {
        if (projection && typeof map.setProjection === 'function') {
          try { map.setProjection(projection); } catch { /* older maplibre */ }
        }
      }, 100);
    };
    map.on('styledata', applyProjection);
    map.on('load', () => setReady(true));

    // The container often measures 0 while Suspense is still resolving the
    // lazy route, so the canvas gets stuck at its initial size. Watch the
    // container and resize the map whenever its box changes.
    const resizeObserver = new ResizeObserver(() => {
      try { map.resize(); } catch { /* map gone */ }
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      if (projectionTimer) clearTimeout(projectionTimer);
      const watch = basemapWatchRef.current;
      if (watch.graceTimer) { clearTimeout(watch.graceTimer); watch.graceTimer = null; }
      if (watch.styleTimer) { clearTimeout(watch.styleTimer); watch.styleTimer = null; }
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-place the +/- NavigationControl when the layout crosses the mobile
  // breakpoint so it stays out of the control bar's way (bottom on mobile).
  useEffect(() => {
    isMobileRef.current = isMobile;
    const map = mapRef.current;
    const navControl = navControlRef.current;
    if (!map || !navControl) return;
    try { map.removeControl(navControl); } catch { /* not added yet */ }
    map.addControl(navControl, isMobile ? 'bottom-right' : 'top-right');
  }, [isMobile]);

  // Swap basemap when the theme/preferences change. setStyle resets the projection,
  // so re-apply it once the new style finishes loading. Also the retry path:
  // `basemapAttempt` re-runs this with the same style so a recovered network
  // (or a corrected proxy) gets a second chance at the very same URL.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    beginBasemapAttempt();
    map.setStyle(styleUrl);
    if (projection && typeof map.setProjection === 'function') {
      const reapply = () => { try { map.setProjection(projection); } catch { /* ignore */ } };
      map.once('styledata', reapply);
    }
  }, [styleUrl, projection, basemapAttempt, beginBasemapAttempt]);

  // A basemap that died while the browser was offline can come back on its own
  // once the connection returns; everything else is the retry button.
  useEffect(() => {
    if (basemapStatus !== 'failed' || typeof window === 'undefined') return undefined;
    window.addEventListener('online', retryBasemap);
    return () => window.removeEventListener('online', retryBasemap);
  }, [basemapStatus, retryBasemap]);

  // Forward clicks.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onClick) return;
    const handler = (e) => onClick({ lng: e.lngLat.lng, lat: e.lngLat.lat });
    map.on('click', handler);
    return () => map.off('click', handler);
  }, [onClick]);

  // Dense marker sets use MapLibre's GeoJSON source clustering so pan/zoom
  // stays smooth and cluster expansion is handled by the map engine.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;

    let cancelled = false;
    let popup = null;

    const onClusterClick = async (event) => {
      const features = map.queryRenderedFeatures(event.point, { layers: [CLUSTER_LAYER_ID] });
      const clusterId = features[0]?.properties?.cluster_id;
      const source = map.getSource(CLUSTER_SOURCE_ID);
      if (clusterId == null || !source?.getClusterExpansionZoom) return;
      const result = source.getClusterExpansionZoom(clusterId);
      const nextZoom = typeof result?.then === 'function' ? await result : result;
      map.easeTo({ center: features[0].geometry.coordinates, zoom: Math.min(nextZoom, 16), duration: 350 });
    };

    const onPointClick = (event) => {
      const feature = event.features?.[0];
      const marker = markers[Number(feature?.properties?.markerIndex)];
      if (!marker) return;
      if (marker.onClick) {
        marker.onClick(marker);
        return;
      }
      if (marker.popup) {
        popup?.remove();
        popup = new maplibregl.Popup({ offset: 14 })
          .setLngLat(feature.geometry.coordinates)
          .setText(marker.popup)
          .addTo(map);
      }
    };

    const onMouseEnter = () => { map.getCanvas().style.cursor = 'pointer'; };
    const onMouseLeave = () => { map.getCanvas().style.cursor = ''; };

    const bindLayerEvents = () => {
      map.on('click', CLUSTER_LAYER_ID, onClusterClick);
      map.on('click', POINT_LAYER_ID, onPointClick);
      map.on('mouseenter', CLUSTER_LAYER_ID, onMouseEnter);
      map.on('mouseleave', CLUSTER_LAYER_ID, onMouseLeave);
      map.on('mouseenter', POINT_LAYER_ID, onMouseEnter);
      map.on('mouseleave', POINT_LAYER_ID, onMouseLeave);
    };

    const unbindLayerEvents = () => {
      try { map.off('click', CLUSTER_LAYER_ID, onClusterClick); } catch { /* layer gone */ }
      try { map.off('click', POINT_LAYER_ID, onPointClick); } catch { /* layer gone */ }
      try { map.off('mouseenter', CLUSTER_LAYER_ID, onMouseEnter); } catch { /* layer gone */ }
      try { map.off('mouseleave', CLUSTER_LAYER_ID, onMouseLeave); } catch { /* layer gone */ }
      try { map.off('mouseenter', POINT_LAYER_ID, onMouseEnter); } catch { /* layer gone */ }
      try { map.off('mouseleave', POINT_LAYER_ID, onMouseLeave); } catch { /* layer gone */ }
    };

    const renderSource = () => {
      if (cancelled || !mapRef.current) return;
      if (!map.isStyleLoaded()) {
        map.once('idle', renderSource);
        return;
      }
      unbindLayerEvents();
      try { removeClusterLayers(map); } catch { /* style reset */ }
      if (!useSourceClustering) return;
      addClusterLayers(map, markerData);
      bindLayerEvents();
    };

    renderSource();

    return () => {
      cancelled = true;
      popup?.remove();
      unbindLayerEvents();
      try { removeClusterLayers(map); } catch { /* map removed */ }
    };
  }, [markers, markerData, ready, styleGeneration, useSourceClustering]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let cancelled = false;
    const renderHeat = () => {
      if (cancelled || !mapRef.current) return;
      if (!map.isStyleLoaded()) {
        map.once('idle', renderHeat);
        return;
      }
      try { removeHeatLayer(map); } catch { /* style reset */ }
      if (heatmap?.enabled && markers.length > 0) {
        addHeatLayer(map, markerData, heatmap);
      }
    };
    renderHeat();
    return () => {
      cancelled = true;
      try { removeHeatLayer(map); } catch { /* map removed */ }
    };
  }, [heatmap, markerData, markers.length, ready, styleGeneration]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let cancelled = false;
    const renderConnections = () => {
      if (cancelled || !mapRef.current) return;
      if (!map.isStyleLoaded()) {
        map.once('idle', renderConnections);
        return;
      }
      try { removeConnectionLayer(map); } catch { /* style reset */ }
      if (connections.length > 0) addConnectionLayer(map, connectionData, connectionOptions || {});
    };
    renderConnections();
    return () => {
      cancelled = true;
      try { removeConnectionLayer(map); } catch { /* map removed */ }
    };
  }, [connectionData, connections.length, connectionOptions, ready, styleGeneration]);

  // Sun simulation (night-side shading) + tile-name localization.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let cancelled = false;
    const apply = () => {
      if (cancelled || !mapRef.current) return;
      if (!map.isStyleLoaded()) {
        map.once('idle', apply);
        return;
      }
      try { addSunLayer(map, sunMode); } catch { /* style reset */ }
      try { applyTileNames(map, tileNames); } catch { /* style reset */ }
    };
    apply();
    return () => {
      cancelled = true;
      try { removeSunLayer(map); } catch { /* map removed */ }
    };
  }, [sunMode, tileNames, ready, styleGeneration]);

  // "Display current location" — drop a you-are-here marker via the Geolocation
  // API. Permission denial / unavailable geolocation degrades silently.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return undefined;
    let marker = null;
    const clearMarker = () => { if (marker) { marker.remove(); marker = null; } };
    if (!displayCurrentLocation || typeof navigator === 'undefined' || !navigator.geolocation) {
      return clearMarker;
    }
    let cancelled = false;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (cancelled || !mapRef.current) return;
        const { longitude, latitude } = position.coords || {};
        if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return;
        const el = document.createElement('div');
        el.setAttribute('aria-label', 'Your current location');
        el.title = 'You are here';
        el.style.cssText =
          'width:16px;height:16px;border-radius:50%;background:#2563eb;border:3px solid #ffffff;box-shadow:0 0 0 4px rgba(37,99,235,0.35),0 1px 3px rgba(0,0,0,0.5);';
        marker = new maplibregl.Marker({ element: el })
          .setLngLat([longitude, latitude])
          .setPopup(new maplibregl.Popup({ offset: 14 }).setText('You are here'))
          .addTo(map);
      },
      () => { /* permission denied or position unavailable — no marker */ },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    );
    return () => { cancelled = true; clearMarker(); };
  }, [displayCurrentLocation, ready]);

  // Render markers. Rebuilt from scratch whenever the prop changes — fine for
  // the scales we deal with (hundreds of places max).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    for (const m of markerRefs.current) m.remove();
    markerRefs.current = [];
    if (useSourceClustering || !showMarkers) return;
    for (const m of markers) {
      if (typeof m.lng !== 'number' || typeof m.lat !== 'number') continue;
      const el = document.createElement('div');
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', m.popup || 'Map marker');
      el.title = m.popup || '';
      const color = m.color || 'hsl(var(--primary))';
      const size = Number.isFinite(m.size) ? m.size : 14;
      el.style.cssText =
        `width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 1px 3px rgba(0,0,0,0.5);cursor:pointer;`;
      let marker = null;
      const activate = (ev) => {
        ev.stopPropagation();
        if (m.onClick) m.onClick(m);
        else marker?.togglePopup();
      };
      el.addEventListener('click', activate);
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') activate(ev);
      });
      marker = new maplibregl.Marker({ element: el, draggable: !!m.draggable })
        .setLngLat([m.lng, m.lat])
        .addTo(map);
      if (m.popup) marker.setPopup(new maplibregl.Popup({ offset: 14 }).setText(m.popup));
      if (m.draggable && m.onDragEnd) {
        marker.on('dragend', () => {
          const p = marker.getLngLat();
          m.onDragEnd({ lng: p.lng, lat: p.lat });
        });
      }
      markerRefs.current.push(marker);
    }
  }, [markers, ready, showMarkers, useSourceClustering]);

  // A valid bounds is [[minLng,minLat],[maxLng,maxLat]] with finite numbers.
  const validBounds = useMemo(() => {
    if (!Array.isArray(bounds) || bounds.length !== 2) return null;
    const [sw, ne] = bounds;
    if (!Array.isArray(sw) || !Array.isArray(ne)) return null;
    const nums = [sw[0], sw[1], ne[0], ne[1]];
    if (!nums.every((n) => Number.isFinite(n))) return null;
    return [[sw[0], sw[1]], [ne[0], ne[1]]];
  }, [bounds]);
  // Stable key so the framing effect only re-runs when the box actually moves,
  // not when the parent hands us a fresh array with identical numbers.
  const boundsKey = validBounds ? validBounds.flat().join(',') : '';

  // Frame the marker bounding box when we have one, otherwise fall back to the
  // explicit world/center view. `animate` picks jump (load) vs ease (reset).
  const frameView = useCallback((animate) => {
    const map = mapRef.current;
    if (!map) return;
    if (validBounds) {
      map.fitBounds(validBounds, { padding: 48, maxZoom: 9, duration: animate ? 350 : 0 });
      return;
    }
    if (animate) map.easeTo({ center, zoom, duration: 350 });
    else map.jumpTo({ center, zoom });
  // validBounds tracks boundsKey; center is a stable [lng,lat] tuple from props.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundsKey, center[0], center[1], zoom]);

  // Apply the initial / updated view when inputs change.
  useEffect(() => {
    if (!ready) return;
    frameView(false);
  }, [frameView, ready]);

  const resetView = () => {
    frameView(true);
  };

  const recenterNearMarker = () => {
    const map = mapRef.current;
    if (!map || markers.length === 0) return;
    const current = map.getCenter();
    const nearest = markers
      .filter((marker) => typeof marker.lng === 'number' && typeof marker.lat === 'number')
      .reduce((best, marker) => {
        const score = distanceSq(marker, { lng: current.lng, lat: current.lat });
        return !best || score < best.score ? { marker, score } : best;
      }, null)?.marker;
    if (nearest) {
      map.easeTo({
        center: [nearest.lng, nearest.lat],
        zoom: Math.max(map.getZoom() || zoom, Math.min(Number(preferences.defaultZoom) || zoom, 10)),
        duration: 350,
      });
    }
  };

  return (
    <div className={cn('relative h-full w-full', className)}>
      {/* `h-full w-full`, NOT `absolute inset-0`. MapLibre puts its own
          `.maplibregl-map { position: relative }` on this element, and that
          stylesheet is imported after Tailwind's — same specificity, later
          source order, so it wins. The element stopped being absolutely
          positioned, `inset-0` no longer sized it, and the map collapsed to
          0px tall at every viewport while its canvas kept a stale buffer.
          Sizing from the parent's height sidesteps the fight entirely. */}
      <div ref={containerRef} className="h-full w-full" />
      {emptyMessage && markers.length === 0 ? (
        <div className="pointer-events-none absolute inset-x-4 top-1/2 z-10 mx-auto max-w-md -translate-y-1/2 rounded-md border border-border bg-card/95 p-4 text-center text-sm text-muted-foreground shadow-lg backdrop-blur">
          {emptyMessage}
        </div>
      ) : null}
      {/* One top-anchored stack for everything this component floats over the
          canvas, on every viewport. MapLibre owns the bottom-right corner —
          its attribution lives there permanently (a licence requirement, so it
          must not be covered) and the +/- cluster joins it on phones. The
          control bar used to dock to `bottom-3` on phones with `inset-x`, i.e.
          exactly on top of both. Keeping our chrome at the top and theirs at
          the bottom means the two can never meet. */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-col items-stretch gap-2 wide:end-auto wide:max-w-[calc(100%-8rem)]">
        {showControls ? (
          <div
            // Wraps rather than scrolling sideways. Scrolling saved a row of
            // map height, but it left the last control sliced down the middle
            // at the edge of the bar — and a label cut mid-word reads as a
            // broken layout, not as an invitation to swipe. Every control is
            // one height (40px on touch, 32px on desktop) so a wrapped row
            // lines up with the first instead of looking like a spill.
            className="pointer-events-auto flex w-full flex-wrap items-center gap-2 rounded-md border border-border bg-card/95 px-2.5 py-2 text-xs shadow-lg backdrop-blur wide:w-auto"
            onClick={(event) => event.stopPropagation()}
          >
            <label className="sr-only" htmlFor="map-basemap">{t('map.controls.basemap', { defaultValue: 'Basemap' })}</label>
            <select
              id="map-basemap"
              value={preferences.basemap}
              onChange={(event) => updatePreference({ basemap: event.target.value })}
              className="h-10 shrink-0 rounded-md border border-input bg-secondary px-2 text-xs text-foreground fine:h-8"
              title={t('map.controls.basemapHint', { defaultValue: 'Basemap style' })}
            >
              <option value="auto">{t('map.controls.basemapAuto', { defaultValue: 'Auto' })}</option>
              <option value="positron">{t('map.controls.basemapLight', { defaultValue: 'Light' })}</option>
              <option value="voyager">{t('map.controls.basemapVoyager', { defaultValue: 'Voyager' })}</option>
              <option value="dark">{t('map.controls.basemapDark', { defaultValue: 'Dark' })}</option>
            </select>
            <label className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-input bg-secondary px-2 text-foreground fine:h-8" title={t('map.controls.labelsHint', { defaultValue: 'Toggle map labels' })}>
              <input
                type="checkbox"
                checked={preferences.showLabels}
                onChange={(event) => updatePreference({ showLabels: event.target.checked })}
              />
              {t('map.controls.labels', { defaultValue: 'Labels' })}
            </label>
            {markers.length >= 60 ? (
              <label className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border border-input bg-secondary px-2 text-foreground fine:h-8" title={t('map.controls.clusterHint', { defaultValue: 'Cluster nearby markers' })}>
                <input
                  type="checkbox"
                  checked={preferences.markerClustering}
                  onChange={(event) => updatePreference({ markerClustering: event.target.checked })}
                />
                {t('map.controls.cluster', { defaultValue: 'Cluster' })}
              </label>
            ) : null}
            <Button
              variant="secondary"
              onClick={resetView}
              className="h-10 shrink-0 px-2 py-0 fine:h-8"
              title={t('map.controls.resetHint', { defaultValue: 'Reset zoom and center' })}
            >
              {t('map.controls.reset', { defaultValue: 'Reset' })}
            </Button>
            <Button
              variant="secondary"
              onClick={recenterNearMarker}
              disabled={markers.length === 0}
              className="h-10 shrink-0 px-2 py-0 fine:h-8"
              title={t('map.controls.nearCenterHint', { defaultValue: 'Recenter to the marker nearest the current map center' })}
            >
              {t('map.controls.nearCenter', { defaultValue: 'Near center' })}
            </Button>
          </div>
        ) : null}
        {basemapStatus !== 'ok' ? (
          // Never swallows pointer events: the markers, clusters and connection
          // lines underneath are what still works without a basemap, so they
          // stay visible and clickable.
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none flex max-w-md flex-wrap items-center justify-center gap-2 rounded-md border border-border bg-card/95 px-3 py-2 text-center text-xs text-muted-foreground shadow-lg backdrop-blur"
          >
            <span>
              {basemapStatus === 'unavailable'
                ? t('map.basemapError.unavailable', { defaultValue: 'The map could not load in this browser. Reload the page to try again.' })
                : t('map.basemapError.message', { defaultValue: 'Background map could not load — you may be offline, or the tile service is unreachable. Places are still plotted in their correct positions.' })}
            </span>
            {basemapStatus === 'failed' ? (
              <Button
                variant="secondary"
                onClick={retryBasemap}
                className="pointer-events-auto h-10 px-2 py-0 fine:h-8"
                title={t('map.basemapError.retryHint', { defaultValue: 'Try loading the background map again' })}
              >
                {t('map.basemapError.retry', { defaultValue: 'Retry' })}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default Map;
