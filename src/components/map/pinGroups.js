/**
 * Pins that would lie on top of each other, drawn as one.
 *
 * Every event at a place has the same coordinate, so without this only the last
 * of them could be seen or pressed. `radius` is how close, in pixels, pins have
 * to be to share a group.
 */
import { distanceKm } from '@pgmaps/geo-toolkit/calculations/geo';
import { clusterScreenPoints } from '@pgmaps/geo-toolkit/map/screen-point-clusters';

/** A little less than a quarter of the way round the earth: beyond this a point is behind a globe's edge. */
const HORIZON_KM = 8600;
/** Kept past the edge of the view, so pins do not pop in while the map is dragged. */
const MARGIN = 240;
/** Closer than this (about 10 m), zooming in does not separate two pins. */
const SAME_SPOT = 0.0001;

export function groupPins(pins, { map, viewport, radius, globe }) {
  if (!map || radius == null) return pins.map((pin) => group([pin], pin.lng, pin.lat));
  const center = map.getCenter();
  // The copy of the world nearest to the middle, as MapLibre places its markers.
  const project = ([lng, lat]) => map.project([lng + 360 * Math.round((center.lng - lng) / 360), lat]);
  const clusters = clusterScreenPoints(pins, {
    getId: (pin) => pin.key,
    getCoordinates: (pin) => [pin.lng, pin.lat],
    radius,
    padding: MARGIN,
    viewport,
    project: (point) => (globe && distanceKm([center.lng, center.lat], point) > HORIZON_KM ? { x: NaN, y: NaN } : project(point)),
  });
  return mergeTouching(clusters.map(({ items, longitude, latitude }) => group(items, longitude, latitude)), project, radius);
}

/** A group moves towards what joins it, and can end up on a neighbour: those become one. */
function mergeTouching(groups, project, radius) {
  const placed = [];
  for (const next of [...groups].sort((a, b) => b.items.length - a.items.length)) {
    const at = project([next.lng, next.lat]);
    const near = placed.find(({ at: other }) => Math.hypot(at.x - other.x, at.y - other.y) <= radius);
    if (near) near.items.push(...next.items);
    else placed.push({ ...next, items: [...next.items], at });
  }
  return placed.map(({ at: _at, ...rest }) => rest);
}

function group(items, lng, lat) {
  return { key: items[0].key, items, lng, lat };
}

export function isOneSpot({ items }) {
  const [first] = items;
  return items.every((item) => Math.abs(item.lng - first.lng) < SAME_SPOT && Math.abs(item.lat - first.lat) < SAME_SPOT);
}

/** How many pins of each colour, most first: the ring of a group. */
export function groupColors({ items }) {
  const counts = new Map();
  for (const { color } of items) counts.set(color, (counts.get(color) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/** A group's ring grows with what it holds, slowly. */
export function groupRadius({ items }) {
  return items.length >= 50 ? 22 : items.length >= 10 ? 19 : 16;
}
