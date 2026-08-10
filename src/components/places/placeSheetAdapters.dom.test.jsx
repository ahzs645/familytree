// @vitest-environment jsdom
/**
 * The three sheets that used to be separate place UIs are now adapters over
 * PlaceSelector. Their callers (Research.jsx, Places.jsx, BatchPlaceLookupSheet)
 * were not changed, so what these tests pin down is the contract each adapter
 * still has to honour — including the one that is easy to break silently:
 * BatchPlaceLookupSheet reads `candidate.latitude/longitude` straight off the
 * applied candidate, so a pin the user dragged has to come back on it.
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
    emit(type, event) { for (const handler of [...(this.handlers.get(type) || [])]) handler(event); }
    setStyle() {}
    getStyle() { return { layers: [{ id: 'background' }] }; }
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
    constructor(options = {}) {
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
    dragTo(lng, lat) { this.lngLat = [lng, lat]; this.handlers.get('dragend')?.(); }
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
  provider: 'nominatim', defaultZoom: 9, batchLimit: 10,
  basemap: 'auto', showLabels: true, markerClustering: true,
};

vi.mock('../../lib/placeGeocoding.js', () => ({
  DEFAULT_MAP_PREFERENCES: MAP_PREFERENCES,
  MAP_PREFERENCES_EVENT: 'cloudtreeweb:map-preferences-changed',
  getMapPreferences: async () => MAP_PREFERENCES,
  saveMapPreferences: async (patch) => ({ ...MAP_PREFERENCES, ...patch }),
  lookupPlaceCandidates: async () => [],
  candidateDisplayName: (candidate, chosen) => chosen || candidate?.name || '',
}));

vi.mock('../../lib/data/useRecords.js', () => ({
  useRecords: () => ({ records: [], loading: false, reload: () => {} }),
}));

const created = [];

vi.mock('../../lib/recordWrite.js', () => ({
  createRecordEnvelope: (recordType, prefix, values) => ({
    recordName: `${prefix}-test-1`,
    recordType,
    fields: Object.fromEntries(Object.entries(values || {})
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => [key, { value, type: 'STRING' }])),
  }),
  createWithChangeLog: async (record) => { created.push(record); return record; },
  deleteWithChangeLog: async () => {},
}));

vi.mock('../../lib/changeLog.js', () => ({ saveWithChangeLog: async (record) => record }));

const { LocalizationProvider } = await import('../../contexts/LocalizationContext.jsx');
const { ThemeProvider } = await import('../../contexts/ThemeContext.jsx');
const { PlacePickerSheet } = await import('../editors/PlacePickerSheet.jsx');
const { FreeformPlaceLookupSheet } = await import('../FreeformPlaceLookupSheet.jsx');
const { PlaceLookupCandidateSheet } = await import('../PlaceLookupCandidateSheet.jsx');

async function renderSheet(element) {
  let utils;
  await act(async () => {
    utils = render(
      <ThemeProvider>
        <LocalizationProvider>{element}</LocalizationProvider>
      </ThemeProvider>,
    );
  });
  const map = mapInstances[mapInstances.length - 1];
  await act(async () => { map.emit('style.load', {}); map.emit('load', {}); });
  return { view: within(utils.container), map };
}

function livePin() {
  return markerInstances.filter((marker) => !marker.removed && marker.lngLat).at(-1);
}

beforeEach(() => {
  mapInstances.length = 0;
  markerInstances.length = 0;
  created.length = 0;
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  });
});

afterEach(cleanup);

describe('PlacePickerSheet', () => {
  it('still hands its caller a saved Place record and closes', async () => {
    const onSelect = vi.fn();
    const onClose = vi.fn();
    const { view } = await renderSheet(<PlacePickerSheet onSelect={onSelect} onClose={onClose} />);

    await act(async () => {
      fireEvent.change(view.getByLabelText(/Place name/), { target: { value: 'Samarra' } });
    });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Create place' })); });

    expect(onSelect).toHaveBeenCalledTimes(1);
    const record = onSelect.mock.calls[0][0];
    expect(record.recordType).toBe('Place');
    expect(record.fields.placeName.value).toBe('Samarra');
    expect(created).toContain(record);
    expect(onClose).toHaveBeenCalled();
  });
});

describe('FreeformPlaceLookupSheet', () => {
  it('still emits the flattened payload Places.onCreatePlace consumes', async () => {
    const onApply = vi.fn();
    const { view, map } = await renderSheet(<FreeformPlaceLookupSheet onApply={onApply} onCancel={() => {}} />);

    await act(async () => {
      fireEvent.change(view.getByLabelText(/Place name/), { target: { value: 'Samarra' } });
    });
    // The structured fields the old sheet owned are the selector's detail block.
    await act(async () => {
      fireEvent.change(view.getByLabelText(/Country/), { target: { value: 'Iraq' } });
      fireEvent.change(view.getByLabelText(/ISO code/), { target: { value: 'iq' } });
    });
    // …and the position can now come from the map instead of two typed numbers.
    await act(async () => { map.emit('click', { lngLat: { lng: 43.874578, lat: 34.198442 } }); });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Save place' })); });

    expect(onApply).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Samarra',
      displayName: 'Samarra, Iraq',
      country: 'Iraq',
      countryCode: 'IQ',
      latitude: 34.198442,
      longitude: 43.874578,
      source: 'freeform',
    }));
    // Reporting only — the record is written by the caller, as before.
    expect(created).toEqual([]);
  });
});

describe('PlaceLookupCandidateSheet', () => {
  const candidate = {
    candidateId: 'c1',
    name: 'Kut',
    displayName: 'Kut, Wasit, Iraq',
    latitude: 32.512363,
    longitude: 45.818928,
    provider: 'nominatim',
    providerId: 'node:1',
    geoNameID: '99532',
    featureClass: 'place',
    featureCode: 'city',
    hierarchy: [],
    components: { place: 'Kut', country: 'Iraq' },
    nameForms: [{ name: 'Kut', language: '', kind: 'preferred' }],
  };

  it('still applies { candidate, chosenName }', async () => {
    const onApply = vi.fn();
    const { view } = await renderSheet(
      <PlaceLookupCandidateSheet query="Kut" candidates={[candidate]} onApply={onApply} onCancel={() => {}} />,
    );

    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Apply Candidate' })); });

    expect(onApply).toHaveBeenCalledWith({
      candidate: expect.objectContaining({ candidateId: 'c1', latitude: 32.512363, longitude: 45.818928 }),
      chosenName: 'Kut',
    });
  });

  it('carries a dragged pin back on the candidate, so the batch flow saves the adjusted spot', async () => {
    const onApply = vi.fn();
    const { view } = await renderSheet(
      <PlaceLookupCandidateSheet query="Kut" candidates={[candidate]} onApply={onApply} onCancel={() => {}} />,
    );

    await act(async () => { livePin().dragTo(45.9, 32.6); });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Apply Candidate' })); });

    const applied = onApply.mock.calls[0][0].candidate;
    expect(applied.latitude).toBe(32.6);
    expect(applied.longitude).toBe(45.9);
    // Identity is preserved so the caller still records which provider matched.
    expect(applied.providerId).toBe('node:1');
    expect(applied.geoNameID).toBe('99532');
  });

  it('turns a hand-dropped pin into a candidate-shaped result when the geocoder found nothing', async () => {
    const onApply = vi.fn();
    const { view, map } = await renderSheet(
      <PlaceLookupCandidateSheet query="Al Hayy" candidates={[]} onApply={onApply} onCancel={() => {}} />,
    );

    await act(async () => { map.emit('click', { lngLat: { lng: 46.043611, lat: 32.171389 } }); });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Apply Candidate' })); });

    expect(onApply).toHaveBeenCalledWith({
      candidate: expect.objectContaining({ provider: 'manual', latitude: 32.171389, longitude: 46.043611 }),
      chosenName: 'Al Hayy',
    });
  });
});
