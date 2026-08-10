/**
 * How much of the tree can actually be drawn on a map.
 *
 * The reference import has 18 places and 8 coordinates, and every consumer used
 * to answer "does this place have coordinates?" slightly differently: the map
 * routes required a finite latitude *and* longitude, while the batch lookup
 * sheet treated the mere existence of a linked Coordinate record as done. A
 * Coordinate row with blank values therefore counted as plotted in the one
 * place that could have fixed it and as unplotted everywhere else. One function
 * now answers the question for the maps, the batch sheet, and Database
 * Maintenance alike.
 */
import { placeLookupLabel } from './placeGeocoding.js';
import { refToRecordName } from './recordRef.js';
import { queryAllRecords } from './data/useRecords.js';

function finiteNumber(value) {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

/** A record only counts when both halves of the pair are usable. */
function hasCoordinatePair(record) {
  return finiteNumber(record?.fields?.latitude?.value) != null
    && finiteNumber(record?.fields?.longitude?.value) != null;
}

/**
 * @param {Array<any>} places
 * @param {Array<any>} coordinates
 * @returns {{ total: number, plotted: number, missing: number, lookupable: number,
 *   missingPlaces: Array<{ recordName: string, label: string }> }}
 *
 * `missing` counts every unplotted place. `lookupable` counts the subset that
 * carries a name to search for — an unnamed place cannot be geocoded, and the
 * batch sheet says so rather than silently dropping it from its own totals.
 */
export function computePlaceCoordinateCoverage(places = [], coordinates = []) {
  const coordById = new Map();
  const coordByPlace = new Map();
  for (const coord of coordinates || []) {
    coordById.set(coord.recordName, coord);
    const placeId = refToRecordName(coord.fields?.place?.value);
    if (placeId && !coordByPlace.has(placeId)) coordByPlace.set(placeId, coord);
  }

  const missingPlaces = [];
  let plotted = 0;
  for (const place of places || []) {
    const linkedId = refToRecordName(place.fields?.coordinate?.value);
    // The three shapes the app writes: a Coordinate the Place points at, a
    // Coordinate that points back at the Place, and latitude/longitude stored
    // on the Place itself (older imports).
    const sources = [linkedId ? coordById.get(linkedId) : null, coordByPlace.get(place.recordName), place];
    if (sources.some(hasCoordinatePair)) {
      plotted += 1;
      continue;
    }
    missingPlaces.push({ recordName: place.recordName, label: placeLookupLabel(place) });
  }

  return {
    total: (places || []).length,
    plotted,
    missing: missingPlaces.length,
    lookupable: missingPlaces.filter((place) => place.label).length,
    missingPlaces,
  };
}

/** Same computation for imperative callers (Database Maintenance's scan). */
export async function scanPlaceCoordinateCoverage() {
  const [places, coordinates] = await Promise.all([
    queryAllRecords('Place'),
    queryAllRecords('Coordinate'),
  ]);
  return computePlaceCoordinateCoverage(places, coordinates);
}

/**
 * Which service guessed this place's coordinates, if any.
 *
 * Every write path — the reviewed batch sheet, the single-place lookup, the
 * unattended `batchLookupMissingCoordinates` — stamps `lookupProvider` on the
 * Place. A place that came out of the source file with coordinates has none.
 * That is the only thing separating "a genealogist recorded this" from "a
 * geocoder guessed it", so the maps read it rather than inventing a new flag.
 */
export function placeLookupProvider(place) {
  return String(place?.fields?.lookupProvider?.value || '').trim();
}

const PROVIDER_LABELS = {
  nominatim: 'OpenStreetMap Nominatim',
  geonames: 'GeoNames',
  'offline-geonames': 'an installed GeoNames package',
  lookup: 'a place lookup',
};

/** Human name for a `lookupProvider` value, for popups and audit lines. */
export function lookupProviderLabel(provider) {
  const key = String(provider || '').trim();
  return PROVIDER_LABELS[key] || key;
}

/**
 * Are there events pointing at a place at all? A globe with no points because
 * no event names a place is not a coordinates problem, and saying it is would
 * be a lie the user cannot act on. Callers wrap this in their own useMemo over
 * the record lists they already hold.
 */
export function countEventsWithPlace(...eventLists) {
  let total = 0;
  for (const list of eventLists) {
    for (const event of list || []) {
      const placeId = refToRecordName(event.fields?.place?.value)
        || refToRecordName(event.fields?.assignedPlace?.value);
      if (placeId) total += 1;
    }
  }
  return total;
}
