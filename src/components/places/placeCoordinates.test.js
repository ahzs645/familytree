/**
 * The coordinate round-trip is the part of this feature most likely to be
 * silently wrong: the app reads decimals, MacFamilyTree stores DMS, and a sign
 * that goes missing between them puts a place on the wrong side of the equator
 * without any error to notice.
 */
import { describe, expect, it } from 'vitest';
import {
  coordinateFields,
  coordinateRecordFor,
  coordinatesByPlace,
  decimalToDms,
  dmsToDecimal,
  formatCoordinatePair,
  formatDms,
  hasCoordinateValues,
  normalizeDecimal,
  parseLatitude,
  parseLongitude,
  readCoordinateValues,
} from './placeCoordinates.js';

// Baghdad, the value the reference tree's places are missing. Verified against
// the .mftpkg source: 33°20'26"N 44°24'02"E.
const BAGHDAD = { latitude: 33.340556, longitude: 44.400556 };

describe('decimal ↔ DMS', () => {
  it('splits a decimal into the fields ZCOORDINATE stores', () => {
    // Seconds stay fractional on purpose. 33.340556 is itself a rounded
    // rendering of 33°20'26", so the exact seconds are 26.0016 — writing a
    // whole 26 would quietly move the point every time it was re-saved, and
    // ZLATITUDESECONDS is a DOUBLE precisely so it does not have to.
    expect(decimalToDms(BAGHDAD.latitude)).toEqual({ degrees: 33, minutes: 20, seconds: 26.0016, negative: false });
    expect(decimalToDms(BAGHDAD.longitude)).toEqual({ degrees: 44, minutes: 24, seconds: 2.0016, negative: false });
    // …and they still *display* as the whole seconds a person expects.
    expect(formatCoordinatePair(BAGHDAD.latitude, BAGHDAD.longitude)).toBe(`33°20'26"N 44°24'02"E`);
  });

  it('keeps the magnitudes unsigned and puts the sign in the hemisphere flag', () => {
    // A signed degrees field alongside an isSouth flag would apply the sign
    // twice on the way back in.
    const dms = decimalToDms(-33.856785);
    expect(dms.negative).toBe(true);
    expect(dms.degrees).toBeGreaterThan(0);
    expect(dms.minutes).toBeGreaterThanOrEqual(0);
    expect(dms.seconds).toBeGreaterThanOrEqual(0);
  });

  it('carries seconds and minutes that round up to 60', () => {
    // 12.99999999° is 12°59'59.99996" — rounding the seconds alone yields
    // 12°59'60", which is both wrong to print and wrong to store.
    const dms = decimalToDms(12.99999999);
    expect(dms.seconds).toBeLessThan(60);
    expect(dms.minutes).toBeLessThan(60);
    expect(dmsToDecimal(dms)).toBe(13);
  });

  it('round-trips decimal → DMS → decimal exactly', () => {
    const values = [
      BAGHDAD.latitude, BAGHDAD.longitude,
      0, 0.000001, 1.5, 51.507351, 179.999999, 89.999999, 45.25, 33.340556,
    ];
    for (const value of values) {
      expect(dmsToDecimal(decimalToDms(value))).toBe(value);
    }
  });

  it('keeps the sign of southern and western values through the round-trip', () => {
    const southWest = [
      [-33.856785, -151.215297], // Sydney-ish
      [-1.286389, -36.817223], // mirrored across both axes
      [-0.000001, -0.000001], // just over the line, in both hemispheres
      [-89.999999, -179.999999], // the corners
    ];
    for (const [latitude, longitude] of southWest) {
      const latDms = decimalToDms(latitude);
      const lonDms = decimalToDms(longitude);
      expect(latDms.negative).toBe(true);
      expect(lonDms.negative).toBe(true);
      expect(dmsToDecimal(latDms)).toBe(latitude);
      expect(dmsToDecimal(lonDms)).toBe(longitude);
    }
  });

  it('treats zero as northern / eastern rather than -0', () => {
    expect(decimalToDms(0).negative).toBe(false);
    expect(Object.is(normalizeDecimal(-0), 0)).toBe(true);
    expect(Object.is(dmsToDecimal({ degrees: 0, minutes: 0, seconds: 0, negative: true }), 0)).toBe(true);
  });

  it('reads back what MacFamilyTree wrote', () => {
    // The importer's own conversion (mftpkgExtractor.js) applied to
    // 33°20'26"N 44°24'02"E must agree with this module's.
    const importerLat = (33 + 20 / 60 + 26 / 3600) * 1;
    const importerLon = (44 + 24 / 60 + 2 / 3600) * 1;
    expect(normalizeDecimal(importerLat)).toBe(BAGHDAD.latitude);
    expect(normalizeDecimal(importerLon)).toBe(BAGHDAD.longitude);
  });
});

describe('formatting', () => {
  it('formats the pair the way MacFamilyTree shows it', () => {
    expect(formatCoordinatePair(BAGHDAD.latitude, BAGHDAD.longitude)).toBe(`33°20'26"N 44°24'02"E`);
  });

  it('uses the southern and western hemisphere letters', () => {
    expect(formatDms(-33.856785, 'N', 'S')).toBe(`33°51'24"S`);
    expect(formatDms(-151.215297, 'E', 'W')).toBe(`151°12'55"W`);
  });

  it('returns an empty string rather than NaN for a missing value', () => {
    expect(formatDms(undefined, 'N', 'S')).toBe('');
    expect(formatCoordinatePair(null, 5)).toBe('');
  });
});

describe('parsing user input', () => {
  it('rejects out-of-range values instead of storing them', () => {
    expect(parseLatitude('91')).toBeNull();
    expect(parseLatitude('-91')).toBeNull();
    expect(parseLongitude('181')).toBeNull();
    expect(parseLatitude('45.5')).toBe(45.5);
    expect(parseLongitude('-179.5')).toBe(-179.5);
  });

  it('rejects part-typed values', () => {
    expect(parseLatitude('')).toBeNull();
    expect(parseLatitude('-')).toBeNull();
    expect(parseLatitude('abc')).toBeNull();
  });

  it('rounds onto the stored grid', () => {
    // A raw map click hands back full double precision.
    expect(parseLatitude(33.34055612345678)).toBe(33.340556);
  });
});

describe('Coordinate records', () => {
  it('writes both representations', () => {
    const fields = coordinateFields(BAGHDAD.latitude, BAGHDAD.longitude);
    expect(fields.latitude).toEqual({ value: 33.340556, type: 'DOUBLE' });
    expect(fields.longitude).toEqual({ value: 44.400556, type: 'DOUBLE' });
    expect(fields.latitudeDegrees.value).toBe(33);
    expect(fields.latitudeMinutes.value).toBe(20);
    expect(fields.latitudeSeconds.value).toBe(26.0016);
    expect(fields.latitudeIsSouth).toEqual({ value: 0, type: 'INT64' });
    expect(fields.longitudeDegrees.value).toBe(44);
    expect(fields.longitudeMinutes.value).toBe(24);
    expect(fields.longitudeSeconds.value).toBe(2.0016);
    expect(fields.longitudeIsWest).toEqual({ value: 0, type: 'INT64' });
    // The importer's own DMS → decimal formula, applied to what we just wrote,
    // has to land back on the decimals we started from — that is what makes a
    // .mftpkg round-trip lossless.
    const importerLat = (fields.latitudeDegrees.value + fields.latitudeMinutes.value / 60 + fields.latitudeSeconds.value / 3600)
      * (fields.latitudeIsSouth.value ? -1 : 1);
    expect(normalizeDecimal(importerLat)).toBe(BAGHDAD.latitude);
  });

  it('sets the hemisphere flags for a southern / western place', () => {
    const fields = coordinateFields(-33.856785, -151.215297);
    expect(fields.latitudeIsSouth.value).toBe(1);
    expect(fields.longitudeIsWest.value).toBe(1);
    expect(fields.latitudeDegrees.value).toBe(33);
    expect(fields.longitudeDegrees.value).toBe(151);
  });

  it('survives a write → read → write cycle unchanged', () => {
    const first = coordinateRecordFor({ placeId: 'place-1', ...BAGHDAD });
    const read = readCoordinateValues(first);
    expect(read).toEqual(BAGHDAD);
    const second = coordinateRecordFor({ placeId: 'place-1', ...read, existing: first });
    expect(second.fields).toEqual(first.fields);
    expect(second.recordName).toBe(first.recordName);
  });

  it('reads a record that only carries the DMS columns', () => {
    // What an import of an older .mftpkg looks like if the decimals never made
    // it across.
    const record = {
      recordName: 'coord-1',
      recordType: 'Coordinate',
      fields: {
        latitudeDegrees: { value: 33, type: 'DOUBLE' },
        latitudeMinutes: { value: 20, type: 'DOUBLE' },
        latitudeSeconds: { value: 26, type: 'DOUBLE' },
        latitudeIsSouth: { value: 0, type: 'INT64' },
        longitudeDegrees: { value: 44, type: 'DOUBLE' },
        longitudeMinutes: { value: 24, type: 'DOUBLE' },
        longitudeSeconds: { value: 2, type: 'DOUBLE' },
        longitudeIsWest: { value: 0, type: 'INT64' },
      },
    };
    expect(readCoordinateValues(record)).toEqual(BAGHDAD);
    expect(hasCoordinateValues(record)).toBe(true);
  });

  it('applies the isSouth / isWest flags when reading DMS-only records', () => {
    const record = {
      recordName: 'coord-2',
      recordType: 'Coordinate',
      fields: {
        latitudeDegrees: { value: 33, type: 'DOUBLE' },
        latitudeMinutes: { value: 51, type: 'DOUBLE' },
        latitudeSeconds: { value: 24.426, type: 'DOUBLE' },
        latitudeIsSouth: { value: 1, type: 'INT64' },
        longitudeDegrees: { value: 151, type: 'DOUBLE' },
        longitudeMinutes: { value: 12, type: 'DOUBLE' },
        longitudeSeconds: { value: 55.0692, type: 'DOUBLE' },
        longitudeIsWest: { value: 1, type: 'INT64' },
      },
    };
    expect(readCoordinateValues(record)).toEqual({ latitude: -33.856785, longitude: -151.215297 });
  });

  it('treats an empty record as having no position', () => {
    expect(readCoordinateValues(null)).toBeNull();
    expect(readCoordinateValues({ fields: {} })).toBeNull();
    expect(hasCoordinateValues({ fields: { latitude: { value: '' } } })).toBe(false);
  });

  it('refuses to build a record from an incomplete pair', () => {
    expect(coordinateFields(33.3, null)).toBeNull();
    expect(coordinateRecordFor({ placeId: 'p', latitude: 33.3, longitude: undefined })).toBeNull();
  });

  it('keeps the place link and any pre-existing fields when updating', () => {
    const existing = {
      recordName: 'coord-9',
      recordType: 'Coordinate',
      fields: {
        uniqueID: { value: 'abc', type: 'STRING' },
        place: { value: 'place-1---Place', type: 'REFERENCE' },
        latitude: { value: 1, type: 'DOUBLE' },
        longitude: { value: 2, type: 'DOUBLE' },
      },
    };
    const next = coordinateRecordFor({ placeId: 'place-1', ...BAGHDAD, existing });
    expect(next.recordName).toBe('coord-9');
    expect(next.fields.uniqueID).toEqual({ value: 'abc', type: 'STRING' });
    expect(next.fields.place.value).toBe('place-1---Place');
    expect(next.fields.latitude.value).toBe(BAGHDAD.latitude);
  });
});

describe('coordinatesByPlace', () => {
  const coordinate = coordinateRecordFor({ placeId: 'place-1', ...BAGHDAD });

  it('indexes by the Coordinate → Place back reference', () => {
    const index = coordinatesByPlace([coordinate], []);
    expect(index.get('place-1').latitude).toBe(BAGHDAD.latitude);
  });

  it('also resolves the Place → Coordinate forward reference', () => {
    // What the importer writes: the forward ref on Place, no back ref.
    const orphan = { ...coordinate, fields: { ...coordinate.fields } };
    delete orphan.fields.place;
    const place = {
      recordName: 'place-2',
      recordType: 'Place',
      fields: { coordinate: { value: `${orphan.recordName}---Coordinate`, type: 'REFERENCE' } },
    };
    const index = coordinatesByPlace([orphan], [place]);
    expect(index.get('place-2').longitude).toBe(BAGHDAD.longitude);
  });

  it('leaves places without a position out of the index', () => {
    const place = { recordName: 'place-3', recordType: 'Place', fields: {} };
    expect(coordinatesByPlace([], [place]).has('place-3')).toBe(false);
  });
});
