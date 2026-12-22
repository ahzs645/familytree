import { describe, expect, it } from 'vitest';
import { arrowImage } from './arrowImage.js';
import { basemapKey, basemapStyle } from './basemap.js';
import { nightSide } from './nightSide.js';
import { groupColors, groupPins, isOneSpot } from './pinGroups.js';

const pin = (key, lng, lat, color = '#000000') => ({ key, lng, lat, color });
/** Ten pixels to the degree, as the only thing grouping asks of a map. */
const mapAt = (lng, lat) => ({
  getCenter: () => ({ lng, lat }),
  project: ([x, y]) => ({ x: 500 + (x - lng) * 10, y: 300 - (y - lat) * 10 }),
});
const VIEW = { width: 1000, height: 600 };

describe('groupPins', () => {
  const keys = (groups) => groups.map((group) => group.items.map((item) => item.key).sort()).sort();

  it('never loses a pin that is in view', () => {
    const pins = Array.from({ length: 200 }, (_, i) => pin(`p${i}`, ((i * 37) % 90) - 45, ((i * 17) % 50) - 25));
    const groups = groupPins(pins, { map: mapAt(0, 0), viewport: VIEW, radius: 40 });
    expect(groups.flatMap((group) => group.items)).toHaveLength(200);
  });

  it('keeps groups further apart than what joins them', () => {
    const map = mapAt(0, 0);
    const pins = Array.from({ length: 60 }, (_, i) => pin(`p${i}`, i * 0.7 - 20, 0));
    const groups = groupPins(pins, { map, viewport: VIEW, radius: 40 });
    const xs = groups.map((group) => map.project([group.lng, group.lat]).x).sort((a, b) => a - b);
    xs.slice(1).forEach((x, i) => expect(x - xs[i]).toBeGreaterThan(40));
  });

  it('sees a pin across the date line', () => {
    const groups = groupPins([pin('fiji', 178, 0), pin('samoa', -172, 0)], { map: mapAt(179, 0), viewport: VIEW, radius: 1 });
    expect(keys(groups)).toEqual([['fiji'], ['samoa']]);
  });

  it('tells one spot from near ones, and counts colours', () => {
    expect(isOneSpot({ items: [pin('a', 1, 1), pin('b', 1, 1)] })).toBe(true);
    expect(isOneSpot({ items: [pin('a', 1, 1), pin('b', 1.01, 1)] })).toBe(false);
    expect(groupColors({ items: [pin('a', 1, 1, 'red'), pin('b', 1, 1, 'blue'), pin('c', 1, 1, 'blue')] })).toEqual([['blue', 2], ['red', 1]]);
  });
});

describe('basemapKey', () => {
  const preferences = { basemap: 'auto', showLabels: true };

  it('follows the theme unless the person or the page chose', () => {
    expect(basemapKey({ theme: 'light', preferences })).toBe('positron:labels');
    expect(basemapKey({ theme: 'dark', preferences })).toBe('dark:labels');
    expect(basemapKey({ theme: 'dark', preferences: { basemap: 'voyager', showLabels: false } })).toBe('voyager:plain');
    expect(basemapKey({ theme: 'light', preferences, forceDark: true })).toBe('dark:labels');
    expect(basemapKey({ theme: 'light', preferences, mapType: 'satellite', forceDark: true })).toBe('satellite');
  });

  it('makes a new address for every attempt', () => {
    expect(basemapStyle('dark:plain')).toContain('dark-matter-nolabels');
    expect(basemapStyle('dark:plain', 1)).not.toBe(basemapStyle('dark:plain'));
  });
});

describe('nightSide', () => {
  /** Whether the sun is down at a longitude and latitude: above or below the line there. */
  const isNight = (date, lng, lat) => {
    const ring = nightSide(date).features[0].geometry.coordinates[0];
    const line = ring.find(([x]) => x === lng)[1];
    const darkNorth = ring.at(-2)[1] > 0;
    return darkNorth ? lat > line : lat < line;
  };

  it('has noon and midnight in the right places', () => {
    const noon = new Date('2024-03-25T12:00:00Z');
    expect(isNight(noon, 0, 0)).toBe(false);
    expect(isNight(noon, 180, 0)).toBe(true);
  });

  it('leaves the pole dark in winter and light in summer', () => {
    expect(isNight(new Date('2024-12-21T12:00:00Z'), 0, 85)).toBe(true);
    expect(isNight(new Date('2024-06-21T00:00:00Z'), 0, 85)).toBe(false);
  });
});

describe('arrowImage', () => {
  it('is solid in the middle, empty in the corners, and notched at the back when asked', () => {
    const inside = ({ data, width }, x, y) => data[(y * width + x) * 4 + 3] >= 192;
    const [plain, notched] = [arrowImage(false), arrowImage(true)];
    expect(inside(plain, 16, 16)).toBe(true);
    expect(inside(plain, 0, 0)).toBe(false);
    expect(inside(plain, 9, 16)).toBe(true);
    expect(inside(notched, 9, 16)).toBe(false);
  });
});
