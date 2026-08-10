/**
 * PlaceSelector — the one control for answering "which place is this, and
 * where is it on the map?".
 *
 * Before this, choosing a place looked different depending on which screen you
 * started from: one sheet searched existing Place records, one typed structured
 * fields with no map at all, one reviewed geocoder candidates. None of them
 * could put a pin on a map, which is why the reference tree has 18 places and
 * only 8 coordinates — the data is missing because there was no way to enter
 * it from the place you were actually editing.
 *
 * The four jobs are one job, so they are one component:
 *
 *   1. Pick an existing place. This is the primary path and it shares the name
 *      field with creation on purpose — typing "Baghdad" surfaces the Baghdad
 *      that already exists before it offers to make a second one.
 *   2. Create a new place from the typed name (optionally with the structured
 *      locality / admin / country detail fields).
 *   3. Drop a pin on the map, and drag it to adjust.
 *   4. Geocode the name and pick from the candidates — `lookupPlaceCandidates`
 *      from lib/placeGeocoding.js, the same lookup the batch tool uses, which
 *      tries installed offline geographic packages before the network. Every
 *      candidate is previewed as a marker the moment the list appears, because
 *      for a genealogy place name the top text match is regularly in the wrong
 *      country and a list of names cannot show you that. The list and the map
 *      are one control: hovering or focusing a row grows its marker, clicking
 *      a marker selects its row, and nothing is written until the user commits.
 *
 * The pin is the single source of truth for the position: a candidate sets it,
 * a click sets it, a drag moves it, and the two number fields edit it. That
 * matters for the offline case — the basemap tiles come from a remote CDN and
 * `ui/Map.jsx` falls back to an empty local style when they cannot be reached,
 * but MapLibre still reports `click` and `dragend` in map coordinates, so
 * dropping a pin keeps working against a blank backdrop. The numbers next to
 * the map are the proof of what was captured, and they stay editable either
 * way.
 *
 * Coordinates are written through `placeCoordinates.js`, which stores both the
 * decimal pair and MacFamilyTree's DMS columns — see that file for why both.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { Sheet } from '../ui/Sheet.jsx';
import { Button } from '../ui/Button.jsx';
import { Map as MapView } from '../ui/Map.jsx';
import { formClasses } from '../ui/formClasses.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useRecords } from '../../lib/data/useRecords.js';
import { placeSummary } from '../../models/index.js';
import { matchesSearchText } from '../../lib/i18n.js';
import { createRecordEnvelope, createWithChangeLog } from '../../lib/recordWrite.js';
import { saveWithChangeLog } from '../../lib/changeLog.js';
import { readRef } from '../../lib/schema.js';
import {
  DEFAULT_MAP_PREFERENCES,
  candidateDisplayName,
  lookupPlaceCandidates,
} from '../../lib/placeGeocoding.js';
import {
  coordinateRecordFor,
  coordinateRefField,
  coordinatesByPlace,
  formatCoordinatePair,
  formatDms,
  parseLatitude,
  parseLongitude,
  savePlaceCoordinate,
} from './placeCoordinates.js';

/** Zoom used when the selector jumps the map to a known position. */
const PIN_ZOOM = DEFAULT_MAP_PREFERENCES.defaultZoom;
const WORLD_VIEW = { center: [0, 20], zoom: 1.5 };
/** Rows rendered before the list asks the user to narrow the search instead. */
const MAX_VISIBLE_PLACES = 50;

const DETAIL_FIELD_IDS = [
  'locality', 'postalCode', 'adminLevel3', 'adminLevel2', 'adminLevel1', 'country', 'countryCode',
];

function emptyDetails() {
  return {
    locality: '', postalCode: '', adminLevel3: '', adminLevel2: '', adminLevel1: '',
    country: '', countryCode: '', notes: '',
  };
}

/**
 * The bounding box of a candidate set, in ui/Map.jsx's `[[minLng, minLat],
 * [maxLng, maxLat]]` shape. A single candidate (or several at the same spot)
 * gets a small pad so `fitBounds` has a box with area to work with instead of
 * a degenerate point.
 */
function candidateBounds(candidates = []) {
  const points = candidates
    .map((candidate) => [parseLongitude(candidate.longitude), parseLatitude(candidate.latitude)])
    .filter(([lng, lat]) => lng != null && lat != null);
  if (!points.length) return null;
  const lngs = points.map(([lng]) => lng);
  const lats = points.map(([, lat]) => lat);
  const pad = 0.05;
  let [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
  let [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  if (minLng === maxLng) { minLng -= pad; maxLng += pad; }
  if (minLat === maxLat) { minLat -= pad; maxLat += pad; }
  return [[minLng, minLat], [maxLng, maxLat]];
}

function sameBounds(a, b) {
  if (!a || !b) return a === b;
  return a.flat().join(',') === b.flat().join(',');
}

/** Which service produced a candidate — an installed package, or the network. */
function providerLabel(candidate, t) {
  const provider = String(candidate?.provider || '');
  if (provider === 'offline-geonames') {
    return candidate.packageId
      ? t('placeSelector.providers.offlineNamed', { defaultValue: 'Installed package · {name}', name: candidate.packageId })
      : t('placeSelector.providers.offline', { defaultValue: 'Installed geographic package' });
  }
  if (provider === 'nominatim') return t('placeSelector.providers.nominatim', { defaultValue: 'OpenStreetMap · online' });
  if (provider === 'geonames') return t('placeSelector.providers.geonames', { defaultValue: 'GeoNames · online' });
  if (provider === 'manual') return t('placeSelector.providers.manual', { defaultValue: 'Set by hand' });
  return provider || t('placeLookup.candidates.notAvailable');
}

/**
 * Map a geocoder candidate's address components onto the structured detail
 * fields. The candidate shape is normalized by placeGeocoding.js, so Nominatim
 * and the offline GeoNames packages land in the same slots.
 */
function detailsFromCandidate(candidate, previous) {
  const components = candidate?.components || {};
  return {
    ...previous,
    locality: components.locality || components.city || previous.locality,
    adminLevel3: components.county || components.district || previous.adminLevel3,
    adminLevel2: components.state || components.province || previous.adminLevel2,
    adminLevel1: components.region || previous.adminLevel1,
    country: components.country || previous.country,
  };
}

export function PlaceSelector({
  title,
  subtitle,
  ariaLabel,
  /** Preselect an existing Place by record name. */
  placeId = null,
  /** Seed the name field (a query to geocode, or the name of a new place). */
  initialName = '',
  /** Seed the pin: `{ latitude, longitude }`. */
  initialCoordinates = null,
  /** Show the "places already in this tree" search + list. */
  allowExisting = true,
  /** Allow the typed name to become a new place. */
  allowCreate = true,
  /** Show the structured locality / admin / country / notes fields. */
  showDetailFields = false,
  /** Candidates supplied by the caller (the batch review flow already has them). */
  candidates: externalCandidates = null,
  candidatesQuery = '',
  candidatesLoading = false,
  candidatesError = '',
  /** Write the Place / Coordinate records here, instead of reporting the choice. */
  persist = false,
  submitLabel,
  onSubmit,
  onCancel,
}) {
  const { t, localization } = useTranslation();
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const hydratedRef = useRef(false);

  const { records: placeRecords, loading: placesLoading } = useRecords('Place', { enabled: allowExisting });
  const { records: coordinateRecords } = useRecords('Coordinate', { enabled: allowExisting });
  const coordinateIndex = useMemo(
    () => coordinatesByPlace(coordinateRecords, placeRecords),
    [coordinateRecords, placeRecords],
  );

  const [query, setQuery] = useState(initialName);
  const [selectedPlaceId, setSelectedPlaceId] = useState(placeId || null);
  const [details, setDetails] = useState(emptyDetails);
  const [pin, setPin] = useState(() => {
    const latitude = parseLatitude(initialCoordinates?.latitude);
    const longitude = parseLongitude(initialCoordinates?.longitude);
    return latitude != null && longitude != null ? { latitude, longitude } : null;
  });
  // The camera. `bounds` wins over `center`/`zoom` inside ui/Map.jsx, and it is
  // set only while a candidate set is on screen, so every suggestion is
  // visible at once; committing to one clears it and zooms to that point.
  const [mapView, setMapView] = useState(() => {
    const latitude = parseLatitude(initialCoordinates?.latitude);
    const longitude = parseLongitude(initialCoordinates?.longitude);
    return latitude != null && longitude != null
      ? { center: [longitude, latitude], zoom: PIN_ZOOM, bounds: null }
      : { ...WORLD_VIEW, bounds: null };
  });
  const [hoveredCandidateId, setHoveredCandidateId] = useState('');
  // Free text while a coordinate is being typed, so "-" and "33." survive the
  // keystrokes that are not yet a number.
  const [draft, setDraft] = useState({ latitude: '', longitude: '' });
  const [internalLookup, setInternalLookup] = useState(null);
  const [candidateId, setCandidateId] = useState('');
  const [nameFormIndex, setNameFormIndex] = useState(0);
  const [appliedCandidate, setAppliedCandidate] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const lookup = internalLookup || {
    query: candidatesQuery,
    candidates: externalCandidates || [],
    loading: candidatesLoading,
    error: candidatesError,
  };
  const candidates = lookup.candidates || [];

  // Escape cancels, and focus returns to whatever opened the selector.
  useEffect(() => {
    previousFocusRef.current = document.activeElement;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onCancel?.();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [onCancel]);

  const applyExistingPlace = useCallback((record) => {
    const summary = placeSummary(record);
    setSelectedPlaceId(record.recordName);
    setQuery(summary?.displayName || summary?.name || '');
    setAppliedCandidate(null);
    setError('');
    setDraft({ latitude: '', longitude: '' });
    const known = coordinateIndex.get(record.recordName);
    setPin(known ? { latitude: known.latitude, longitude: known.longitude } : null);
    if (known) setMapView({ center: [known.longitude, known.latitude], zoom: PIN_ZOOM, bounds: null });
  }, [coordinateIndex]);

  // Hydrate once from the `placeId` prop, as soon as the records arrive.
  useEffect(() => {
    if (hydratedRef.current || !placeId || !placeRecords.length) return;
    const record = placeRecords.find((item) => item.recordName === placeId);
    if (!record) return;
    hydratedRef.current = true;
    applyExistingPlace(record);
  }, [placeId, placeRecords, applyExistingPlace]);

  const selectedRecord = useMemo(
    () => placeRecords.find((record) => record.recordName === selectedPlaceId) || null,
    [placeRecords, selectedPlaceId],
  );
  const existingCoordinate = selectedPlaceId ? coordinateIndex.get(selectedPlaceId) || null : null;

  const visiblePlaces = useMemo(() => {
    if (!allowExisting) return [];
    return placeRecords
      .map((record) => ({ record, summary: placeSummary(record) }))
      .filter(({ summary }) => summary && (!query.trim() || matchesSearchText(`${summary.displayName} ${summary.name}`, query)))
      .sort((a, b) => String(a.summary.displayName || a.summary.name)
        .localeCompare(String(b.summary.displayName || b.summary.name)));
  }, [allowExisting, placeRecords, query]);

  const setPinFromMap = useCallback(({ lng, lat }) => {
    const latitude = parseLatitude(lat);
    const longitude = parseLongitude(lng);
    if (latitude == null || longitude == null) return;
    setPin({ latitude, longitude });
    setDraft({ latitude: '', longitude: '' });
    setError('');
  }, []);

  const hasPin = pin != null && Number.isFinite(pin.latitude) && Number.isFinite(pin.longitude);

  const editCoordinate = (axis, raw) => {
    setDraft((current) => ({ ...current, [axis]: raw }));
    const parsed = axis === 'latitude' ? parseLatitude(raw) : parseLongitude(raw);
    if (parsed == null) {
      if (String(raw).trim() === '') setPin((current) => (current ? { ...current, [axis]: null } : current));
      return;
    }
    setPin((current) => {
      const next = { ...(current || { latitude: null, longitude: null }), [axis]: parsed };
      return next;
    });
  };

  const latitudeValue = draft.latitude !== '' ? draft.latitude : (pin?.latitude ?? '');
  const longitudeValue = draft.longitude !== '' ? draft.longitude : (pin?.longitude ?? '');

  const clearPin = () => {
    setPin(null);
    setDraft({ latitude: '', longitude: '' });
    setAppliedCandidate(null);
  };

  const runLookup = async () => {
    const search = query.trim();
    if (!search) {
      setError(t('placeSelector.lookupNeedsName', { defaultValue: 'Type a place name first, then look it up.' }));
      return;
    }
    setInternalLookup({ query: search, candidates: [], loading: true, error: '' });
    try {
      const found = await lookupPlaceCandidates(search, { limit: 8 });
      setInternalLookup({ query: search, candidates: found, loading: false, error: '' });
      if (!found.length) setError(t('placeLookup.status.noMatch'));
      else setError('');
    } catch {
      const message = t('placeLookup.status.failed');
      setInternalLookup({ query: search, candidates: [], loading: false, error: message });
    }
  };

  const selectedCandidate = candidates.find((candidate) => candidate.candidateId === candidateId) || null;
  const nameForms = selectedCandidate?.nameForms?.length
    ? selectedCandidate.nameForms
    : selectedCandidate ? [{ name: selectedCandidate.name, language: '', kind: 'preferred' }] : [];
  const chosenName = nameForms[Math.min(nameFormIndex, Math.max(0, nameForms.length - 1))]?.name
    || selectedCandidate?.name || '';

  /**
   * Commit a candidate: it becomes the pin.
   *
   * `frame: false` is the auto-apply path — the candidate list has just
   * arrived and the map is showing the whole set of suggestions, so moving the
   * camera onto one of them would hide the others before the user has had a
   * chance to compare them.
   */
  const applyCandidate = (candidate, { nameOverride = '', frame = true } = {}) => {
    const latitude = parseLatitude(candidate.latitude);
    const longitude = parseLongitude(candidate.longitude);
    if (latitude != null && longitude != null) {
      setPin({ latitude, longitude });
      setDraft({ latitude: '', longitude: '' });
      if (frame) setMapView({ center: [longitude, latitude], zoom: PIN_ZOOM, bounds: null });
    }
    setAppliedCandidate(candidate);
    setError('');
    // Renaming an existing shared Place is a different decision with its own
    // confirmation (SharedPlaceEditSheet), so a candidate only ever moves the
    // pin when an existing place is selected.
    if (selectedPlaceId) return;
    setQuery(candidateDisplayName(candidate, nameOverride || candidate.name));
    setDetails((current) => detailsFromCandidate(candidate, current));
  };

  const chooseCandidate = (candidate) => {
    setCandidateId(candidate.candidateId);
    setNameFormIndex(0);
    applyCandidate(candidate);
  };

  const chooseNameForm = (index) => {
    setNameFormIndex(index);
    if (!selectedCandidate || selectedPlaceId) return;
    setQuery(candidateDisplayName(selectedCandidate, nameForms[index]?.name));
  };

  // Mirrored one commit ahead of the auto-apply effect below (effects run in
  // declaration order), so that effect can ask "does a pin already exist?"
  // without listing `pin` as a dependency and re-running on every drag.
  const pinRef = useRef(pin);
  useEffect(() => { pinRef.current = pin; }, [pin]);

  // Highlight the first candidate when a result set arrives, and — only when
  // the user has not already placed a pin themselves — apply it. That is the
  // old candidate sheet's "first result is preselected and ready to apply"
  // behaviour, minus its ability to throw away a pin that was dropped by hand.
  useEffect(() => {
    if (!candidates.length) {
      setCandidateId((current) => (current ? '' : current));
      return;
    }
    if (candidates.some((candidate) => candidate.candidateId === candidateId)) return;
    const first = candidates[0];
    setCandidateId(first.candidateId);
    setNameFormIndex(0);
    if (!pinRef.current) applyCandidate(first, { frame: false });
    // applyCandidate is recreated every render; the guard above is what keeps
    // this from looping.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, candidateId]);

  // Frame the whole result set. Deliberately keyed on the identity of the
  // candidate *set*, not on the highlighted row: re-fitting every time the
  // user moves between rows would make comparing them impossible.
  const candidateSetKey = candidates.map((candidate) => candidate.candidateId).join('|');
  useEffect(() => {
    const box = candidateBounds(candidates);
    // An empty result set leaves the camera alone rather than resetting it —
    // clearing the frame here would yank the map back to its old centre in the
    // gap between pressing "look up" and the results arriving.
    if (!box) return;
    setMapView((current) => (sameBounds(current.bounds, box) ? current : { ...current, bounds: box }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidateSetKey]);

  /**
   * The map layer. Every candidate is drawn as a provisional marker — smaller,
   * translucent, and in the interactive colour rather than the brand one — the
   * moment the list appears, so "Kut, Iraq" and "Kut, Uttar Pradesh" are told
   * apart by where they are and not by reading the second line of each row.
   * Clicking one selects its row; the row's hover/focus enlarges its marker.
   *
   * The committed pin is drawn last (MapLibre stacks markers in DOM order) so
   * it always sits above the suggestions, and it is the only draggable one.
   */
  const markers = useMemo(() => {
    const preview = candidates.flatMap((candidate) => {
      const lat = parseLatitude(candidate.latitude);
      const lng = parseLongitude(candidate.longitude);
      if (lat == null || lng == null) return [];
      const active = candidate.candidateId === candidateId || candidate.candidateId === hoveredCandidateId;
      return [{
        id: `candidate-${candidate.candidateId}`,
        lat,
        lng,
        color: active ? 'hsl(var(--interactive))' : 'hsl(var(--interactive) / 0.45)',
        size: active ? 16 : 11,
        popup: candidate.displayName || candidate.name,
        onClick: () => chooseCandidate(candidate),
      }];
    });
    if (!hasPin) return preview;
    return [...preview, {
      id: 'place-selector-pin',
      lat: pin.latitude,
      lng: pin.longitude,
      size: 20,
      color: 'hsl(var(--primary))',
      draggable: true,
      popup: t('placeSelector.pinLabel', { defaultValue: 'Selected location' }),
      onDragEnd: setPinFromMap,
    }];
    // chooseCandidate closes over render-scoped state but is only ever invoked
    // from a click, so the closure is always the one the user is looking at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidates, candidateId, hoveredCandidateId, hasPin, pin, setPinFromMap, t]);

  const displayName = query.trim();
  const canSubmit = !busy && (selectedPlaceId ? true : (allowCreate && !!displayName));

  const buildPayload = (place, coordinate) => ({
    mode: selectedPlaceId ? 'existing' : 'new',
    placeId: place?.recordName || selectedPlaceId || null,
    place,
    name: displayName,
    displayName,
    latitude: hasPin ? pin.latitude : null,
    longitude: hasPin ? pin.longitude : null,
    coordinate,
    candidate: appliedCandidate,
    chosenName: appliedCandidate ? (chosenName || displayName) : displayName,
    details: { ...details },
  });

  const submit = async () => {
    if (!canSubmit) return;
    if (!persist) {
      onSubmit?.(buildPayload(selectedRecord, existingCoordinate?.record || null));
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (selectedRecord) {
        let place = selectedRecord;
        // Choosing a place without touching its position must not rewrite its
        // Coordinate record — that would stamp a change date on every place
        // anyone ever picked.
        const unchanged = hasPin
          ? existingCoordinate?.latitude === pin.latitude && existingCoordinate?.longitude === pin.longitude
          : !existingCoordinate;
        if (unchanged) {
          onSubmit?.(buildPayload(place, existingCoordinate?.record || null));
          return;
        }
        const coordinate = await savePlaceCoordinate({
          placeId: place.recordName,
          latitude: hasPin ? pin.latitude : null,
          longitude: hasPin ? pin.longitude : null,
          existing: existingCoordinate?.record || null,
        });
        const linkedTo = readRef(place.fields?.coordinate);
        if (coordinate && linkedTo !== coordinate.recordName) {
          place = { ...place, fields: { ...place.fields, coordinate: coordinateRefField(coordinate.recordName) } };
          await saveWithChangeLog(place);
        } else if (!coordinate && linkedTo) {
          const fields = { ...place.fields };
          delete fields.coordinate;
          place = { ...place, fields };
          await saveWithChangeLog(place);
        }
        onSubmit?.(buildPayload(place, coordinate));
        return;
      }
      let place = createRecordEnvelope('Place', 'place', {
        placeName: displayName,
        cached_normallocationString: displayName,
        ...Object.fromEntries(DETAIL_FIELD_IDS.map((id) => [id, details[id]]).filter(([, value]) => value)),
      });
      let coordinate = null;
      if (hasPin) {
        coordinate = coordinateRecordFor({
          placeId: place.recordName,
          latitude: pin.latitude,
          longitude: pin.longitude,
        });
        place = { ...place, fields: { ...place.fields, coordinate: coordinateRefField(coordinate.recordName) } };
        await createWithChangeLog(coordinate);
      }
      await createWithChangeLog(place);
      onSubmit?.(buildPayload(place, coordinate));
    } catch (caught) {
      setError(t('placeSelector.saveFailed', {
        defaultValue: 'The place could not be saved: {message}',
        message: caught?.message || String(caught),
      }));
    } finally {
      setBusy(false);
    }
  };

  const primaryLabel = submitLabel
    || (selectedPlaceId
      ? t('placeSelector.useExisting', { defaultValue: 'Use this place' })
      : t('placeSelector.createPlace', { defaultValue: 'Create place' }));

  return (
    <Sheet
      dialogRef={dialogRef}
      ariaLabel={ariaLabel || title || t('placeSelector.title', { defaultValue: 'Select a place' })}
      title={title || t('placeSelector.title', { defaultValue: 'Select a place' })}
      subtitle={subtitle ?? t('placeSelector.subtitle', {
        defaultValue: 'Search the places already in your tree, or name a new one — then set its position by dropping a pin on the map.',
      })}
      maxWidth="max-w-4xl"
      maxHeight="max-h-[90vh]"
      offset="pt-[4vh]"
      scroll="card"
      bodyClassName="grid min-h-0 grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(320px,0.9fr)]"
      footer={(
        <>
          <Button variant="outline" size="sm" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" size="sm" disabled={!canSubmit} onClick={submit}>
            {busy ? t('common.saving') : primaryLabel}
          </Button>
        </>
      )}
    >
      <div className="min-w-0 space-y-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted-foreground" htmlFor="place-selector-name">
            {allowExisting
              ? t('placeSelector.nameLabel', { defaultValue: 'Place name — search existing, or type a new one' })
              : t('placeSelector.nameLabelSimple', { defaultValue: 'Place name' })}
          </label>
          <input
            id="place-selector-name"
            autoFocus
            dir="auto"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              // Editing the name after picking a place means "a different
              // place", not "rename that one".
              setSelectedPlaceId(null);
            }}
            placeholder={t('placePicker.searchPlaceholder')}
            className={formClasses.input}
          />
          <p className="mt-1 text-2xs text-muted-foreground">
            {selectedPlaceId
              ? t('placeSelector.usingExisting', { defaultValue: 'Using the existing place selected below.' })
              : displayName
                ? t('placeSelector.willCreate', { defaultValue: 'No place selected — “{name}” will be created.', name: displayName })
                : t('placeSelector.nothingChosen', { defaultValue: 'Choose a place below, or type a name to create one.' })}
          </p>
        </div>

        {allowExisting && (
          <div>
            <h3 className="mb-1 text-xs font-semibold text-muted-foreground">
              {t('placeSelector.existingHeading', { defaultValue: 'Places already in this tree' })}
            </h3>
            <div role="listbox" aria-label={t('placePicker.results')} className="max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border">
              {placesLoading ? (
                <p className="p-3 text-xs text-muted-foreground">{t('placePicker.loading')}</p>
              ) : visiblePlaces.length === 0 ? (
                <p className="p-3 text-xs text-muted-foreground">{t('placePicker.noMatches')}</p>
              ) : visiblePlaces.slice(0, MAX_VISIBLE_PLACES).map(({ record, summary }) => {
                const known = coordinateIndex.get(record.recordName);
                const selected = record.recordName === selectedPlaceId;
                return (
                  <button
                    key={record.recordName}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => applyExistingPlace(record)}
                    className={`block w-full px-3 py-2 text-start ${selected ? 'bg-primary/10' : 'hover:bg-accent'}`}
                  >
                    <span dir="auto" className="block text-sm">{summary.displayName || summary.name || t('placePicker.untitled')}</span>
                    <span className={`mt-0.5 block text-2xs ${known ? 'text-success-text' : 'text-muted-foreground'}`}>
                      {known
                        ? formatCoordinatePair(known.latitude, known.longitude)
                        : t('placeSelector.noCoordinates', { defaultValue: 'No coordinates yet' })}
                    </span>
                  </button>
                );
              })}
            </div>
            {visiblePlaces.length > MAX_VISIBLE_PLACES && (
              <p className="mt-1 text-2xs text-muted-foreground">
                {t('placeSelector.moreResults', {
                  defaultValue: 'Showing the first {shown} of {total} places — keep typing to narrow the list.',
                  shown: MAX_VISIBLE_PLACES,
                  total: visiblePlaces.length,
                })}
              </p>
            )}
          </div>
        )}

        <div className="border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={runLookup} disabled={lookup.loading || !query.trim()}>
              {lookup.loading
                ? t('placeLookup.candidates.loading')
                : t('placeSelector.lookup', { defaultValue: 'Look up coordinates by name' })}
            </Button>
          </div>
          {lookup.error ? (
            <p role="alert" className="mt-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive-text">{lookup.error}</p>
          ) : null}
          {candidates.length > 0 && (
            <fieldset className="mt-3">
              <legend className="mb-2 text-xs font-semibold text-muted-foreground">
                {lookup.query
                  ? t('placeLookup.candidates.subtitle', { query: lookup.query })
                  : t('placeLookup.candidates.results', { count: candidates.length })}
              </legend>
              <div className="max-h-64 space-y-2 overflow-y-auto">
                {candidates.map((candidate) => {
                  const checked = candidate.candidateId === candidateId;
                  const highlighted = checked || candidate.candidateId === hoveredCandidateId;
                  return (
                    <label
                      key={candidate.candidateId}
                      // Hover and focus are the same signal on the map, so a
                      // keyboard user tabbing the list sees the same marker
                      // grow that a mouse user sees.
                      onMouseEnter={() => setHoveredCandidateId(candidate.candidateId)}
                      onMouseLeave={() => setHoveredCandidateId((current) => (current === candidate.candidateId ? '' : current))}
                      onFocus={() => setHoveredCandidateId(candidate.candidateId)}
                      onBlur={() => setHoveredCandidateId((current) => (current === candidate.candidateId ? '' : current))}
                      className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${checked ? 'border-primary bg-primary/10' : highlighted ? 'border-interactive bg-accent' : 'border-border hover:bg-accent'}`}
                    >
                      <input
                        type="radio"
                        name="place-selector-candidate"
                        value={candidate.candidateId}
                        checked={checked}
                        onChange={() => chooseCandidate(candidate)}
                        className="mt-1"
                      />
                      <span className="min-w-0 flex-1">
                        <span dir="auto" className="block text-sm font-semibold">{candidate.name || candidate.displayName}</span>
                        <span dir="auto" className="mt-0.5 block text-xs text-muted-foreground">{candidate.displayName}</span>
                        <span className="mt-1 block text-2xs text-muted-foreground">
                          {featureLabel(candidate, t)} · {formatCoordinatePair(candidate.latitude, candidate.longitude)}
                        </span>
                        <span className="mt-0.5 block text-2xs text-muted-foreground">
                          {providerLabel(candidate, t)}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
        </div>

        {showDetailFields && (
          <details className="border-t border-border pt-3">
            <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
              {t('placeSelector.detailsToggle', { defaultValue: 'Locality, region and country' })}
            </summary>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <DetailField id="locality" label={t('placeSelector.fields.locality', { defaultValue: 'Locality (city / town)' })} details={details} setDetails={setDetails} />
              <DetailField id="postalCode" label={t('placeSelector.fields.postalCode', { defaultValue: 'Postal code' })} details={details} setDetails={setDetails} />
              <DetailField id="adminLevel3" label={t('placeSelector.fields.adminLevel3', { defaultValue: 'County / district' })} details={details} setDetails={setDetails} />
              <DetailField id="adminLevel2" label={t('placeSelector.fields.adminLevel2', { defaultValue: 'State / province' })} details={details} setDetails={setDetails} />
              <DetailField id="adminLevel1" label={t('placeSelector.fields.adminLevel1', { defaultValue: 'Region' })} details={details} setDetails={setDetails} />
              <DetailField id="country" label={t('placeSelector.fields.country', { defaultValue: 'Country' })} details={details} setDetails={setDetails} />
              <DetailField id="countryCode" label={t('placeSelector.fields.countryCode', { defaultValue: 'ISO code (US, GB…)' })} details={details} setDetails={setDetails} maxLength={3} />
            </div>
            <label className="mt-2 block">
              <span className="text-xs text-muted-foreground">{t('placeSelector.fields.notes', { defaultValue: 'Notes' })}</span>
              <textarea
                rows={2}
                dir="auto"
                value={details.notes}
                onChange={(event) => setDetails((current) => ({ ...current, notes: event.target.value }))}
                className={formClasses.textarea}
              />
            </label>
          </details>
        )}
      </div>

      <div className="min-w-0 space-y-3">
        <div>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-muted-foreground">
              {t('placeSelector.positionHeading', { defaultValue: 'Position' })}
            </h3>
            <span className={`inline-flex items-center gap-1 text-2xs ${hasPin ? 'text-success-text' : 'text-muted-foreground'}`}>
              <MapPin className="h-3 w-3" aria-hidden="true" />
              {hasPin
                ? t('placeSelector.hasCoordinates', { defaultValue: 'Coordinates set' })
                : t('placeSelector.noCoordinates', { defaultValue: 'No coordinates yet' })}
            </span>
          </div>
          {/* A deliberate height, not an aspect ratio: this sheet scrolls, and
              on a 390px phone a percentage-height map inside a scrolling card
              collapses to nothing. 224px is enough to aim a pin with a thumb
              without pushing the coordinate readout off screen. */}
          <div className="h-56 overflow-hidden rounded-md border border-border sm:h-72" data-testid="place-selector-map">
            <MapView
              center={mapView.center}
              zoom={mapView.zoom}
              bounds={mapView.bounds}
              markers={markers}
              onClick={setPinFromMap}
              showControls={false}
              emptyMessage={hasPin || candidates.length ? '' : t('placeSelector.mapEmpty', { defaultValue: 'Click anywhere on the map to drop a pin here.' })}
            />
          </div>
          {/* The legend sits below the map, in normal flow. Everything floating
              over the canvas belongs to ui/Map.jsx: its own chrome is one
              top-anchored stack, and the bottom-right corner is MapLibre's
              attribution and zoom cluster. */}
          {candidates.length > 0 && (
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-full border border-background" style={{ background: 'hsl(var(--interactive) / 0.45)' }} aria-hidden="true" />
                {t('placeSelector.legendSuggestion', { defaultValue: 'Suggestion — click to choose it' })}
              </span>
              {hasPin && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-3 w-3 rounded-full border border-background" style={{ background: 'hsl(var(--primary))' }} aria-hidden="true" />
                  {t('placeSelector.legendPin', { defaultValue: 'The position that will be saved' })}
                </span>
              )}
            </p>
          )}
          <p className="mt-1 text-2xs text-muted-foreground">
            {t('placeSelector.mapHint', {
              defaultValue: 'Click the map to drop a pin, drag it to fine-tune. The pin works even when the background map cannot load — the numbers below are what gets saved.',
            })}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">{t('placeSelector.latitude', { defaultValue: 'Latitude' })}</span>
            <input
              inputMode="decimal"
              value={latitudeValue}
              onChange={(event) => editCoordinate('latitude', event.target.value)}
              className={formClasses.input}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">{t('placeSelector.longitude', { defaultValue: 'Longitude' })}</span>
            <input
              inputMode="decimal"
              value={longitudeValue}
              onChange={(event) => editCoordinate('longitude', event.target.value)}
              className={formClasses.input}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-2xs text-muted-foreground" data-testid="place-selector-dms">
            {hasPin ? `${formatDms(pin.latitude, 'N', 'S')} ${formatDms(pin.longitude, 'E', 'W')}` : ''}
          </span>
          <Button variant="outline" size="sm" onClick={clearPin} disabled={!hasPin}>
            {t('placeSelector.clearCoordinates', { defaultValue: 'Clear coordinates' })}
          </Button>
        </div>

        {error ? (
          <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive-text">{error}</p>
        ) : null}

        {selectedCandidate && (
          <CandidateDetails
            candidate={selectedCandidate}
            nameForms={nameForms}
            nameFormIndex={Math.min(nameFormIndex, Math.max(0, nameForms.length - 1))}
            onChooseNameForm={chooseNameForm}
            locale={localization.locale}
            t={t}
          />
        )}
      </div>
    </Sheet>
  );
}

function DetailField({ id, label, details, setDetails, maxLength }) {
  return (
    <label className="block">
      <span className="text-xs text-muted-foreground">{label}</span>
      <input
        dir="auto"
        maxLength={maxLength}
        value={details[id]}
        onChange={(event) => setDetails((current) => ({ ...current, [id]: event.target.value }))}
        className={formClasses.inputCompact}
      />
    </label>
  );
}

/**
 * Everything the geocoder knows about the highlighted candidate. Carried over
 * wholesale from the candidate sheet this component replaced — the name-form
 * picker in particular is the only way to say "call it بغداد, not Baghdad".
 */
function CandidateDetails({ candidate, nameForms, nameFormIndex, onChooseNameForm, locale, t }) {
  const population = candidate.population
    ? new Intl.NumberFormat(locale).format(candidate.population)
    : '';
  return (
    <div className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-muted-foreground">{t('placeLookup.candidates.nameForm')}</span>
        <select
          value={String(nameFormIndex)}
          onChange={(event) => onChooseNameForm(Number(event.target.value))}
          className={formClasses.input}
        >
          {nameForms.map((form, index) => (
            <option key={`${form.name}-${form.language}-${index}`} value={String(index)}>
              {form.name} — {nameFormDescription(form, t)}
            </option>
          ))}
        </select>
      </label>
      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg border border-border p-3 text-xs">
        <dt className="text-muted-foreground">{t('placeLookup.candidates.feature')}</dt>
        <dd>{featureLabel(candidate, t)} ({candidate.featureClass || '—'} / {candidate.featureCode || '—'})</dd>
        <dt className="text-muted-foreground">{t('placeLookup.candidates.population')}</dt>
        <dd>{population || t('placeLookup.candidates.notAvailable')}</dd>
        <dt className="text-muted-foreground">{t('placeLookup.candidates.provider')}</dt>
        <dd>{providerLabel(candidate, t)}</dd>
        {candidate.geoNameID ? (
          <>
            <dt className="text-muted-foreground">{t('placeLookup.candidates.geoNameId')}</dt>
            <dd>{candidate.geoNameID}</dd>
          </>
        ) : null}
      </dl>
      {candidate.hierarchy?.length ? (
        <section>
          <h3 className="mb-1 text-xs font-semibold text-muted-foreground">{t('placeLookup.candidates.hierarchy')}</h3>
          <ol className="space-y-1 rounded-lg border border-border p-3 text-xs">
            {candidate.hierarchy.map((item, index) => (
              <li key={`${item.level}-${item.value}-${index}`} className="flex gap-2">
                <span className="min-w-24 text-muted-foreground">{hierarchyLabel(item.level, t)}</span>
                <span dir="auto">{item.value}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

function featureLabel(candidate, t) {
  const value = String(candidate.featureCode || candidate.featureClass || '').toLocaleLowerCase();
  if (/church|place_of_worship|(^|\.)ch$|chur/.test(value)) return t('placeLookup.features.church');
  if (/cemetery|grave|cem|cmty/.test(value)) return t('placeLookup.features.cemetery');
  if (/city|town|village|hamlet|ppl|municipality/.test(value)) return t('placeLookup.features.city');
  if (/country|state|county|administrative|adm/.test(value)) return t('placeLookup.features.administrative');
  if (/building|amenity|tourism|historic|poi|spot/.test(value)) return t('placeLookup.features.poi');
  return t('placeLookup.features.place');
}

function nameFormDescription(form, t) {
  const kind = t(`placeLookup.nameKinds.${form.kind || 'alternate'}`);
  return form.language ? t('placeLookup.candidates.nameKindLanguage', { kind, language: form.language }) : kind;
}

function hierarchyLabel(level, t) {
  const known = ['neighbourhood', 'suburb', 'cityDistrict', 'locality', 'county', 'state', 'country', 'admin1', 'admin2', 'admin3', 'admin4'];
  return known.includes(level) ? t(`placeLookup.hierarchy.${level}`) : level;
}

export default PlaceSelector;
