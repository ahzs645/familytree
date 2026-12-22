// @vitest-environment jsdom
/**
 * /map, /globe and /maps-diagram are three tabs of one set, so they
 * have to share this too: one control saying how many places cannot be drawn
 * and opening the one tool that fixes them. Three routes growing three slightly
 * different versions of the same idea is the failure this pins shut.
 *
 * The globe and the statistic map plot *events*, not places, so they also have
 * to be honest about which kind of emptiness they are looking at: an empty
 * globe because no event names a place is not a coordinates problem, and
 * sending the user to the geocoder for it would be sending them to fix the
 * wrong thing.
 */
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const field = (value) => ({ value });

const { store } = vi.hoisted(() => ({
  store: {
    Place: [], Coordinate: [], PersonEvent: [], FamilyEvent: [], Person: [],
    Family: [], ChildRelation: [], PersonGroupRelation: [],
  },
}));

vi.mock('../lib/data/useRecords.js', () => ({
  useRecords: (type) => ({ records: store[type] || [], loading: false, reload: () => {} }),
  queryAllRecords: async (type) => store[type] || [],
  invalidateRecords: () => {},
}));

vi.mock('../components/map/Map.jsx', () => ({
  Map: ({ markers = [], bounds, emptyMessage }) => (
    <div data-testid="basemap" data-markers={markers.length} data-bounds={JSON.stringify(bounds ?? null)}>{emptyMessage || ''}</div>
  ),
}));

vi.mock('../components/BatchPlaceLookupSheet.jsx', () => ({
  BatchPlaceLookupSheet: () => <div role="dialog" aria-label="Batch place lookup" />,
}));

const { default: Globe } = await import('./Globe.jsx');
const { default: MapsDiagram } = await import('./MapsDiagram.jsx');
const { default: MapView } = await import('./MapView.jsx');
const { LocalizationProvider } = await import('../contexts/LocalizationContext.jsx');
const { PageMetaProvider } = await import('../contexts/PageMetaContext.jsx');
const { MISSING_COORDINATES_DISMISS_KEY } = await import('../components/PlaceCoordinateCoverage.jsx');

function place(recordName, name) {
  return { recordName, recordType: 'Place', fields: { placeName: field(name) } };
}

function coordinate(recordName, placeId, lat, lng) {
  return {
    recordName,
    recordType: 'Coordinate',
    fields: { place: field(`${placeId}---Place`), latitude: field(lat), longitude: field(lng) },
  };
}

function personEvent(recordName, placeId) {
  return {
    recordName,
    recordType: 'PersonEvent',
    fields: {
      person: field('person-1---Person'),
      eventType: field('Birth'),
      date: field('1900'),
      ...(placeId ? { place: field(`${placeId}---Place`) } : {}),
    },
  };
}

async function renderRoute(Component) {
  let utils;
  await act(async () => {
    utils = render(
      <MemoryRouter initialEntries={['/map']}>
        <LocalizationProvider>
          <PageMetaProvider>
            <Component />
          </PageMetaProvider>
        </LocalizationProvider>
      </MemoryRouter>,
    );
  });
  return within(utils.container);
}

const ROUTES = [['/map', MapView], ['/globe', Globe], ['/maps-diagram', MapsDiagram]];

beforeEach(() => {
  // jsdom has no matchMedia; useIsMobile asks for one on the globe and the
  // statistic map. Desktop is the layout these assertions describe.
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }),
  });
  store.Place = [place('p1', 'Paris'), place('p2', 'Beirut'), place('p3', 'Tyre')];
  store.Coordinate = [coordinate('c1', 'p1', 48.85, 2.35)];
  store.PersonEvent = [personEvent('e1', 'p1'), personEvent('e2', 'p2')];
  store.FamilyEvent = [];
  store.Person = [{ recordName: 'person-1', recordType: 'Person', fields: { firstName: field('Ada') } }];
  store.Family = [];
  store.ChildRelation = [];
  store.PersonGroupRelation = [];
  window.localStorage.removeItem(MISSING_COORDINATES_DISMISS_KEY);
});

afterEach(cleanup);

describe.each(ROUTES)('%s', (path, Component) => {
  it('offers the same control, worded the same way', async () => {
    const view = await renderRoute(Component);
    const chip = view.getByRole('button', { name: '2 places have no coordinates' });
    expect(chip.className).toContain('h-8');
  });

  it('offers nothing once every place is geocoded', async () => {
    store.Coordinate = [
      coordinate('c1', 'p1', 48.85, 2.35),
      coordinate('c2', 'p2', 33.89, 35.5),
      coordinate('c3', 'p3', 33.27, 35.2),
    ];
    const view = await renderRoute(Component);
    expect(view.queryByText(/have no coordinates/)).toBeNull();
    expect(view.queryByRole('heading', { name: 'Nothing to plot yet' })).toBeNull();
  });
});

describe('the event-based maps only blame coordinates when coordinates are to blame', () => {
  it('explains an empty globe whose events all point at unplotted places', async () => {
    store.Coordinate = [];
    const view = await renderRoute(Globe);
    expect(view.getByRole('heading', { name: 'Nothing to plot yet' })).toBeTruthy();
  });

  it('stays out of the way when no event names a place at all', async () => {
    store.Coordinate = [];
    store.PersonEvent = [personEvent('e1', null)];
    const view = await renderRoute(Globe);
    // Still fixable from the toolbar, but the big panel does not claim
    // coordinates are why the globe is empty.
    expect(view.queryByRole('heading', { name: 'Nothing to plot yet' })).toBeNull();
    expect(view.getByRole('button', { name: '3 places have no coordinates' })).toBeTruthy();
    expect(view.getByTestId('basemap').textContent).toMatch(/No event has a place with coordinates yet/);
  });

  it('does the same on the statistic map', async () => {
    store.Coordinate = [];
    const withPlaces = await renderRoute(MapsDiagram);
    expect(withPlaces.getByRole('heading', { name: 'Nothing to plot yet' })).toBeTruthy();

    cleanup();
    store.PersonEvent = [personEvent('e1', null)];
    const withoutPlaces = await renderRoute(MapsDiagram);
    expect(withoutPlaces.queryByRole('heading', { name: 'Nothing to plot yet' })).toBeNull();
    expect(withoutPlaces.getByTestId('basemap').textContent).toMatch(/No event has a place with coordinates yet/);
  });
});

describe('the statistic map', () => {
  it('opens on its events, not on the empty sea between them', async () => {
    store.Coordinate = [coordinate('c1', 'p1', 48.85, 2.35), coordinate('c2', 'p2', 33.89, 35.5)];
    const view = await renderRoute(MapsDiagram);
    expect(JSON.parse(view.getByTestId('basemap').dataset.bounds)).toEqual([[2.35, 33.89], [35.5, 48.85]]);
  });
});
