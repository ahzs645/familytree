/**
 * The backgrounds a map can have, as MapLibre styles. All of them come from
 * remote hosts except `offlineStyle`, which is drawn from a file of the app.
 */
import { geojsonBasemapStyle } from '@pgmaps/geo-toolkit/map/offline-basemap';
import worldLandUrl from '../../assets/world-land.geojson?url';

const CARTO_STYLES = { positron: 'positron', voyager: 'voyager', dark: 'dark-matter' };

const IMAGERY_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const IMAGERY_CREDIT = 'Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community';

export const IMAGERY_SOURCE = { type: 'raster', tiles: [IMAGERY_TILES], tileSize: 256, maxzoom: 19, attribution: IMAGERY_CREDIT };

/**
 * Which background to draw. The page's map type and a heat map that asks for a
 * dark map come before the background this person prefers.
 */
export function basemapKey({ theme, preferences, mapType = 'standard', forceDark = false }) {
  if (mapType === 'satellite' || mapType === 'hybrid') return mapType;
  const labels = preferences.showLabels ? 'labels' : 'plain';
  if (forceDark || mapType === 'dark') return `dark:${labels}`;
  if (mapType === 'muted') return `positron:${labels}`;
  const preferred = preferences.basemap === 'auto' ? (theme === 'dark' ? 'dark' : 'positron') : preferences.basemap;
  return `${preferred in CARTO_STYLES ? preferred : 'positron'}:${labels}`;
}

/**
 * `attempt` makes the address new, so that trying again after a failure is not
 * taken for the style already asked for.
 */
export function basemapStyle(key, attempt = 0) {
  if (key === 'satellite') {
    return { version: 8, sources: { imagery: IMAGERY_SOURCE }, layers: [{ id: 'imagery', type: 'raster', source: 'imagery' }] };
  }
  // The dark style's pale labels are the ones that read over pictures; the
  // imagery itself is slipped in under them (ImageryUnderLabels).
  const [base, labels] = key === 'hybrid' ? ['dark', 'labels'] : key.split(':');
  const name = `${CARTO_STYLES[base]}${labels === 'plain' ? '-nolabels' : ''}`;
  return `https://basemaps.cartocdn.com/gl/${name}-gl-style/style.json${attempt ? `#${attempt}` : ''}`;
}

/** The outline of the continents, for when nothing can be fetched. */
export function offlineStyle(dark) {
  return geojsonBasemapStyle({
    land: worldLandUrl,
    graticule: 30,
    ...(dark
      ? { water: '#0e1613', landColor: '#26332d', borderColor: '#3b4d44', graticuleColor: 'rgba(148,163,184,0.14)' }
      : { water: '#e6edf0', landColor: '#fbfaf6', borderColor: '#c9cfca', graticuleColor: 'rgba(100,116,139,0.18)' }),
  });
}
