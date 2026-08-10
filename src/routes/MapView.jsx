/**
 * MapView — every Place with coordinates plotted on an interactive basemap.
 * Click a marker to jump to its record in the Places editor.
 */
import React, { useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useRecords } from '../lib/data/useRecords.js';
import { refToRecordName } from '../lib/recordRef.js';
import { lookupProviderLabel, placeLookupProvider } from '../lib/placeCoordinateCoverage.js';
import { placeSummary } from '../models/index.js';
import { Map as BaseMap } from '../components/ui/Map.jsx';
import { MapModeSwitch } from '../components/ui/MapModeSwitch.jsx';
import {
  MissingCoordinatesChip,
  MissingCoordinatesEmptyState,
  usePlaceCoordinateCoverage,
} from '../components/PlaceCoordinateCoverage.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';

function parseCoord(v) {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

export default function MapView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const scopedPersonId = searchParams.get('person') || '';
  const scopedFamilyId = searchParams.get('family') || '';
  // Set by the batch lookup's "Show looked-up places on the map": narrows the
  // map to the coordinates a geocoder produced so they can be checked.
  const onlyLookedUp = searchParams.get('source') === 'lookup';
  const { records: places, loading: placesLoading } = useRecords('Place');
  const { records: coordinates, loading: coordinatesLoading } = useRecords('Coordinate');
  const { records: personEvents, loading: personEventsLoading } = useRecords('PersonEvent');
  const { records: familyEvents, loading: familyEventsLoading } = useRecords('FamilyEvent');
  const { records: families, loading: familiesLoading } = useRecords('Family');
  const loading = placesLoading || coordinatesLoading || personEventsLoading || familyEventsLoading || familiesLoading;
  const inViews = location.pathname.startsWith('/views/');

  const navigateMapMode = (mode) => {
    const targets = inViews
      ? { map: '/views/virtual-map', globe: '/views/virtual-globe', statistics: '/views/statistic-maps' }
      : { map: '/map', globe: '/globe', statistics: '/maps-diagram' };
    navigate(targets[mode] || targets.map);
  };

  const scopedPlaceIds = useMemo(() => {
    if (!scopedPersonId && !scopedFamilyId) return null;
    const personIds = new Set(scopedPersonId ? [scopedPersonId] : []);
    if (scopedFamilyId) {
      const family = families.find((record) => record.recordName === scopedFamilyId);
      const manId = refToRecordName(family?.fields?.man?.value);
      const womanId = refToRecordName(family?.fields?.woman?.value);
      if (manId) personIds.add(manId);
      if (womanId) personIds.add(womanId);
    }
    const ids = new Set();
    for (const event of personEvents) {
      if (!personIds.has(refToRecordName(event.fields?.person?.value))) continue;
      const placeId = refToRecordName(event.fields?.place?.value) || refToRecordName(event.fields?.assignedPlace?.value);
      if (placeId) ids.add(placeId);
    }
    for (const event of familyEvents) {
      if (scopedFamilyId !== refToRecordName(event.fields?.family?.value)) continue;
      const placeId = refToRecordName(event.fields?.place?.value) || refToRecordName(event.fields?.assignedPlace?.value);
      if (placeId) ids.add(placeId);
    }
    return ids;
  }, [families, familyEvents, personEvents, scopedFamilyId, scopedPersonId]);

  const { markers, geocodedCount } = useMemo(() => {
    const coordByPlace = new Map();
    for (const coord of coordinates) {
      const placeId = refToRecordName(coord.fields?.place?.value);
      if (placeId) coordByPlace.set(placeId, coord);
    }

    const out = [];
    let geocoded = 0;
    for (const p of places) {
      if (scopedPlaceIds && !scopedPlaceIds.has(p.recordName)) continue;
      const coordinateRef = refToRecordName(p.fields?.coordinate?.value);
      const coord =
        (coordinateRef && coordinates.find((c) => c.recordName === coordinateRef)) ||
        coordByPlace.get(p.recordName);
      const lat = parseCoord(coord?.fields?.latitude?.value ?? p.fields?.latitude?.value);
      const lng = parseCoord(coord?.fields?.longitude?.value ?? p.fields?.longitude?.value);
      if (lat == null || lng == null) continue;
      // A coordinate a geocoder guessed and one a genealogist recorded look
      // identical on a map. `lookupProvider` is the only thing separating them,
      // so the popup says which it is and `?source=lookup` shows just the
      // guesses — that is how a bad batch match is found after the fact.
      const provider = placeLookupProvider(p);
      if (provider) geocoded += 1;
      if (onlyLookedUp && !provider) continue;
      const s = placeSummary(p);
      const name = s?.displayName || s?.name || p.recordName;
      out.push({
        id: p.recordName,
        lat,
        lng,
        popup: provider
          ? t('mapView.markerFromLookup', {
            name,
            provider: lookupProviderLabel(provider),
            defaultValue: `${name} — coordinates from ${lookupProviderLabel(provider)}`,
          })
          : name,
        onClick: () => navigate(`/places?placeId=${encodeURIComponent(p.recordName)}`),
      });
    }
    return { markers: out, geocodedCount: geocoded };
  }, [places, coordinates, navigate, scopedPlaceIds, onlyLookedUp, t]);

  // Frame the marker bounding box so spread-out places stay in view instead of
  // opening on empty ocean at the geometric midpoint. Fall back to a world view
  // when nothing is plotted. The Map component fits the bounds (padding/maxZoom).
  const initial = useMemo(() => {
    if (markers.length === 0) return { center: [0, 20], zoom: 1.5, bounds: null };
    const lats = markers.map((m) => m.lat);
    const lngs = markers.map((m) => m.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    return {
      center: [(minLng + maxLng) / 2, (minLat + maxLat) / 2],
      zoom: 4,
      bounds: [[minLng, minLat], [maxLng, maxLat]],
    };
  }, [markers]);

  // Shared with /globe and /maps-diagram: one count of what cannot be drawn,
  // one way to fix it. Silent when every place already has coordinates.
  const coverage = usePlaceCoordinateCoverage({ places, coordinates, loading });
  const nothingPlotted = markers.length === 0;
  // Suppress the Map's own one-line caption when the coverage panel is about to
  // say the same thing at greater length.
  const coverageExplainsEmpty = nothingPlotted && coverage.canShowEmptyState;

  return (
    <div className="flex flex-col h-full">
      <header className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-border bg-card">
        <strong className="text-sm">{t('mapView.title', { defaultValue: 'Maps' })}</strong>
        <MapModeSwitch activeMode="map" onModeChange={navigateMapMode} />
        <span className="text-xs text-muted-foreground">
          {loading
            ? t('mapView.loading', { defaultValue: 'Loading places…' })
            : places.length === 0
              ? t('mapView.noPlaces', { defaultValue: 'No places in this tree yet' })
              : onlyLookedUp
                ? t('mapView.plottedLookedUp', { count: markers.length, defaultValue: `${markers.length} places whose coordinates came from a lookup service` })
                : t('mapView.plotted', { count: markers.length, total: places.length, defaultValue: `${markers.length} of ${places.length} places plotted` })}
        </span>
        <MissingCoordinatesChip coverage={coverage} />
        {onlyLookedUp ? (
          <button
            type="button"
            onClick={() => navigate(inViews ? '/views/virtual-map' : '/map')}
            className="inline-flex h-8 items-center rounded-md border border-input bg-secondary px-2.5 text-xs hover:bg-accent"
          >
            {t('mapView.showAllPlaces', { defaultValue: 'Show all places' })}
          </button>
        ) : geocodedCount > 0 && !loading ? (
          // Only offered when there is something to review, and never phrased
          // as a problem: a looked-up coordinate is usually right.
          <button
            type="button"
            onClick={() => navigate(inViews ? '/views/virtual-map?source=lookup' : '/map?source=lookup')}
            className="inline-flex h-8 items-center rounded-md border border-input bg-secondary px-2.5 text-xs hover:bg-accent"
          >
            {t('mapView.reviewLookedUp', { count: geocodedCount, defaultValue: `Review ${geocodedCount} looked-up` })}
          </button>
        ) : null}
      </header>
      <div className="flex-1 relative">
        <BaseMap
          center={initial.center}
          zoom={initial.zoom}
          bounds={initial.bounds}
          markers={markers}
          emptyMessage={loading || coverageExplainsEmpty ? '' : t('mapView.empty', { defaultValue: 'No coordinates available. Assign coordinates to places to make them appear on the map.' })}
        />
        <MissingCoordinatesEmptyState coverage={coverage} visible={nothingPlotted} />
      </div>
    </div>
  );
}
