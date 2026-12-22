/** What the app draws on a map besides its pins: heat, connecting lines, night, imagery and place names. */
import { useEffect, useMemo, useState } from 'react';
import { greatCircleArc } from '@pgmaps/geo-toolkit/calculations/geo';
import { MapFillLayer } from '@pgmaps/geo-toolkit/map/layers/fill';
import { MapHeatmapLayer } from '@pgmaps/geo-toolkit/map/layers/heatmap';
import { MapLineLayer } from '@pgmaps/geo-toolkit/map/layers/line';
import { useMap } from '@pgmaps/geo-toolkit/map/map-context';
import { retainMapImage } from '@pgmaps/geo-toolkit/map/map-images';
import { registerMapLayerOrder } from '@pgmaps/geo-toolkit/map/map-layer-order';
import { MAP_ACCENT } from '../../lib/visualViewOptions.js';
import { arrowImage } from './arrowImage.js';
import { IMAGERY_SOURCE } from './basemap.js';
import { nightSide } from './nightSide.js';

/** Bottom to top. */
const ORDER = { night: 1, heat: 2, lines: 3, arrows: 4 };

const HEAT_COLORS = {
  'red-yellow-white': ['rgba(127,29,29,0)', '#7f1d1d', '#dc2626', '#facc15', '#fff7ed'],
  'blue-green-red': ['rgba(37,99,235,0)', '#2563eb', '#0f766e', '#facc15', '#b91c1c'],
  'purple-gold': ['rgba(88,28,135,0)', '#6d28d9', '#a855f7', '#f59e0b', '#fef3c7'],
};
const HEAT_STOPS = [0, 0.25, 0.55, 0.8, 1];

export function HeatLayer({ markers, options }) {
  const data = useMemo(() => ({
    type: 'FeatureCollection',
    features: markers.map(({ lng, lat }) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [lng, lat] } })),
  }), [markers]);
  const { radius = 34, opacity = 0.45, amplification = 3, autoRadius = true, fixedRadius = 42, gradient } = options;
  const colorRamp = useMemo(
    () => (HEAT_COLORS[gradient] || HEAT_COLORS['red-yellow-white']).map((color, index) => [HEAT_STOPS[index], color]),
    [gradient],
  );
  const intensityStops = useMemo(() => [[0, 0.4 + amplification * 0.1], [9, 1 + amplification * 0.2]], [amplification]);
  const radiusStops = useMemo(
    () => (autoRadius ? [[0, Math.max(8, radius * 0.4)], [9, radius]] : [[0, fixedRadius]]),
    [autoRadius, radius, fixedRadius],
  );
  return (
    <MapHeatmapLayer
      data={data}
      opacity={opacity}
      colorRamp={colorRamp}
      intensityStops={intensityStops}
      radiusStops={radiusStops}
      layerOrder={ORDER.heat}
    />
  );
}

export function NightLayer({ bright }) {
  const data = useMemo(() => nightSide(), []);
  return <MapFillLayer data={data} fillColor="#0b1020" fillOpacity={bright ? 0.16 : 0.34} lineWidth={0} interactive={false} layerOrder={ORDER.night} />;
}

const LINE_WIDTHS = { small: 1, medium: 1.6, large: 2.8 };
const LINE_COLOR = ['coalesce', ['get', 'color'], MAP_ACCENT];
/** Stepping through these makes the dashes travel along the line. */
const MOVING_DASHES = [[0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0]];

/** Connections as they lie on the earth: the shortest way, which a flat map shows as a curve. */
function connectionLines(connections) {
  return {
    type: 'FeatureCollection',
    features: connections.flatMap(({ id, from, to, color }, index) => {
      if (![from?.lng, from?.lat, to?.lng, to?.lat].every(Number.isFinite)) return [];
      return [{
        type: 'Feature',
        properties: { id: String(id ?? index), color: color || MAP_ACCENT },
        geometry: { type: 'LineString', coordinates: greatCircleArc([from.lng, from.lat], [to.lng, to.lat]) },
      }];
    }),
  };
}

export function ConnectionsLayer({ connections, options }) {
  const data = useMemo(() => connectionLines(connections), [connections]);
  const pattern = options?.pattern || 'line';
  const width = LINE_WIDTHS[options?.width] || LINE_WIDTHS.medium;
  const moving = Boolean(options?.animate) && pattern !== 'blobs';
  const line = pattern === 'blobs'
    ? { width: width * 2.4, opacity: 0.55, dashArray: [0, 2.2], lineCap: 'round' }
    : { width, opacity: pattern === 'line' ? 0.6 : 0.5, dashArray: pattern === 'line' ? [2, 2] : undefined, lineCap: 'butt' };
  const props = { data, color: LINE_COLOR, interactive: false, layerOrder: ORDER.lines, ...line };
  return (
    <>
      {/* The shape of a line's ends is set when it is added. */}
      {moving ? <MovingLines key={line.lineCap} {...props} /> : <MapLineLayer key={line.lineCap} {...props} />}
      {pattern === 'arrows' || pattern === 'arrows2' ? <ArrowsLayer data={data} width={width} notched={pattern === 'arrows2'} /> : null}
    </>
  );
}

function MovingLines(props) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const id = setInterval(() => setStep((value) => (value + 1) % MOVING_DASHES.length), 80);
    return () => clearInterval(id);
  }, []);
  return <MapLineLayer {...props} dashArray={MOVING_DASHES[step]} />;
}

const ARROW_LAYER = 'family-connection-arrows';

/** The direction of each line. Drawn as pictures, so they need no font from the map's host. */
function ArrowsLayer({ data, width, notched }) {
  const { map, isLoaded } = useMap();
  useEffect(() => {
    if (!map || !isLoaded) return undefined;
    const image = arrowImage(notched);
    const releaseImage = retainMapImage(map, image);
    map.addSource(ARROW_LAYER, { type: 'geojson', data });
    map.addLayer({
      id: ARROW_LAYER,
      type: 'symbol',
      source: ARROW_LAYER,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': notched ? 45 : 90,
        'icon-image': image.id,
        'icon-size': 0.55 + width * 0.18,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
      },
      paint: { 'icon-color': LINE_COLOR, 'icon-opacity': 0.9 },
    });
    const releaseOrder = registerMapLayerOrder(map, [ARROW_LAYER], ORDER.arrows);
    return () => {
      releaseOrder();
      try {
        if (map.getLayer(ARROW_LAYER)) map.removeLayer(ARROW_LAYER);
        if (map.getSource(ARROW_LAYER)) map.removeSource(ARROW_LAYER);
      } catch { /* the map is already gone */ }
      releaseImage();
    };
  }, [map, isLoaded, data, width, notched]);
  return null;
}

/** Satellite pictures under the names, borders and roads of the background it is given. */
export function ImageryUnderLabels() {
  const { map, isLoaded } = useMap();
  useEffect(() => {
    if (!map || !isLoaded || map.getSource('imagery')) return undefined;
    const labels = map.getStyle()?.layers?.find((layer) => layer.type === 'symbol');
    // The offline outline has no names; pictures could not be fetched either.
    if (!labels) return undefined;
    map.addSource('imagery', IMAGERY_SOURCE);
    map.addLayer({ id: 'imagery', type: 'raster', source: 'imagery' }, labels.id);
    return () => {
      try {
        if (map.getLayer('imagery')) map.removeLayer('imagery');
        if (map.getSource('imagery')) map.removeSource('imagery');
      } catch { /* the map is already gone */ }
    };
  }, [map, isLoaded]);
  return null;
}

/**
 * Which name the background gives a place: in the app's language ("auto"), in
 * English ("international"), or as it is written there ("national"). A name the
 * map lacks in that language falls back to the next.
 */
export function PlaceNames({ mode, language }) {
  const { map, isLoaded } = useMap();
  useEffect(() => {
    if (!map || !isLoaded) return;
    const wanted = mode === 'national' ? ['name'] : mode === 'international' ? ['name:en', 'name'] : [`name:${language}`, 'name:en', 'name'];
    const field = ['coalesce', ...wanted.map((name) => ['get', name])];
    for (const layer of map.getStyle()?.layers || []) {
      if (layer.type !== 'symbol' || !/"name\b/.test(JSON.stringify(layer.layout?.['text-field'] ?? ''))) continue;
      map.setLayoutProperty(layer.id, 'text-field', field);
    }
  }, [map, isLoaded, mode, language]);
  return null;
}
