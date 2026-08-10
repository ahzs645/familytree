// @vitest-environment jsdom
/**
 * The flat map on the reference tree: 18 places, 8 of them with coordinates.
 *
 * The count line was always arithmetically right and completely inert — it
 * named a problem and offered no way out, while the largest region on the
 * screen said only "No coordinates available". These tests pin the two things
 * that changed: the shortfall is now something you can act on, and it says
 * nothing at all to a tree that has no shortfall.
 */
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const field = (value) => ({ value });

const { store } = vi.hoisted(() => ({ store: { Place: [], Coordinate: [], PersonEvent: [], FamilyEvent: [], Family: [] } }));

vi.mock('../lib/data/useRecords.js', () => ({
  useRecords: (type) => ({ records: store[type] || [], loading: false, reload: () => {} }),
  queryAllRecords: async (type) => store[type] || [],
  invalidateRecords: () => {},
}));

// MapLibre needs WebGL. Only the wrapper's inputs matter here.
vi.mock('../components/ui/Map.jsx', () => ({
  Map: ({ markers, emptyMessage }) => (
    <div data-testid="basemap" data-markers={markers.length}>
      {emptyMessage ? <div>{emptyMessage}</div> : null}
      {markers.map((marker) => <div key={marker.id} data-testid="marker">{marker.popup}</div>)}
    </div>
  ),
}));

vi.mock('../components/BatchPlaceLookupSheet.jsx', () => ({
  BatchPlaceLookupSheet: ({ onClose }) => (
    <div role="dialog" aria-label="Batch place lookup">
      <button type="button" onClick={onClose}>close-batch</button>
    </div>
  ),
}));

const { default: MapView } = await import('./MapView.jsx');
const { LocalizationProvider } = await import('../contexts/LocalizationContext.jsx');
const { MISSING_COORDINATES_DISMISS_KEY } = await import('../components/PlaceCoordinateCoverage.jsx');

function place(recordName, name, extra = {}) {
  return { recordName, recordType: 'Place', fields: { placeName: field(name), ...extra } };
}

function coordinate(recordName, placeId, lat, lng) {
  return {
    recordName,
    recordType: 'Coordinate',
    fields: { place: field(`${placeId}---Place`), latitude: field(lat), longitude: field(lng) },
  };
}

/** 18 places, 8 with coordinates — the shape of the reference import. */
function referenceTree() {
  const places = [];
  const coordinates = [];
  for (let i = 0; i < 18; i += 1) {
    places.push(place(`p${i}`, `Place ${i}`));
    if (i < 8) coordinates.push(coordinate(`c${i}`, `p${i}`, 40 + i, 10 + i));
  }
  return { places, coordinates };
}

async function renderMap(route = '/map') {
  let utils;
  await act(async () => {
    utils = render(
      <MemoryRouter initialEntries={[route]}>
        <LocalizationProvider>
          <MapView />
        </LocalizationProvider>
      </MemoryRouter>,
    );
  });
  return within(utils.container);
}

beforeEach(() => {
  const { places, coordinates } = referenceTree();
  store.Place = places;
  store.Coordinate = coordinates;
  store.PersonEvent = [];
  store.FamilyEvent = [];
  store.Family = [];
  window.localStorage.removeItem(MISSING_COORDINATES_DISMISS_KEY);
});

afterEach(cleanup);

describe('a tree with places the map cannot draw', () => {
  it('turns the count into something the user can act on', async () => {
    const view = await renderMap();
    expect(view.getByText('8 of 18 places plotted')).toBeTruthy();

    const chip = view.getByRole('button', { name: '10 places have no coordinates' });
    expect(chip.title).toMatch(/shown for review before anything is saved/);

    await act(async () => { fireEvent.click(chip); });
    expect(view.getByRole('dialog', { name: 'Batch place lookup' })).toBeTruthy();
  });

  it('keeps the map itself when there is still something to show', async () => {
    const view = await renderMap();
    expect(view.getByTestId('basemap').getAttribute('data-markers')).toBe('8');
    expect(view.queryByRole('heading', { name: 'Nothing to plot yet' })).toBeNull();
  });
});

describe('a tree where nothing at all can be drawn', () => {
  beforeEach(() => { store.Coordinate = []; });

  it('explains the empty region instead of captioning it', async () => {
    const view = await renderMap();
    expect(view.getByRole('heading', { name: 'Nothing to plot yet' })).toBeTruthy();
    expect(view.getByText(/None of the 18 places in this tree have coordinates/)).toBeTruthy();
    expect(view.getByRole('button', { name: /Find missing coordinates/ })).toBeTruthy();
    expect(view.getByRole('link', { name: 'Open Places' }).getAttribute('href')).toBe('/places');
    // Not said twice: the map's own one-line caption stands down.
    expect(view.queryByText(/No coordinates available/)).toBeNull();
  });

  // A deliberately sparse tree should not be scolded on every visit.
  it('can be told to stop offering, and keeps the quiet route back in', async () => {
    const view = await renderMap();
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Hide this suggestion' })); });

    expect(view.queryByRole('heading', { name: 'Nothing to plot yet' })).toBeNull();
    expect(view.getByRole('button', { name: '18 places have no coordinates' })).toBeTruthy();
    expect(window.localStorage.getItem(MISSING_COORDINATES_DISMISS_KEY)).toBe('true');

    cleanup();
    const revisited = await renderMap();
    expect(revisited.queryByRole('heading', { name: 'Nothing to plot yet' })).toBeNull();
    // The map's own caption comes back once the richer panel is gone.
    expect(revisited.getByText(/No coordinates available/)).toBeTruthy();
  });
});

describe('a tree where every place is already geocoded', () => {
  beforeEach(() => {
    store.Place = [place('p1', 'Paris'), place('p2', 'Beirut')];
    store.Coordinate = [coordinate('c1', 'p1', 48.85, 2.35), coordinate('c2', 'p2', 33.89, 35.5)];
  });

  it('says none of it', async () => {
    const view = await renderMap();
    expect(view.getByText('2 of 2 places plotted')).toBeTruthy();
    expect(view.queryByText(/have no coordinates/)).toBeNull();
    expect(view.queryByRole('heading', { name: 'Nothing to plot yet' })).toBeNull();
    expect(view.queryByRole('button', { name: /Find missing coordinates/ })).toBeNull();
  });

  it('says none of it for an empty tree either', async () => {
    store.Place = [];
    store.Coordinate = [];
    const view = await renderMap();
    expect(view.getByText('No places in this tree yet')).toBeTruthy();
    expect(view.queryByText(/have no coordinates/)).toBeNull();
    expect(view.queryByRole('heading', { name: 'Nothing to plot yet' })).toBeNull();
  });
});

describe('telling a guessed coordinate from a recorded one', () => {
  beforeEach(() => {
    store.Place = [
      place('p1', 'Paris', { lookupProvider: field('nominatim') }),
      place('p2', 'Beirut'),
    ];
    store.Coordinate = [coordinate('c1', 'p1', 48.85, 2.35), coordinate('c2', 'p2', 33.89, 35.5)];
  });

  it('names the service in the marker and offers a review pass', async () => {
    const view = await renderMap();
    expect(view.getByText('Paris — coordinates from OpenStreetMap Nominatim')).toBeTruthy();
    expect(view.getByText('Beirut')).toBeTruthy();
    expect(view.getByRole('button', { name: 'Review 1 looked-up' })).toBeTruthy();
  });

  it('narrows to just the looked-up places, and back again', async () => {
    const view = await renderMap('/map?source=lookup');
    expect(view.getByTestId('basemap').getAttribute('data-markers')).toBe('1');
    expect(view.getByText('1 places whose coordinates came from a lookup service')).toBeTruthy();
    expect(view.getByRole('button', { name: 'Show all places' })).toBeTruthy();
  });

  it('offers no review pass when no coordinate came from a lookup', async () => {
    store.Place = [place('p1', 'Paris'), place('p2', 'Beirut')];
    const view = await renderMap();
    expect(view.queryByRole('button', { name: /Review .* looked-up/ })).toBeNull();
  });
});
