import { describe, expect, it } from 'vitest';
import {
  computePlaceCoordinateCoverage,
  countEventsWithPlace,
  lookupProviderLabel,
  placeLookupProvider,
} from './placeCoordinateCoverage.js';

const field = (value) => ({ value });

function place(recordName, fields = {}) {
  return { recordName, recordType: 'Place', fields };
}

function coordinate(recordName, placeId, latitude, longitude) {
  return {
    recordName,
    recordType: 'Coordinate',
    fields: {
      place: field(`${placeId}---Place`),
      latitude: field(latitude),
      longitude: field(longitude),
    },
  };
}

describe('place coordinate coverage', () => {
  it('counts the places a map could actually draw', () => {
    const coverage = computePlaceCoordinateCoverage(
      [place('p1', { placeName: field('Paris') }), place('p2', { placeName: field('Beirut') })],
      [coordinate('c1', 'p1', 48.85, 2.35)],
    );
    expect(coverage).toMatchObject({ total: 2, plotted: 1, missing: 1, lookupable: 1 });
    expect(coverage.missingPlaces).toEqual([{ recordName: 'p2', label: 'Beirut' }]);
  });

  // The bug this function exists to end: the batch sheet used to treat the mere
  // existence of a linked Coordinate as "done", so a row with blank values was
  // invisible on the map and absent from the list of things to fix.
  it('does not count a Coordinate record with no usable values', () => {
    const coverage = computePlaceCoordinateCoverage(
      [place('p1', { placeName: field('Nowhere'), coordinate: field('c1---Coordinate') })],
      [{ recordName: 'c1', recordType: 'Coordinate', fields: { place: field('p1---Place'), latitude: field(''), longitude: field('') } }],
    );
    expect(coverage.missing).toBe(1);
    expect(coverage.plotted).toBe(0);
  });

  it('accepts string coordinates and coordinates stored on the Place itself', () => {
    const coverage = computePlaceCoordinateCoverage([
      place('p1', { placeName: field('Old import'), latitude: field('33.89'), longitude: field('35.50') }),
      place('p2', { placeName: field('Linked'), coordinate: field('c9---Coordinate') }),
    ], [
      { recordName: 'c9', recordType: 'Coordinate', fields: { latitude: field('51.5'), longitude: field('-0.12') } },
    ]);
    expect(coverage).toMatchObject({ total: 2, plotted: 2, missing: 0, lookupable: 0 });
  });

  it('separates the unplotted places that cannot be looked up at all', () => {
    const coverage = computePlaceCoordinateCoverage([place('p1', {}), place('p2', { placeName: field('Tyre') })], []);
    expect(coverage.missing).toBe(2);
    expect(coverage.lookupable).toBe(1);
  });

  it('reports nothing missing for a fully geocoded tree', () => {
    const coverage = computePlaceCoordinateCoverage(
      [place('p1', { placeName: field('Paris') })],
      [coordinate('c1', 'p1', 48.85, 2.35)],
    );
    expect(coverage).toMatchObject({ missing: 0, lookupable: 0, missingPlaces: [] });
  });

  it('treats an empty tree as nothing to nag about', () => {
    expect(computePlaceCoordinateCoverage([], [])).toMatchObject({ total: 0, plotted: 0, missing: 0 });
  });
});

describe('lookup provenance', () => {
  it('reads the provider stamped by whichever lookup wrote the coordinate', () => {
    expect(placeLookupProvider(place('p1', { lookupProvider: field('nominatim') }))).toBe('nominatim');
    expect(placeLookupProvider(place('p2', {}))).toBe('');
    expect(lookupProviderLabel('nominatim')).toBe('OpenStreetMap Nominatim');
    expect(lookupProviderLabel('offline-geonames')).toBe('an installed GeoNames package');
    // An unknown provider is shown as written rather than swallowed.
    expect(lookupProviderLabel('some-future-service')).toBe('some-future-service');
  });
});

describe('countEventsWithPlace', () => {
  it('counts events naming a place through either reference field', () => {
    const events = [
      { fields: { place: field('p1---Place') } },
      { fields: { assignedPlace: field('p2---Place') } },
      { fields: { date: field('1900') } },
    ];
    expect(countEventsWithPlace(events)).toBe(2);
    expect(countEventsWithPlace(events, events)).toBe(4);
    expect(countEventsWithPlace(undefined, [])).toBe(0);
  });
});
