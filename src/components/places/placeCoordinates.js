/**
 * placeCoordinates — the one definition of how a Place's position is stored,
 * read back, and formatted.
 *
 * A Place never carries a latitude itself. It points at a separate `Coordinate`
 * record through `Place.fields.coordinate` (and that Coordinate points back
 * through `Coordinate.fields.place`, so either direction resolves). The
 * importer builds those records from MacFamilyTree's ZCOORDINATE table — see
 * the ZCOORDINATE block in `src/lib/mftpkgExtractor.js` — which is **DMS
 * native**: ZLATITUDEDEGREES / ZLATITUDEMINUTES / ZLATITUDESECONDS plus the
 * ZLATITUDEISSOUTH flag, and the same four for longitude. The decimal
 * `latitude` / `longitude` doubles the rest of the app reads are *derived* by
 * the importer from those eight columns.
 *
 * So anything this app writes has to write both representations. Writing only
 * the decimals leaves a record whose DMS fields still describe the position it
 * had before the edit (or has none at all), and a round-trip back out to
 * .mftpkg would silently ship the stale pair — exactly the kind of loss that
 * does not surface until someone opens the file in MacFamilyTree.
 *
 * Precision: decimals are normalized to 6 dp (~11 cm, far finer than any
 * genealogical place) and seconds to 4 dp, which is the exact grid a 6 dp
 * decimal lands on — `1e-6° × 3600 = 0.0036"`. That makes
 * decimal → DMS → decimal an identity rather than an approximation, so an
 * edit that only re-saves an unchanged coordinate cannot drift.
 */
import { getAppDataClient } from '../../lib/data/AppDataClient.js';
import { saveWithChangeLog } from '../../lib/changeLog.js';
import { createWithChangeLog, deleteWithChangeLog } from '../../lib/recordWrite.js';
import { generateId } from '../../lib/ids.js';
import { refValue } from '../../lib/recordRef.js';
import { readRef } from '../../lib/schema.js';

/** Decimal degrees kept by a stored Coordinate. */
export const DECIMAL_PRECISION = 6;
/** Decimal places kept on DMS seconds; the exact grid DECIMAL_PRECISION lands on. */
export const SECONDS_PRECISION = 4;

function roundTo(value, precision) {
  if (!Number.isFinite(value)) return value;
  const factor = 10 ** precision;
  // `toPrecision(15)` before rounding is deliberate. `(0.4071 * 60)` is
  // 24.425999999999998 in binary floating point; scaled by 1e4 that is
  // 244259.99999999997, and a value a fraction of an ulp below the integer
  // grid is exactly what makes a "stable" round-trip drift by one unit in the
  // last place every time it is re-saved. Fifteen significant digits is inside
  // a double's 15–17 and far outside any precision a coordinate carries.
  const scaled = Number((value * factor).toPrecision(15));
  return Math.round(scaled) / factor;
}

/** Round a decimal degree value onto the stored grid. Non-numbers → null. */
export function normalizeDecimal(value) {
  const number = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '').trim());
  if (!Number.isFinite(number)) return null;
  const rounded = roundTo(number, DECIMAL_PRECISION);
  // -0 is a valid double but reads back as a southern/western hemisphere flag
  // for a point that is on neither side of the line. Normalize it away.
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Parse user input for latitude (±90) / longitude (±180). Out of range → null. */
export function parseLatitude(value) {
  const number = normalizeDecimal(value);
  return number != null && Math.abs(number) <= 90 ? number : null;
}

export function parseLongitude(value) {
  const number = normalizeDecimal(value);
  return number != null && Math.abs(number) <= 180 ? number : null;
}

/**
 * Decimal degrees → `{ degrees, minutes, seconds, negative }`.
 *
 * `negative` is the hemisphere flag the MFT schema stores (isSouth / isWest);
 * the three magnitudes are always non-negative, which is what MacFamilyTree
 * expects — a signed degrees field alongside an isSouth flag would double the
 * sign.
 */
export function decimalToDms(value, { secondsPrecision = SECONDS_PRECISION } = {}) {
  const number = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '').trim());
  if (!Number.isFinite(number)) return null;
  const negative = number < 0;
  const absolute = Math.abs(number);
  let degrees = Math.floor(absolute);
  const minutesFloat = (absolute - degrees) * 60;
  let minutes = Math.floor(minutesFloat);
  let seconds = roundTo((minutesFloat - minutes) * 60, secondsPrecision);
  // Rounding seconds can land exactly on 60 (and, once carried, minutes on 60).
  // Without the carry, 12.999999° would format as 12°59'60" and, worse, store
  // that back as a position 1/60 of a degree away from where the pin was.
  if (seconds >= 60) { seconds = roundTo(seconds - 60, secondsPrecision); minutes += 1; }
  if (minutes >= 60) { minutes -= 60; degrees += 1; }
  return { degrees, minutes, seconds, negative };
}

/** `{ degrees, minutes, seconds, negative }` → decimal degrees on the stored grid. */
export function dmsToDecimal(dms, { precision = DECIMAL_PRECISION } = {}) {
  if (!dms) return null;
  const degrees = Number(dms.degrees) || 0;
  const minutes = Number(dms.minutes) || 0;
  const seconds = Number(dms.seconds) || 0;
  if (![degrees, minutes, seconds].every(Number.isFinite)) return null;
  const magnitude = Math.abs(degrees) + Math.abs(minutes) / 60 + Math.abs(seconds) / 3600;
  const signed = dms.negative ? -magnitude : magnitude;
  const rounded = roundTo(signed, precision);
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** `33.340556` → `33°20'26"N`. Seconds are whole for display only. */
export function formatDms(value, positive, negative) {
  const dms = decimalToDms(value, { secondsPrecision: 0 });
  if (!dms) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${dms.degrees}°${pad(dms.minutes)}'${pad(dms.seconds)}"${dms.negative ? negative : positive}`;
}

/** `33°20'26"N 44°24'02"E` — the pair, in the order MacFamilyTree shows it. */
export function formatCoordinatePair(latitude, longitude) {
  const lat = formatDms(latitude, 'N', 'S');
  const lon = formatDms(longitude, 'E', 'W');
  return lat && lon ? `${lat} ${lon}` : '';
}

/**
 * The field envelopes for one position: the decimal pair the app reads, and
 * the eight DMS columns MacFamilyTree reads. Both, always — see the file
 * header for why.
 */
export function coordinateFields(latitude, longitude) {
  const lat = normalizeDecimal(latitude);
  const lon = normalizeDecimal(longitude);
  if (lat == null || lon == null) return null;
  const latDms = decimalToDms(lat);
  const lonDms = decimalToDms(lon);
  return {
    latitude: { value: lat, type: 'DOUBLE' },
    longitude: { value: lon, type: 'DOUBLE' },
    latitudeDegrees: { value: latDms.degrees, type: 'DOUBLE' },
    latitudeMinutes: { value: latDms.minutes, type: 'DOUBLE' },
    latitudeSeconds: { value: latDms.seconds, type: 'DOUBLE' },
    latitudeIsSouth: { value: latDms.negative ? 1 : 0, type: 'INT64' },
    longitudeDegrees: { value: lonDms.degrees, type: 'DOUBLE' },
    longitudeMinutes: { value: lonDms.minutes, type: 'DOUBLE' },
    longitudeSeconds: { value: lonDms.seconds, type: 'DOUBLE' },
    longitudeIsWest: { value: lonDms.negative ? 1 : 0, type: 'INT64' },
  };
}

/**
 * Read a Coordinate record's position. Prefers the decimal pair and falls back
 * to the DMS columns, because a record straight out of an older import may
 * carry only one of the two.
 */
export function readCoordinateValues(record) {
  const fields = record?.fields || {};
  const latitude = normalizeDecimal(fields.latitude?.value);
  const longitude = normalizeDecimal(fields.longitude?.value);
  if (latitude != null && longitude != null) return { latitude, longitude };
  const fromDms = {
    latitude: dmsToDecimal({
      degrees: fields.latitudeDegrees?.value,
      minutes: fields.latitudeMinutes?.value,
      seconds: fields.latitudeSeconds?.value,
      negative: !!fields.latitudeIsSouth?.value,
    }),
    longitude: dmsToDecimal({
      degrees: fields.longitudeDegrees?.value,
      minutes: fields.longitudeMinutes?.value,
      seconds: fields.longitudeSeconds?.value,
      negative: !!fields.longitudeIsWest?.value,
    }),
  };
  if (fromDms.latitude == null || fromDms.longitude == null) return null;
  // All-zero DMS with no decimals is an empty row, not Null Island.
  if (fromDms.latitude === 0 && fromDms.longitude === 0) return null;
  return fromDms;
}

/** True when the Coordinate record actually carries a usable position. */
export function hasCoordinateValues(record) {
  return readCoordinateValues(record) != null;
}

/**
 * Build the Coordinate envelope for a position, reusing `existing` (so its
 * recordName, uniqueID and any placeDetail link survive an edit).
 */
export function coordinateRecordFor({ placeId, latitude, longitude, existing = null }) {
  const fields = coordinateFields(latitude, longitude);
  if (!fields) return null;
  return {
    ...(existing || { recordName: generateId('coord'), recordType: 'Coordinate' }),
    recordType: 'Coordinate',
    fields: {
      ...existing?.fields,
      ...(placeId ? { place: { value: refValue(placeId, 'Place'), type: 'REFERENCE' } } : {}),
      ...fields,
    },
  };
}

/** The `Place.fields.coordinate` envelope pointing at a Coordinate record. */
export function coordinateRefField(coordinateRecordName) {
  return { value: refValue(coordinateRecordName, 'Coordinate'), type: 'REFERENCE' };
}

/**
 * Find the Coordinate for a place: the direct ref first, then the back-ref
 * query, matching what the importer may have produced.
 */
export async function loadPlaceCoordinate(placeId, placeRecord = null) {
  if (!placeId) return null;
  const db = getAppDataClient().records;
  const place = placeRecord || await db.get(placeId);
  const ref = readRef(place?.fields?.coordinate);
  const direct = ref ? await db.get(ref) : null;
  if (direct) return direct;
  const { records } = await db.query('Coordinate', {
    referenceField: 'place', referenceValue: placeId, limit: 5,
  });
  return records[0] || null;
}

/**
 * Write (or clear) a place's coordinate. Returns the stored Coordinate record,
 * or null when the position was cleared. Every write is change-logged.
 */
export async function savePlaceCoordinate({ placeId, latitude, longitude, existing = null }) {
  const next = coordinateRecordFor({ placeId, latitude, longitude, existing });
  if (!next) {
    if (existing?.recordName) await deleteWithChangeLog(existing.recordName, 'Coordinate');
    return null;
  }
  if (existing?.recordName) await saveWithChangeLog(next);
  else await createWithChangeLog(next);
  return next;
}

/** Index Coordinate records by the Place they belong to. */
export function coordinatesByPlace(coordinateRecords = [], placeRecords = []) {
  const byRecordName = new Map();
  const byPlace = new Map();
  for (const record of coordinateRecords) {
    byRecordName.set(record.recordName, record);
    const placeId = readRef(record.fields?.place);
    const values = readCoordinateValues(record);
    if (placeId && values && !byPlace.has(placeId)) byPlace.set(placeId, { record, ...values });
  }
  // A Place that only points forward (no back-ref on the Coordinate) still
  // resolves — the importer writes the forward ref for every ZCOORDINATE row.
  for (const place of placeRecords) {
    if (byPlace.has(place.recordName)) continue;
    const record = byRecordName.get(readRef(place.fields?.coordinate));
    const values = record ? readCoordinateValues(record) : null;
    if (values) byPlace.set(place.recordName, { record, ...values });
  }
  return byPlace;
}
