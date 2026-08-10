// @vitest-environment jsdom
/**
 * DOM tests for the map's basemap failure state.
 *
 * MapLibre needs a WebGL canvas that jsdom cannot provide, so the engine is
 * replaced with a stub that only records handlers and lets a test fire the
 * `error` / `data` / `style.load` events MapLibre itself fires. What is under
 * test is the wrapper's interpretation of those events: one failed tile is
 * noise, a style that never loads (or a sustained run of tile failures) is a
 * dead basemap worth telling the user about.
 */
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';

const { mapInstances, maplibreStub } = vi.hoisted(() => {
  const instances = [];

  class FakeMap {
    constructor(options) {
      this.options = options;
      this.handlers = new Map();
      this.setStyleCalls = [];
      this.style = { layers: [{ id: 'background' }] };
      instances.push(this);
    }

    on(type, layerOrHandler, maybeHandler) {
      const handler = typeof layerOrHandler === 'function' ? layerOrHandler : maybeHandler;
      if (typeof handler === 'function') {
        this.handlers.set(type, [...(this.handlers.get(type) || []), handler]);
      }
      return this;
    }

    once(type, handler) { return this.on(type, handler); }
    off() { return this; }

    emit(type, event) {
      for (const handler of [...(this.handlers.get(type) || [])]) handler(event);
    }

    setStyle(style) {
      this.setStyleCalls.push(style);
      this.style = typeof style === 'string' ? { layers: [{ id: 'background' }] } : style;
    }

    getStyle() { return this.style; }
    isStyleLoaded() { return true; }
    addControl() {}
    removeControl() {}
    remove() {}
    resize() {}
    jumpTo() {}
    easeTo() {}
    fitBounds() {}
    getCenter() { return { lng: 0, lat: 0 }; }
    getZoom() { return 1; }
    getCanvas() { return { style: {} }; }
    getLayer() { return null; }
    getSource() { return null; }
    addSource() {}
    addLayer() {}
    removeLayer() {}
    removeSource() {}
    queryRenderedFeatures() { return []; }
  }

  class FakeMarker {
    setLngLat() { return this; }
    setPopup() { return this; }
    addTo() { return this; }
    remove() { return this; }
    on() { return this; }
    togglePopup() { return this; }
  }

  class FakePopup {
    setLngLat() { return this; }
    setText() { return this; }
    addTo() { return this; }
    remove() { return this; }
  }

  return {
    mapInstances: instances,
    maplibreStub: {
      Map: FakeMap,
      NavigationControl: class { onAdd() { return document.createElement('div'); } onRemove() {} },
      Marker: FakeMarker,
      Popup: FakePopup,
      setRTLTextPlugin: () => Promise.resolve(),
    },
  };
});

vi.mock('maplibre-gl', () => ({ default: maplibreStub, ...maplibreStub }));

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
const { ThemeProvider } = await import('../../contexts/ThemeContext.jsx');
// Imported as MapView: a bare `Map` binding would shadow the global Map
// constructor the stub above uses for its handler table.
const { Map: MapView } = await import('./Map.jsx');

const FAILURE_TEXT = /could not load/i;

async function renderMap(props = {}) {
  // Scope queries to this render's own container: vitest runs without
  // `globals`, so testing-library's automatic cleanup never registers.
  let utils;
  await act(async () => {
    utils = render(
      <ThemeProvider>
        <LocalizationProvider>
          <MapView {...props} />
        </LocalizationProvider>
      </ThemeProvider>,
    );
  });
  return { view: within(utils.container), map: mapInstances[mapInstances.length - 1] };
}

async function emit(map, type, event) {
  await act(async () => { map.emit(type, event); });
}

async function advance(ms) {
  await act(async () => { vi.advanceTimersByTime(ms); });
}

beforeEach(() => {
  mapInstances.length = 0;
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
    // Debounced rather than reported on the first event.
    expect(view.queryByText(FAILURE_TEXT)).toBeNull();
    await advance(2000);

    expect(view.getByText(FAILURE_TEXT)).toBeTruthy();
    // The empty local style keeps `load` firing so the app's own marker,
    // cluster, heat and connection layers are still added.
    const lastStyle = map.setStyleCalls[map.setStyleCalls.length - 1];
    expect(typeof lastStyle).toBe('object');
    expect(lastStyle.layers).toEqual([]);
    expect(lastStyle.sources).toEqual({});
  });

  it('does not report a style failure once the style has loaded', async () => {
    const { view, map } = await renderMap();
    await emit(map, 'style.load', {});
    await emit(map, 'error', { error: new Error('glyph 404') });
    await advance(2000);
    expect(view.queryByText(FAILURE_TEXT)).toBeNull();
  });

  it('ignores incidental tile errors', async () => {
    const { view, map } = await renderMap();
    await emit(map, 'style.load', {});
    for (let i = 0; i < 3; i += 1) {
      await emit(map, 'error', { sourceId: 'carto', error: new Error('tile') });
    }
    await advance(2000);
    expect(view.queryByText(FAILURE_TEXT)).toBeNull();
  });

  it('reports a sustained run of tile failures', async () => {
    const { view, map } = await renderMap();
    await emit(map, 'style.load', {});
    for (let i = 0; i < 4; i += 1) {
      await emit(map, 'error', { sourceId: 'carto', error: new Error('tile') });
    }
    expect(view.getByText(FAILURE_TEXT)).toBeTruthy();
  });

  it('treats a tile that did arrive as proof the host is reachable', async () => {
    const { view, map } = await renderMap();
    await emit(map, 'style.load', {});
    await emit(map, 'data', { dataType: 'source', sourceId: 'carto', tile: {} });
    for (let i = 0; i < 8; i += 1) {
      await emit(map, 'error', { sourceId: 'carto', error: new Error('tile') });
    }
    expect(view.queryByText(FAILURE_TEXT)).toBeNull();
  });

  it('ignores errors from the layers this component adds itself', async () => {
    const { view, map } = await renderMap({ markers: [{ id: 'a', lng: 1, lat: 2 }] });
    await emit(map, 'style.load', {});
    for (let i = 0; i < 8; i += 1) {
      await emit(map, 'error', { sourceId: 'ctw-marker-cluster-source', error: new Error('geojson') });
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
    const lastStyle = map.setStyleCalls[map.setStyleCalls.length - 1];
    expect(typeof lastStyle).toBe('string');
    expect(lastStyle).toContain('basemaps.cartocdn.com');
  });

  it('never blocks the markers it sits over', async () => {
    const { view, map } = await renderMap();
    await emit(map, 'error', { error: new Error('Failed to fetch') });
    await advance(2000);

    const banner = view.getByRole('status');
    expect(banner.className).toContain('pointer-events-none');
    expect(view.getByRole('button', { name: 'Retry' }).className).toContain('pointer-events-auto');
  });

  it('falls back to a non-retryable message when the map engine cannot start', async () => {
    const construct = vi.spyOn(maplibreStub, 'Map').mockImplementation(() => {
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
 * MapLibre owns the bottom-right corner of the canvas: its attribution lives
 * there permanently (a licence requirement, so covering it is not a style
 * choice) and on phones the +/- cluster joins it. This component's own chrome
 * used to dock to `bottom-3` across the full width on phones, i.e. exactly on
 * top of both.
 *
 * jsdom computes no layout, so this asserts the property that actually broke:
 * the class contract that anchors our chrome to the top. A layout measurement
 * across real viewports lives in the review harness; this is the part that can
 * regress from a one-word edit to a class string.
 */
describe('Map chrome placement', () => {
  // `renderMap` returns testing-library queries scoped to the container, not
  // the container itself; these assertions are about structure, so they walk
  // up from the one control with a stable id.
  const basemapSelect = () => document.querySelector('#map-basemap');
  const chromeStack = () => basemapSelect()?.closest('div.absolute');

  it('anchors its own controls to the top, leaving the bottom corner to MapLibre', async () => {
    await renderMap({ showControls: true });
    const stack = chromeStack();
    expect(stack).toBeTruthy();
    expect(stack.className).toContain('top-3');
    // Any bottom docking here would land on the attribution and the zoom cluster.
    expect(stack.className).not.toMatch(/(^|\s|:)bottom-/);
  });

  it('keeps the basemap failure banner in that same top stack', async () => {
    const { view, map } = await renderMap({ showControls: true });
    await emit(map, 'error', { error: new Error('Failed to fetch') });
    await advance(2000);
    const banner = view.getByRole('status');
    expect(chromeStack().contains(banner)).toBe(true);
  });

  it('lets the control bar scroll sideways rather than grow a second row', async () => {
    // A wrapping bar cost ~180px of an 844px phone screen for controls most
    // sessions never touch; the row scrolls instead, and its children keep
    // their natural width inside the scroller.
    await renderMap({ showControls: true });
    const bar = basemapSelect().closest('div.flex');
    expect(bar.className).toContain('overflow-x-auto');
    // `md:flex-wrap` is intended — desktop has room for a second row. An
    // unprefixed `flex-wrap` is the regression, because it applies to phones.
    expect(bar.className).not.toMatch(/(^|\s)flex-wrap/);
    expect(basemapSelect().className).toContain('shrink-0');
  });
});
