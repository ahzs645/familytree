// @vitest-environment jsdom
/**
 * The batch lookup is the only bulk write in the app that calls a remote
 * service, guesses, and puts the guess on a real record. These tests pin the
 * parts of that bargain the UI owes the user: it says nothing when there is
 * nothing to fix, it stops rather than grinds when the service is gone or has
 * told us to back off, it can be stopped by hand, and it leaves a trail of what
 * it wrote and where to go and look at it.
 */
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const field = (value) => ({ value });

const { db, lookupPlaceCandidates, saveWithChangeLog, createWithChangeLog } = vi.hoisted(() => ({
  db: { Place: [], Coordinate: [] },
  lookupPlaceCandidates: vi.fn(),
  saveWithChangeLog: vi.fn(async (record) => record),
  createWithChangeLog: vi.fn(async (record) => record),
}));

vi.mock('../lib/data/AppDataClient.js', () => ({
  getAppDataClient: () => ({
    records: {
      query: async (type) => ({ records: db[type] || [] }),
      get: async (recordName) => db.Place.find((place) => place.recordName === recordName) || null,
    },
    meta: { get: async () => null, set: async () => {} },
  }),
}));

vi.mock('../lib/changeLog.js', () => ({ saveWithChangeLog }));
vi.mock('../lib/recordWrite.js', () => ({ createWithChangeLog }));
vi.mock('../lib/geographicPackages.js', () => ({
  searchInstalledGeographicPackages: async () => [],
  findInstalledGeoName: async () => null,
}));

vi.mock('../lib/placeGeocoding.js', async (importOriginal) => ({
  ...(await importOriginal()),
  lookupPlaceCandidates,
  getMapPreferences: async () => ({ batchLimit: 10 }),
}));

// The real chooser renders a MapLibre map, which jsdom has no WebGL for. What
// matters here is only that a candidate is never applied without one.
vi.mock('./PlaceLookupCandidateSheet.jsx', () => ({
  PlaceLookupCandidateSheet: ({ candidates, onApply, onCancel }) => (
    <div>
      <button type="button" onClick={() => onApply({ candidate: candidates[0], chosenName: candidates[0].name })}>
        apply-candidate
      </button>
      <button type="button" onClick={onCancel}>cancel-candidate</button>
    </div>
  ),
}));

const { BatchPlaceLookupSheet } = await import('./BatchPlaceLookupSheet.jsx');
const { LocalizationProvider } = await import('../contexts/LocalizationContext.jsx');

function place(recordName, name) {
  return { recordName, recordType: 'Place', fields: { placeName: field(name) } };
}

function candidate(name, latitude, longitude) {
  return { name, latitude, longitude, provider: 'nominatim', providerId: 'node:1', components: {}, hierarchy: [] };
}

async function renderSheet(props = {}) {
  let utils;
  await act(async () => {
    utils = render(
      <MemoryRouter>
        <LocalizationProvider>
          <BatchPlaceLookupSheet onClose={() => {}} lookupIntervalMs={0} {...props} />
        </LocalizationProvider>
      </MemoryRouter>,
    );
  });
  return within(utils.container);
}

const runButton = (view) => view.getByRole('button', { name: /Review \d+ places|Continue with/ });

beforeEach(() => {
  db.Place = [];
  db.Coordinate = [];
  lookupPlaceCandidates.mockReset();
  saveWithChangeLog.mockClear();
  createWithChangeLog.mockClear();
});

afterEach(cleanup);

describe('a tree where every place already has coordinates', () => {
  it('offers no work and nothing to run', async () => {
    db.Place = [place('p1', 'Paris'), place('p2', 'Beirut')];
    db.Coordinate = [
      { recordName: 'c1', recordType: 'Coordinate', fields: { place: field('p1---Place'), latitude: field(48.85), longitude: field(2.35) } },
      { recordName: 'c2', recordType: 'Coordinate', fields: { place: field('p2---Place'), latitude: field(33.89), longitude: field(35.5) } },
    ];
    const view = await renderSheet();

    expect(view.getByText('Every place already has coordinates.')).toBeTruthy();
    expect(view.queryByText(/Nominatim/)).toBeNull();
    expect(runButton(view).disabled).toBe(true);
    expect(lookupPlaceCandidates).not.toHaveBeenCalled();
  });

  // The map and the batch sheet have to agree on what "has coordinates" means,
  // or a place is unfixable in the one place that could fix it.
  it('still lists a place whose Coordinate row is blank', async () => {
    db.Place = [{ ...place('p1', 'Paris'), fields: { ...place('p1', 'Paris').fields, coordinate: field('c1---Coordinate') } }];
    db.Coordinate = [{ recordName: 'c1', recordType: 'Coordinate', fields: { place: field('p1---Place'), latitude: field(''), longitude: field('') } }];
    const view = await renderSheet();

    expect(view.queryByText('Every place already has coordinates.')).toBeNull();
    expect(view.getByText('Paris')).toBeTruthy();
  });
});

describe('when the geocoding service cannot be reached', () => {
  beforeEach(() => {
    db.Place = [place('p1', 'Alpha'), place('p2', 'Beta'), place('p3', 'Gamma')];
  });

  it('stops the whole run, says so once, and leaves the records alone', async () => {
    lookupPlaceCandidates.mockRejectedValue(new TypeError('Failed to fetch'));
    const view = await renderSheet();
    await act(async () => { fireEvent.click(runButton(view)); });

    // One attempt, not one per place: the same blocked network that kills the
    // basemap would otherwise paint every row red in turn.
    expect(lookupPlaceCandidates).toHaveBeenCalledTimes(1);
    const alert = view.getByRole('alert');
    expect(alert.textContent).toMatch(/Could not reach the place lookup service/);
    expect(alert.textContent).toMatch(/Nothing was changed/);
    expect(saveWithChangeLog).not.toHaveBeenCalled();
    expect(createWithChangeLog).not.toHaveBeenCalled();
    // Re-runnable the moment the network is back.
    expect(runButton(view).disabled).toBe(false);
  });

  it('reports a rate limit as its own thing and stops', async () => {
    const rateLimited = Object.assign(new Error('Place lookup is rate limiting this app (HTTP 429).'), {
      status: 429,
      rateLimited: true,
    });
    lookupPlaceCandidates.mockRejectedValue(rateLimited);
    const view = await renderSheet();
    await act(async () => { fireEvent.click(runButton(view)); });

    expect(lookupPlaceCandidates).toHaveBeenCalledTimes(1);
    expect(view.getByRole('alert').textContent).toMatch(/rate limiting this app/i);
  });

  it('keeps going when a single place merely fails', async () => {
    lookupPlaceCandidates
      .mockRejectedValueOnce(Object.assign(new Error('Place lookup failed (500)'), { status: 500 }))
      .mockResolvedValue([]);
    const view = await renderSheet();
    await act(async () => { fireEvent.click(runButton(view)); });

    expect(lookupPlaceCandidates).toHaveBeenCalledTimes(3);
    expect(view.queryByRole('alert')).toBeNull();
    expect(view.getByText('1 errors')).toBeTruthy();
  });
});

describe('running the batch', () => {
  it('can be stopped, and leaves the places it never reached untouched', async () => {
    db.Place = [place('p1', 'Alpha'), place('p2', 'Beta')];
    let release;
    lookupPlaceCandidates.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    const view = await renderSheet();
    await act(async () => { fireEvent.click(runButton(view)); });

    expect(view.getByRole('progressbar')).toBeTruthy();
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'Stop' })); });
    await act(async () => { release([]); });

    expect(lookupPlaceCandidates).toHaveBeenCalledTimes(1);
    expect(view.getByText(/Stopped after 0 places/)).toBeTruthy();
    expect(runButton(view).disabled).toBe(false);
  });

  it('writes nothing until a candidate is chosen, then says what it wrote', async () => {
    db.Place = [place('p1', 'Alpha')];
    lookupPlaceCandidates.mockResolvedValue([candidate('Alpha, France', 48.85, 2.35)]);
    const view = await renderSheet();

    await act(async () => { fireEvent.click(runButton(view)); });
    // Parked on the review sheet with nothing written yet.
    expect(saveWithChangeLog).not.toHaveBeenCalled();

    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'apply-candidate' })); });

    expect(createWithChangeLog).toHaveBeenCalledTimes(1);
    expect(saveWithChangeLog).toHaveBeenCalledTimes(1);
    expect(view.getByText('Coordinates written for 1 places')).toBeTruthy();
    expect(view.getByText(/Alpha → Alpha, France \(48\.8500, 2\.3500\) from OpenStreetMap Nominatim/)).toBeTruthy();
    // A wrong guess has to be findable afterwards.
    const link = view.getByRole('link', { name: 'Show looked-up places on the map' });
    expect(link.getAttribute('href')).toBe('/map?source=lookup');
  });

  it('skips a place when the reviewer declines the candidate', async () => {
    db.Place = [place('p1', 'Alpha')];
    lookupPlaceCandidates.mockResolvedValue([candidate('Somewhere else', 1, 2)]);
    const view = await renderSheet();

    await act(async () => { fireEvent.click(runButton(view)); });
    await act(async () => { fireEvent.click(view.getByRole('button', { name: 'cancel-candidate' })); });

    expect(saveWithChangeLog).not.toHaveBeenCalled();
    expect(view.getByText('1 skipped')).toBeTruthy();
  });

  it('says out loud that the lookups are remote, paced, and guesses', async () => {
    db.Place = [place('p1', 'Alpha')];
    const view = await renderSheet();
    expect(view.getByText(/Nominatim service at about one place per second/)).toBeTruthy();
    expect(view.getByText(/a match is a guess/)).toBeTruthy();
  });
});
