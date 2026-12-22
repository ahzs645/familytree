import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyPlaceLookupCandidate,
  buildCoordinateRecord,
  candidateDisplayName,
  configureGeocoderThrottle,
  GEOCODER_MIN_INTERVAL_MS,
  isGeocoderRateLimit,
  lookupPlaceCandidates,
  normalizeNominatimCandidate,
  normalizeOfflineCandidate,
} from './placeGeocoding.js';
import { readCoordinateValues } from '../components/places/placeCoordinates.js';

// The offline package store is IndexedDB-backed; with none installed the search
// rejects, which is the path that falls through to the network provider.
vi.mock('./geographicPackages.js', () => ({
  searchInstalledGeographicPackages: async () => [],
  findInstalledGeoName: async () => null,
}));

describe('place lookup candidate normalization', () => {
  it('keeps Nominatim feature, hierarchy, population, and multilingual names', () => {
    const candidate = normalizeNominatimCandidate({
      osm_type: 'node',
      osm_id: 1,
      lat: '51.5',
      lon: '-0.12',
      class: 'amenity',
      type: 'place_of_worship',
      display_name: "St Paul's Cathedral, London, England, United Kingdom",
      namedetails: { name: "St Paul's Cathedral", 'name:fr': 'Cathédrale Saint-Paul', old_name: 'Old St Paul’s' },
      extratags: { population: '1200', geonames: '1234' },
      address: { amenity: "St Paul's Cathedral", city: 'London', state: 'England', country: 'United Kingdom' },
    });

    expect(candidate).toMatchObject({ featureClass: 'amenity', featureCode: 'place_of_worship', population: 1200, geoNameID: '1234' });
    expect(candidate.hierarchy.map((item) => item.value)).toEqual(['London', 'England', 'United Kingdom']);
    expect(candidate.nameForms).toContainEqual(expect.objectContaining({ name: 'Cathédrale Saint-Paul', language: 'fr' }));
  });

  it('builds a full chosen-name display and applies lookup identity fields', () => {
    const candidate = normalizeOfflineCandidate({
      packageId: 'europe',
      geonameId: '2643743',
      name: 'London',
      alternateNames: [{ name: 'Londres', language: 'fr' }],
      latitude: 51.5,
      longitude: -0.12,
      featureClass: 'P',
      featureCode: 'PPLC',
      admin1Name: 'England',
      countryName: 'United Kingdom',
    });
    expect(candidateDisplayName(candidate, 'Londres')).toBe('Londres, England, United Kingdom');

    const record = { recordName: 'place-1', recordType: 'Place', fields: { place: { value: 'London', type: 'STRING' } } };
    const applied = applyPlaceLookupCandidate(record, candidate, 'Londres');
    expect(applied.fields.place.value).toBe('Londres');
    expect(applied.fields.placeName.value).toBe('Londres, England, United Kingdom');
    expect(applied.fields.geonameID.value).toBe('2643743');
    expect(applied.fields.lookupProvider.value).toBe('offline-geonames');
  });
});

/**
 * Nominatim's usage policy is an absolute maximum of one request per second,
 * and going over gets the IP blocked rather than throttled. The batch paths
 * call `lookupPlaceCandidates` in a loop of up to 50, so the spacing has to be
 * enforced by the module, not by whoever remembers to sleep.
 */
describe('network geocoder rate limiting', () => {
  const nominatimRow = {
    osm_type: 'node', osm_id: 7, lat: '48.85', lon: '2.35', display_name: 'Paris, France', address: { city: 'Paris' },
  };

  beforeEach(() => {
    configureGeocoderThrottle({ minIntervalMs: 40 });
  });

  afterEach(() => {
    configureGeocoderThrottle();
    vi.unstubAllGlobals();
  });

  it('defaults to at least a second between network calls', () => {
    expect(GEOCODER_MIN_INTERVAL_MS).toBeGreaterThanOrEqual(1000);
  });

  it('spaces consecutive lookups instead of bursting', async () => {
    const calledAt = [];
    vi.stubGlobal('fetch', async () => {
      calledAt.push(Date.now());
      return { ok: true, status: 200, json: async () => [nominatimRow] };
    });

    await lookupPlaceCandidates('Paris');
    await lookupPlaceCandidates('Beirut');
    await lookupPlaceCandidates('Tyre');

    expect(calledAt).toHaveLength(3);
    expect(calledAt[1] - calledAt[0]).toBeGreaterThanOrEqual(30);
    expect(calledAt[2] - calledAt[1]).toBeGreaterThanOrEqual(30);
  });

  // Two lookups started in the same tick both read the same elapsed time, so a
  // bare "check the clock" throttle lets them through together.
  it('spaces lookups started concurrently', async () => {
    const calledAt = [];
    vi.stubGlobal('fetch', async () => {
      calledAt.push(Date.now());
      return { ok: true, status: 200, json: async () => [nominatimRow] };
    });

    await Promise.all([
      lookupPlaceCandidates('Paris'),
      lookupPlaceCandidates('Beirut'),
    ]);

    expect(calledAt).toHaveLength(2);
    expect(calledAt[1] - calledAt[0]).toBeGreaterThanOrEqual(30);
  });

  it('marks 429 and 403 as "stop asking", and other statuses as a plain failure', async () => {
    for (const status of [429, 403]) {
      vi.stubGlobal('fetch', async () => ({ ok: false, status, json: async () => ({}) }));
      const error = await lookupPlaceCandidates('Paris').catch((e) => e);
      expect(isGeocoderRateLimit(error)).toBe(true);
      expect(error.status).toBe(status);
      expect(error.message).toMatch(/rate limiting/i);
    }

    vi.stubGlobal('fetch', async () => ({ ok: false, status: 500, json: async () => ({}) }));
    const serverError = await lookupPlaceCandidates('Paris').catch((e) => e);
    expect(isGeocoderRateLimit(serverError)).toBe(false);
    expect(serverError.status).toBe(500);
  });

  it('does not treat an offline transport failure as a rate limit', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    const error = await lookupPlaceCandidates('Paris').catch((e) => e);
    expect(isGeocoderRateLimit(error)).toBe(false);
    expect(error).toBeInstanceOf(TypeError);
  });

  it('never asks the network for an empty query', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect(await lookupPlaceCandidates('   ')).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('coordinate records built from a geocoder candidate', () => {
  // The app reads the decimal pair; MacFamilyTree reads ZCOORDINATE's
  // degrees/minutes/seconds/hemisphere columns. A record carrying only the
  // former is invisible on the other side of a round trip.
  it('writes the DMS columns alongside the decimal pair', () => {
    const record = buildCoordinateRecord('place-1', {
      latitude: 33.340556,
      longitude: 44.400879,
      provider: 'nominatim',
      providerId: '98182',
    });
    expect(record.fields.latitude.value).toBe(33.340556);
    expect(record.fields.latitudeDegrees.value).toBe(33);
    expect(record.fields.latitudeMinutes.value).toBe(20);
    expect(record.fields.latitudeIsSouth.value).toBe(0);
    expect(record.fields.longitudeDegrees.value).toBe(44);
    expect(record.fields.longitudeIsWest.value).toBe(0);
    expect(readCoordinateValues(record)).toEqual({ latitude: 33.340556, longitude: 44.400879 });
  });

  it('records the hemisphere as a flag, not a sign, in the DMS columns', () => {
    const record = buildCoordinateRecord('place-2', { latitude: -33.86882, longitude: -151.20929 });
    expect(record.fields.latitudeDegrees.value).toBe(33);
    expect(record.fields.latitudeIsSouth.value).toBe(1);
    expect(record.fields.longitudeDegrees.value).toBe(151);
    expect(record.fields.longitudeIsWest.value).toBe(1);
    expect(readCoordinateValues(record)).toEqual({ latitude: -33.86882, longitude: -151.20929 });
  });

  it('still produces a usable record when a candidate has no position', () => {
    const record = buildCoordinateRecord('place-3', { latitude: null, longitude: null });
    expect(record.recordType).toBe('Coordinate');
    expect(record.fields.latitudeDegrees).toBeUndefined();
  });
});
