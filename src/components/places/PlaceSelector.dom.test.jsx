// @vitest-environment jsdom
/**
 * DOM tests for the unified place selector.
 *
 * MapLibre needs a WebGL canvas jsdom cannot provide, so the engine is stubbed
 * the same way ui/Map.dom.test.jsx stubs it: the fake records the handlers the
 * wrapper registers, and a test fires the events MapLibre itself would fire.
 * That is what makes the important case testable at all — a map whose basemap
 * never loads still reports `click` and `dragend`, and the whole point of this
 * component is that dropping a pin keeps working when the tile CDN does not.
 */
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';

const { mapInstances, markerInstances, maplibreStub } = vi.hoisted(() => {
  const maps = [];
  const markers = [];

  class FakeMap {
    constructor(options) {
      this.options = options;
      this.handlers = new Map();
      this.setStyleCalls = [];
      this.fitBoundsCalls = [];
      this.jumpToCalls = [];
      this.style = { layers: [{ id: 'background' }] };
      maps.push(this);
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
    jumpTo(options) { this.jumpToCalls.push(options); }
    easeTo() {}
    fitBounds(bounds, options) { this.fitBoundsCalls.push({ bounds, options }); }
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
    constructor(options = {}) {
      this.options = options;
      this.element = options.element || null;
      this.lngLat = null;
      this.handlers = new Map();
      this.removed = false;
      markers.push(this);
    }

    setLngLat(value) { this.lngLat = value; return this; }
    getLngLat() { return { lng: this.lngLat?.[0], lat: this.lngLat?.[1] }; }
    setPopup() { return this; }
    addTo() { return this; }
    remove() { this.removed = true; return this; }
    on(type, handler) { this.handlers.set(type, handler); return this; }
    togglePopup() { return this; }

    /** Simulate a user dragging this marker somewhere else. */
    dragTo(lng, lat) {
      this.lngLat = [lng, lat];
      this.handlers.get('dragend')?.();
    }
  }

  class FakePopup {
    setLngLat() { return this; }
    setText() { return this; }
    addTo() { return this; }
    remove() { return this; }
  }

  return {
    mapInstances: maps,
    markerInstances: markers,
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

const lookupPlaceCandidates = vi.fn();

vi.mock('../../lib/placeGeocoding.js', () => ({
  DEFAULT_MAP_PREFERENCES: MAP_PREFERENCES,
  MAP_PREFERENCES_EVENT: 'cloudtreeweb:map-preferences-changed',
  getMapPreferences: async () => MAP_PREFERENCES,
  saveMapPreferences: async (patch) => ({ ...MAP_PREFERENCES, ...patch }),
  lookupPlaceCandidates: (...args) => lookupPlaceCandidates(...args),
  candidateDisplayName: (candidate, chosen) => [chosen || candidate?.name, ...(candidate?.hierarchy || []).map((item) => item.value)]
    .filter(Boolean).join(', '),
}));

const placeRecords = [];
const coordinateRecords = [];

vi.mock('../../lib/data/useRecords.js', () => ({
  useRecords: (recordType) => ({
    records: recordType === 'Place' ? placeRecords : recordType === 'Coordinate' ? coordinateRecords : [],
    loading: false,
    reload: () => {},
  }),
}));

const created = [];
const saved = [];

vi.mock('../../lib/recordWrite.js', () => ({
  createRecordEnvelope: (recordType, prefix, values) => ({
    recordName: `${prefix}-test-${created.length + 1}`,
    recordType,
    fields: Object.fromEntries(Object.entries(values || {})
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => [key, { value, type: 'STRING' }])),
  }),
  createWithChangeLog: async (record) => { created.push(record); return record; },
  deleteWithChangeLog: async () => {},
}));

vi.mock('../../lib/changeLog.js', () => ({
  saveWithChangeLog: async (record) => { saved.push(record); return record; },
}));

const { LocalizationProvider } = await import('../../contexts/LocalizationContext.jsx');
const { ThemeProvider } = await import('../../contexts/ThemeContext.jsx');
const { PlaceSelector } = await import('./PlaceSelector.jsx');

const BAGHDAD = { latitude: 33.340556, longitude: 44.400556 };
const BASEMAP_FAILURE = /could not load/i;

function placeRecord(recordName, name, coordinateRecordName) {
  return {
    recordName,
    recordType: 'Place',
    fields: {
      placeName: { value: name, type: 'STRING' },
      cached_normallocationString: { value: name, type: 'STRING' },
      ...(coordinateRecordName
        ? { coordinate: { value: `${coordinateRecordName}---Coordinate`, type: 'REFERENCE' } }
        : {}),
    },
  };
}

function coordinateRecord(recordName, placeId, latitude, longitude) {
  return {
    recordName,
    recordType: 'Coordinate',
    fields: {
      place: { value: `${placeId}---Place`, type: 'REFERENCE' },
      latitude: { value: latitude, type: 'DOUBLE' },
      longitude: { value: longitude, type: 'DOUBLE' },
    },
  };
}

function candidate(id, name, latitude, longitude, extra = {}) {
  return {
    candidateId: id,
    name,
    displayName: name,
    latitude,
    longitude,
    provider: 'nominatim',
    providerId: id,
    geoNameID: '',
    featureClass: 'place',
    featureCode: 'city',
    population: null,
    hierarchy: [],
    components: {},
    nameForms: [{ name, language: '', kind: 'preferred' }],
    ...extra,
  };
}

async function renderSelector(props = {}) {
  let utils;
  await act(async () => {
    utils = render(
      <ThemeProvider>
        <LocalizationProvider>
          <PlaceSelector {...props} />
        </LocalizationProvider>
      </ThemeProvider>,
    );
  });
  return {
    view: within(utils.container),
    map: mapInstances[mapInstances.length - 1],
  };
}

async function emit(map, type, event) {
  await act(async () => { map.emit(type, event); });
}

/** Bring the map up to the state where it renders markers. */
async function loadMap(map) {
  await emit(map, 'style.load', {});
  await emit(map, 'load', {});
}

/** Kill the basemap the way an unreachable tile CDN does. */
async function breakBasemap(map) {
  await emit(map, 'error', { error: new Error('Failed to fetch') });
  await act(async () => { vi.advanceTimersByTime(2000); });
  // The local fallback style still fires `load`, which is what keeps the
  // markers alive on a blank canvas.
  await emit(map, 'load', {});
}

function pinMarkers() {
  return markerInstances.filter((marker) => !marker.removed && marker.lngLat);
}

beforeEach(() => {
  mapInstances.length = 0;
  markerInstances.length = 0;
  placeRecords.length = 0;
  coordinateRecords.length = 0;
  created.length = 0;
  saved.length = 0;
  lookupPlaceCandidates.mockReset();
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

describe('picking an existing place', () => {
  beforeEach(() => {
    placeRecords.push(placeRecord('place-1', 'Baghdad', 'coord-1'), placeRecord('place-2', 'Basra'));
    coordinateRecords.push(coordinateRecord('coord-1', 'place-1', BAGHDAD.latitude, BAGHDAD.longitude));
  });

  it('lists the tree\'s places and says which of them have coordinates', async () => {
    const { view } = await renderSelector({});
    const options = view.getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining('Baghdad'),
      expect.stringContaining('Basra'),
    ]);
    // The gap this feature exists to close is visible in the list itself.
    expect(options[0].textContent).toContain(`33°20'26"N 44°24'02"E`);
    expect(options[1].textContent).toContain('No coordinates yet');
  });

  it('loads the selected place\'s position onto the pin', async () => {
    const { view, map } = await renderSelector({});
    await loadMap(map);
    await act(async () => { fireEvent.click(view.getAllByRole('option')[0]); });

    expect(view.getByTestId('place-selector-dms').textContent).toBe(`33°20'26"N 44°24'02"E`);
    const pin = pinMarkers().at(-1);
    expect(pin.lngLat).toEqual([BAGHDAD.longitude, BAGHDAD.latitude]);
  });

  it('hands the caller the existing record instead of a duplicate', async () => {
    const onSubmit = vi.fn();
    const { view } = await renderSelector({ persist: true, onSubmit });
    await act(async () => { fireEvent.click(view.getAllByRole('option')[0]); });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Use this place' })); });

    expect(created).toEqual([]);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ mode: 'existing', placeId: 'place-1' }));
  });

  it('gives a place with no coordinates a Coordinate record carrying both representations', async () => {
    const onSubmit = vi.fn();
    const { view, map } = await renderSelector({ persist: true, onSubmit });
    await loadMap(map);
    await act(async () => { fireEvent.click(view.getAllByRole('option')[1]); }); // Basra, no coords
    await emit(map, 'click', { lngLat: { lng: 47.783922, lat: 30.508102 } });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Use this place' })); });

    const coordinate = created.find((record) => record.recordType === 'Coordinate');
    expect(coordinate.fields.latitude.value).toBe(30.508102);
    expect(coordinate.fields.latitudeDegrees.value).toBe(30);
    expect(coordinate.fields.latitudeIsSouth.value).toBe(0);
    expect(coordinate.fields.longitudeIsWest.value).toBe(0);
    // …and the Place now points at it.
    expect(saved.at(-1).fields.coordinate.value).toBe(`${coordinate.recordName}---Coordinate`);
  });
});

describe('creating a place', () => {
  it('offers to create the typed name when nothing matches', async () => {
    const onSubmit = vi.fn();
    const { view } = await renderSelector({ persist: true, onSubmit });
    await act(async () => {
      fireEvent.change(view.getByLabelText(/Place name/), { target: { value: 'Kut' } });
    });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Create place' })); });

    const place = created.find((record) => record.recordType === 'Place');
    expect(place.fields.placeName.value).toBe('Kut');
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ mode: 'new' }));
  });

  it('writes the pin as a Coordinate record linked from the new Place', async () => {
    const { view, map } = await renderSelector({ persist: true, onSubmit: () => {} });
    await loadMap(map);
    await act(async () => {
      fireEvent.change(view.getByLabelText(/Place name/), { target: { value: 'Kut' } });
    });
    await emit(map, 'click', { lngLat: { lng: 45.818928, lat: 32.512363 } });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Create place' })); });

    const coordinate = created.find((record) => record.recordType === 'Coordinate');
    const place = created.find((record) => record.recordType === 'Place');
    expect(coordinate.fields.place.value).toBe(`${place.recordName}---Place`);
    expect(place.fields.coordinate.value).toBe(`${coordinate.recordName}---Coordinate`);
    expect(coordinate.fields.longitudeDegrees.value).toBe(45);
  });
});

describe('setting the position by hand', () => {
  it('drops a pin where the map was clicked', async () => {
    const { view, map } = await renderSelector({});
    await loadMap(map);
    expect(view.getByTestId('place-selector-dms').textContent).toBe('');

    await emit(map, 'click', { lngLat: { lng: BAGHDAD.longitude, lat: BAGHDAD.latitude } });

    expect(view.getByTestId('place-selector-dms').textContent).toBe(`33°20'26"N 44°24'02"E`);
    expect(pinMarkers().at(-1).lngLat).toEqual([BAGHDAD.longitude, BAGHDAD.latitude]);
  });

  it('follows the pin when it is dragged', async () => {
    const { view, map } = await renderSelector({});
    await loadMap(map);
    await emit(map, 'click', { lngLat: { lng: BAGHDAD.longitude, lat: BAGHDAD.latitude } });

    await act(async () => { pinMarkers().at(-1).dragTo(44.5, 33.5); });

    expect(view.getByTestId('place-selector-dms').textContent).toBe(`33°30'00"N 44°30'00"E`);
  });

  it('still drops a pin when the basemap cannot load', async () => {
    // The case this component has to survive: offline, or a proxy blocking the
    // tile CDN. ui/Map.jsx swaps in an empty local style and shows its banner;
    // the coordinates are what matter and they still arrive.
    const { view, map } = await renderSelector({});
    await breakBasemap(map);
    expect(view.getByText(BASEMAP_FAILURE)).toBeTruthy();

    await emit(map, 'click', { lngLat: { lng: BAGHDAD.longitude, lat: BAGHDAD.latitude } });

    expect(view.getByTestId('place-selector-dms').textContent).toBe(`33°20'26"N 44°24'02"E`);
    expect(pinMarkers().at(-1).lngLat).toEqual([BAGHDAD.longitude, BAGHDAD.latitude]);

    // …and it is still draggable against the blank canvas.
    await act(async () => { pinMarkers().at(-1).dragTo(44.5, 33.5); });
    expect(view.getByTestId('place-selector-dms').textContent).toBe(`33°30'00"N 44°30'00"E`);
  });

  it('accepts typed coordinates and rejects out-of-range ones', async () => {
    const { view } = await renderSelector({});
    await act(async () => {
      fireEvent.change(view.getByLabelText('Latitude'), { target: { value: '33.340556' } });
      fireEvent.change(view.getByLabelText('Longitude'), { target: { value: '44.400556' } });
    });
    expect(view.getByTestId('place-selector-dms').textContent).toBe(`33°20'26"N 44°24'02"E`);

    await act(async () => {
      fireEvent.change(view.getByLabelText('Latitude'), { target: { value: '999' } });
    });
    // The out-of-range value is shown but never becomes the stored position.
    expect(view.getByTestId('place-selector-dms').textContent).toBe(`33°20'26"N 44°24'02"E`);
  });

  it('clears the position', async () => {
    const { view, map } = await renderSelector({});
    await loadMap(map);
    await emit(map, 'click', { lngLat: { lng: BAGHDAD.longitude, lat: BAGHDAD.latitude } });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Clear coordinates' })); });

    expect(view.getByTestId('place-selector-dms').textContent).toBe('');
    expect(view.getByText('No coordinates yet')).toBeTruthy();
  });
});

describe('geocoding by name', () => {
  const results = [
    candidate('c1', 'Kut', 32.512363, 45.818928),
    candidate('c2', 'Kut', 27.7, 78.5, { provider: 'offline-geonames', packageId: 'in-cities' }),
  ];

  it('previews every candidate on the map as soon as the list appears', async () => {
    lookupPlaceCandidates.mockResolvedValue(results);
    const { view, map } = await renderSelector({ allowExisting: false, initialName: 'Kut' });
    await loadMap(map);
    await act(async () => { fireEvent.click(view.getByRole('button', { name: /Look up coordinates/ })); });

    // Two provisional markers, plus the auto-applied pin.
    const positions = pinMarkers().map((marker) => marker.lngLat);
    expect(positions).toEqual(expect.arrayContaining([[45.818928, 32.512363], [78.5, 27.7]]));
    // …and the whole set is framed, so a match in the wrong country is visible
    // rather than off in an unseen hemisphere.
    const fit = map.fitBoundsCalls.at(-1);
    expect(fit.bounds).toEqual([[45.818928, 27.7], [78.5, 32.512363]]);
  });

  it('names the service behind each candidate', async () => {
    lookupPlaceCandidates.mockResolvedValue(results);
    const { view } = await renderSelector({ allowExisting: false, initialName: 'Kut' });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: /Look up coordinates/ })); });

    // The row for the online guess, and the row for the installed-package hit.
    // (The highlighted candidate also names its provider in the detail panel,
    // hence getAllByText for the first one.)
    expect(view.getAllByText('OpenStreetMap · online').length).toBeGreaterThan(0);
    expect(view.getByText('Installed package · in-cities')).toBeTruthy();
  });

  it('moves the pin to the candidate the user picks', async () => {
    lookupPlaceCandidates.mockResolvedValue(results);
    const { view, map } = await renderSelector({ allowExisting: false, initialName: 'Kut' });
    await loadMap(map);
    await act(async () => { fireEvent.click(view.getByRole('button', { name: /Look up coordinates/ })); });
    await act(async () => { fireEvent.click(view.getAllByRole('radio')[1]); });

    expect(view.getByTestId('place-selector-dms').textContent).toBe(`27°42'00"N 78°30'00"E`);
  });

  it('grows the marker for the row under the pointer, and for the row with focus', async () => {
    lookupPlaceCandidates.mockResolvedValue(results);
    const { view, map } = await renderSelector({ allowExisting: false, initialName: 'Kut' });
    await loadMap(map);
    await act(async () => { fireEvent.click(view.getByRole('button', { name: /Look up coordinates/ })); });

    // Preview markers are added before the committed pin, so the first live
    // marker at a position is the suggestion and the last is the pin.
    const liveAt = (lng) => markerInstances.filter((marker) => !marker.removed && marker.lngLat?.[0] === lng);
    const sizeOf = (lng) => liveAt(lng)[0].element.style.width;

    // The pin sits on the auto-applied first candidate and is drawn last and
    // largest, so it stays dominant over the suggestion underneath it.
    expect(liveAt(45.818928)).toHaveLength(2);
    expect(liveAt(45.818928).at(-1).element.style.width).toBe('20px');

    // c1 is the highlighted row, so its suggestion marker is the large one.
    expect(sizeOf(45.818928)).toBe('16px');
    expect(sizeOf(78.5)).toBe('11px');

    const secondRow = view.getAllByRole('radio')[1].closest('label');
    await act(async () => { fireEvent.mouseEnter(secondRow); });
    expect(sizeOf(78.5)).toBe('16px');

    await act(async () => { fireEvent.mouseLeave(secondRow); });
    expect(sizeOf(78.5)).toBe('11px');

    // Keyboard users get the same feedback: focus counts as hover.
    await act(async () => { fireEvent.focus(view.getAllByRole('radio')[1]); });
    expect(sizeOf(78.5)).toBe('16px');
  });

  it('lets a preview marker be clicked to choose its candidate', async () => {
    lookupPlaceCandidates.mockResolvedValue(results);
    const { view, map } = await renderSelector({ allowExisting: false, initialName: 'Kut' });
    await loadMap(map);
    await act(async () => { fireEvent.click(view.getByRole('button', { name: /Look up coordinates/ })); });

    const preview = markerInstances.find((marker) => !marker.removed && marker.lngLat?.[0] === 78.5);
    await act(async () => { fireEvent.click(preview.element); });

    expect(view.getAllByRole('radio')[1].checked).toBe(true);
    expect(view.getByTestId('place-selector-dms').textContent).toBe(`27°42'00"N 78°30'00"E`);
  });

  it('previews candidates over a dead basemap too', async () => {
    lookupPlaceCandidates.mockResolvedValue(results);
    const { view, map } = await renderSelector({ allowExisting: false, initialName: 'Kut' });
    await breakBasemap(map);
    await act(async () => { fireEvent.click(view.getByRole('button', { name: /Look up coordinates/ })); });

    expect(view.getByText(BASEMAP_FAILURE)).toBeTruthy();
    const positions = pinMarkers().map((marker) => marker.lngLat);
    expect(positions).toEqual(expect.arrayContaining([[45.818928, 32.512363], [78.5, 27.7]]));
  });

  it('never overwrites a pin the user placed by hand', async () => {
    lookupPlaceCandidates.mockResolvedValue(results);
    const { view, map } = await renderSelector({ allowExisting: false, initialName: 'Kut' });
    await loadMap(map);
    await emit(map, 'click', { lngLat: { lng: 10, lat: 20 } });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: /Look up coordinates/ })); });

    // Suggestions are on the map, but the committed position is still theirs.
    expect(view.getByTestId('place-selector-dms').textContent).toBe(`20°00'00"N 10°00'00"E`);
  });

  it('reports a lookup that fails without losing the pin', async () => {
    lookupPlaceCandidates.mockRejectedValue(new Error('offline'));
    const { view, map } = await renderSelector({ allowExisting: false, initialName: 'Kut' });
    await loadMap(map);
    await emit(map, 'click', { lngLat: { lng: 10, lat: 20 } });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: /Look up coordinates/ })); });

    expect(view.getByRole('alert').textContent).toMatch(/failed/i);
    expect(view.getByTestId('place-selector-dms').textContent).toBe(`20°00'00"N 10°00'00"E`);
  });

  it('does not write anything while previewing', async () => {
    lookupPlaceCandidates.mockResolvedValue(results);
    const { view, map } = await renderSelector({ allowExisting: false, initialName: 'Kut', persist: true, onSubmit: () => {} });
    await loadMap(map);
    await act(async () => { fireEvent.click(view.getByRole('button', { name: /Look up coordinates/ })); });
    await act(async () => { fireEvent.click(view.getAllByRole('radio')[1]); });

    expect(created).toEqual([]);
    expect(saved).toEqual([]);
  });
});

describe('sheet behaviour', () => {
  it('cancels on Escape', async () => {
    const onCancel = vi.fn();
    await renderSelector({ onCancel });
    await act(async () => { fireEvent.keyDown(document, { key: 'Escape' }); });
    expect(onCancel).toHaveBeenCalled();
  });

  it('cannot be submitted with nothing chosen', async () => {
    const { view } = await renderSelector({});
    expect(view.getByRole('button', { name: 'Create place' }).disabled).toBe(true);
  });
});
