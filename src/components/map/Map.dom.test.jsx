// @vitest-environment jsdom
/** The map's own part: what it makes of MapLibre's events, of many pins, and of the page's options. */
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { forgetMaps, liveMarkers, maplibre, maps } from '../../test/fakeMaplibre.js';

vi.mock('maplibre-gl', async () => (await import('../../test/fakeMaplibre.js')).maplibre);

const MAP_PREFERENCES = {
  provider: 'nominatim',
  defaultZoom: 9,
  batchLimit: 10,
  basemap: 'auto',
  showLabels: true,
  markerClustering: true,
};

vi.mock('../../lib/placeGeocoding.js', () => ({
  DEFAULT_MAP_PREFERENCES: MAP_PREFERENCES,
  MAP_PREFERENCES_EVENT: 'cloudtreeweb:map-preferences-changed',
  getMapPreferences: async () => MAP_PREFERENCES,
  saveMapPreferences: async (patch) => ({ ...MAP_PREFERENCES, ...patch }),
}));

const { LocalizationProvider } = await import('../../contexts/LocalizationContext.jsx');
const { ModalProvider } = await import('../../contexts/ModalContext.jsx');
const { ThemeProvider } = await import('../../contexts/ThemeContext.jsx');
const { Map: MapView } = await import('./Map.jsx');

const FAILURE_TEXT = /could not load/i;

async function renderMap(props = {}) {
  const page = (next) => (
    <ThemeProvider>
      <LocalizationProvider>
        <ModalProvider>
          <MapView {...next} />
        </ModalProvider>
      </LocalizationProvider>
    </ThemeProvider>
  );
  let utils;
  await act(async () => { utils = render(page(props)); });
  return {
    view: within(utils.container),
    map: maps.at(-1),
    update: (next) => act(async () => { utils.rerender(page(next)); }),
  };
}

async function emit(map, type, event) {
  await act(async () => { map.emit(type, event); });
}

async function advance(ms) {
  await act(async () => { vi.advanceTimersByTime(ms); });
}

/** Until the layers drawn on the background are there too. */
async function load(map) {
  await act(async () => { map.load(); });
  await advance(200);
}

beforeEach(() => {
  forgetMaps();
  vi.useFakeTimers();
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Map basemap failure state', () => {
  it('stays silent while the basemap is loading normally', async () => {
    const { view } = await renderMap();
    expect(view.queryByText(FAILURE_TEXT)).toBeNull();
  });

  it('reports a style that never loads, and keeps a drawable style underneath', async () => {
    const { view, map } = await renderMap();
    // A style/sprite/glyph failure carries no sourceId.
    await emit(map, 'error', { error: new Error('Failed to fetch') });

    expect(view.getByText(FAILURE_TEXT)).toBeTruthy();
    // An outline from the app's own files, so nothing else has to be fetched.
    const style = map.setStyleCalls.at(-1);
    expect(style.sources['basemap-land'].data).toMatch(/world-land\.geojson/);
    expect(style.glyphs).toBeUndefined();
  });

  it('does not report a style failure once the style has loaded', async () => {
    const { view, map } = await renderMap();
    await load(map);
    await emit(map, 'error', { error: new Error('glyph 404') });
    await advance(2000);
    expect(view.queryByText(FAILURE_TEXT)).toBeNull();
  });

  it('ignores incidental tile errors', async () => {
    const { view, map } = await renderMap();
    await load(map);
    for (let i = 0; i < 3; i += 1) {
      await emit(map, 'error', { sourceId: 'carto', error: new Error('tile') });
    }
    await advance(2000);
    expect(view.queryByText(FAILURE_TEXT)).toBeNull();
  });

  it('reports a sustained run of tile failures', async () => {
    const { view, map } = await renderMap();
    await load(map);
    for (let i = 0; i < 4; i += 1) {
      await emit(map, 'error', { sourceId: 'carto', error: new Error('tile') });
    }
    expect(view.getByText(FAILURE_TEXT)).toBeTruthy();
  });

  it('treats a tile that did arrive as proof the host is reachable', async () => {
    const { view, map } = await renderMap();
    await load(map);
    await emit(map, 'data', { dataType: 'source', sourceId: 'carto', tile: {} });
    for (let i = 0; i < 8; i += 1) {
      await emit(map, 'error', { sourceId: 'carto', error: new Error('tile') });
    }
    expect(view.queryByText(FAILURE_TEXT)).toBeNull();
  });

  it('ignores errors from the layers this component adds itself', async () => {
    const { view, map } = await renderMap();
    await load(map);
    map.addSource('own', { type: 'geojson' });
    for (let i = 0; i < 8; i += 1) {
      await emit(map, 'error', { sourceId: 'own', error: new Error('geojson') });
    }
    expect(view.queryByText(FAILURE_TEXT)).toBeNull();
  });

  it('reports a style that never arrives at all', async () => {
    const { view } = await renderMap();
    // No error event ever fires when the request simply hangs.
    await advance(13000);
    expect(view.getByText(FAILURE_TEXT)).toBeTruthy();
  });

  it('re-attempts the same basemap from the retry button', async () => {
    const { view, map } = await renderMap();
    await emit(map, 'error', { error: new Error('Failed to fetch') });
    await advance(2000);

    const retry = view.getByRole('button', { name: 'Retry' });
    await act(async () => { fireEvent.click(retry); });

    expect(view.queryByText(FAILURE_TEXT)).toBeNull();
    expect(map.setStyleCalls.at(-1)).toContain('basemaps.cartocdn.com');
  });

  it('asks again for the tiles alone when the style is there', async () => {
    const { view, map } = await renderMap();
    await load(map);
    for (let i = 0; i < 4; i += 1) await emit(map, 'error', { sourceId: 'carto', error: new Error('tile') });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Retry' })); });
    expect(map.refreshed).toEqual(['carto']);
    expect(map.setStyleCalls).toEqual([]);
    expect(view.queryByText(FAILURE_TEXT)).toBeNull();
  });

  it('never blocks the markers it sits over', async () => {
    const { view, map } = await renderMap();
    await emit(map, 'error', { error: new Error('Failed to fetch') });
    await advance(2000);

    expect(view.getByRole('status').closest('.pointer-events-none')).toBeTruthy();
    expect(view.getByRole('button', { name: 'Retry' }).className).toContain('pointer-events-auto');
  });

  it('falls back to a non-retryable message when the map engine cannot start', async () => {
    const construct = vi.spyOn(maplibre, 'Map').mockImplementation(() => {
      throw new Error('WebGL not supported');
    });
    try {
      const { view } = await renderMap();
      expect(view.getByText(FAILURE_TEXT)).toBeTruthy();
      expect(view.queryByRole('button', { name: 'Retry' })).toBeNull();
    } finally {
      construct.mockRestore();
    }
  });
});

/**
 * MapLibre's attribution lives permanently in the bottom-right corner (a
 * licence requirement, so covering it is not a style choice). jsdom computes no
 * layout, so this asserts the class contract that lifts our controls above it.
 */
describe('Map chrome placement', () => {
  it('keeps its controls clear of the attribution', async () => {
    await renderMap({ showControls: true });
    const controls = document.querySelector('[data-canvas-controls]');
    expect(controls.className).toContain('--map-bottom-right-controls-height');
  });

  it('draws the failure banner at the top, away from the controls', async () => {
    const { view, map } = await renderMap({ showControls: true });
    await emit(map, 'error', { error: new Error('Failed to fetch') });
    await advance(2000);
    const banner = view.getByRole('status');
    expect(banner.closest('div.absolute').className).toContain('top-3');
    expect(document.querySelector('[data-canvas-controls]').contains(banner)).toBe(false);
  });

  it('keeps the basemap and label settings one press away', async () => {
    const { view } = await renderMap({ showControls: true });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Map settings' })); });
    const menu = within(document.body).getByRole('dialog', { name: 'Map settings' });
    expect(within(menu).getByRole('button', { name: 'Auto' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(menu).getByRole('button', { name: 'Labels' })).toBeTruthy();
  });

  it('leaves the controls out when asked to', async () => {
    await renderMap({ showControls: false });
    expect(document.querySelector('[data-canvas-controls]')).toBeNull();
  });
});

describe('the view', () => {
  const NEAR = { center: [10, 20], zoom: 5 };

  it('follows its size until somebody moves the map', async () => {
    const { map } = await renderMap({ bounds: [[0, 0], [10, 10]] });
    const before = map.fitBoundsCalls.length;
    await emit(map, 'resize');
    expect(map.fitBoundsCalls).toHaveLength(before + 1);

    map.jumpTo({ center: [50, 50], zoom: 7 });
    await emit(map, 'resize');
    // A background that arrives late does not take the view back either.
    await load(map);
    expect(map.fitBoundsCalls).toHaveLength(before + 1);
  });

  it('moves when the page asks for another place, not for an equal one', async () => {
    const { map, update } = await renderMap(NEAR);
    map.jumpTo({ center: [50, 50], zoom: 7 });
    await update({ ...NEAR, center: [10, 20] });
    expect(map.center).toEqual([50, 50]);
    await update({ ...NEAR, center: [11, 20] });
    expect(map.center).toEqual([11, 20]);
  });

  it('gives a press on another copy of the world its ordinary longitude', async () => {
    const onClick = vi.fn();
    const { map } = await renderMap({ onClick });
    await emit(map, 'click', { lngLat: { lng: 374, lat: 33 } });
    expect(onClick).toHaveBeenCalledWith({ lng: 14, lat: 33 });
  });
});

describe('pins', () => {
  it('draws the events of one place as one pin and lists them when it is pressed', async () => {
    const onClick = vi.fn();
    const { view } = await renderMap({
      markers: [
        { id: 'birth', lng: 1, lat: 2, color: '#111111', popup: 'Birth', onClick },
        { id: 'death', lng: 1, lat: 2, color: '#222222', popup: 'Death' },
        { id: 'far', lng: 30, lat: 2, popup: 'Elsewhere' },
      ],
    });
    expect(liveMarkers()).toHaveLength(2);
    const group = view.getByRole('button', { name: '2 points here' });
    expect(group.querySelectorAll('path')).toHaveLength(2);

    await act(async () => { fireEvent.click(group); });
    const list = view.getByRole('list', { name: '2 points here' });
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Birth', 'Death']);

    await act(async () => { fireEvent.click(within(list).getByRole('button', { name: 'Birth' })); });
    expect(onClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'birth' }));
    expect(view.queryByRole('list')).toBeNull();
  });

  it('says what a single pin is', async () => {
    const { view } = await renderMap({ markers: [{ id: 'a', lng: 1, lat: 2, popup: 'Birth in Oxford' }] });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Birth in Oxford' })); });
    expect(view.getByText('Birth in Oxford')).toBeTruthy();
  });

  it('gathers near pins only when there are many, and zooms into them', async () => {
    const near = [{ id: 'a', lng: 1, lat: 1 }, { id: 'b', lng: 3, lat: 1 }];
    const { map, view, update } = await renderMap({ markers: near });
    expect(liveMarkers()).toHaveLength(2);

    const rest = Array.from({ length: 58 }, (_, index) => ({ id: `r${index}`, lng: 40, lat: 1 }));
    await update({ markers: [...near, ...rest] });
    expect(liveMarkers()).toHaveLength(2);
    const before = map.fitBoundsCalls.length;
    await act(async () => { fireEvent.click(view.getByRole('button', { name: '2 points here' })); });
    expect(map.fitBoundsCalls).toHaveLength(before + 1);
    expect(view.queryByRole('list')).toBeNull();
  });

  it('leaves out what is behind a globe', async () => {
    await renderMap({ projection: { type: 'globe' }, center: [0, 0], markers: [{ id: 'front', lng: 10, lat: 0 }, { id: 'back', lng: 170, lat: 0 }] });
    expect(liveMarkers().map((marker) => marker.lngLat)).toEqual([[10, 0]]);
  });
});

describe('what is drawn on the background', () => {
  const nameOf = (map) => map.getLayer('towns').layout['text-field'];
  const withTowns = (map) => {
    map.addLayer({ id: 'towns', type: 'symbol', layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']] } });
    map.addLayer({ id: 'houses', type: 'symbol', layout: { 'text-field': ['get', 'addr_housenumber'] } });
  };

  it('names places in the language of the app unless told otherwise', async () => {
    const { map, update } = await renderMap();
    withTowns(map);
    await load(map);
    expect(nameOf(map)).toEqual(['coalesce', ['get', 'name:en'], ['get', 'name:en'], ['get', 'name']]);
    expect(map.getLayer('houses').layout['text-field']).toEqual(['get', 'addr_housenumber']);
    await update({ tileNames: 'national' });
    expect(nameOf(map)).toEqual(['coalesce', ['get', 'name']]);
  });

  it('puts satellite pictures under the names', async () => {
    const { map } = await renderMap({ mapType: 'hybrid' });
    expect(map.options.style).toContain('dark-matter');
    withTowns(map);
    await load(map);
    expect(map.layers.map((layer) => layer.id)).toEqual(['imagery', 'towns', 'houses']);
  });

  it('draws a connection the way the earth curves', async () => {
    const { map } = await renderMap({
      connections: [{ id: 'move', from: { lng: 0, lat: 50 }, to: { lng: 90, lat: 50 } }, { id: 'nowhere', from: {}, to: {} }],
      connectionOptions: { pattern: 'arrows' },
    });
    await load(map);
    const { data } = map.getSource('family-connection-arrows');
    expect(data.features).toHaveLength(1);
    const path = data.features[0].geometry.coordinates;
    expect(Math.max(...path.map(([, lat]) => lat))).toBeGreaterThan(55);
  });
});
