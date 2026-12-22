/**
 * MapView — every Place with coordinates plotted on an interactive basemap.
 * Click a marker to jump to its record in the Places editor.
 */
import React, { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useRecords } from '../lib/data/useRecords.js';
import { refToRecordName } from '../lib/recordRef.js';
import { formatInteger } from '../lib/i18n.js';
import { pointBounds } from '../lib/statisticMapData.js';
import { lookupProviderLabel, placeLookupProvider } from '../lib/placeCoordinateCoverage.js';
import { placeSummary } from '../models/index.js';
import { Map as BaseMap } from '../components/map/Map.jsx';
import { Button } from '../components/ui/Button.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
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
  const { t, localization } = useTranslation();
  const navigate = useNavigate();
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
          ? t('mapView.markerFromLookup', { name, provider: lookupProviderLabel(provider) })
          : name,
        onClick: () => navigate(`/places?placeId=${encodeURIComponent(p.recordName)}`),
      });
    }
    return { markers: out, geocodedCount: geocoded };
  }, [places, coordinates, navigate, scopedPlaceIds, onlyLookedUp, t]);

  const bounds = useMemo(() => pointBounds(markers), [markers]);

  // Shared with /globe and /maps-diagram: one count of what cannot be drawn,
  // one way to fix it. Silent when every place already has coordinates.
  const coverage = usePlaceCoordinateCoverage({ places, coordinates, loading });
  const nothingPlotted = markers.length === 0;
  // Suppress the Map's own one-line caption when the coverage panel is about to
  // say the same thing at greater length.
  const coverageExplainsEmpty = nothingPlotted && coverage.canShowEmptyState;

  const number = (value) => formatInteger(value, localization);
  const summary = () => {
    if (loading) return t('mapView.loading');
    if (places.length === 0) return t('mapView.noPlaces');
    if (onlyLookedUp) return t('mapView.plottedLookedUp', { count: number(markers.length) });
    return t('mapView.plotted', { count: number(markers.length), total: number(places.length) });
  };
  const toolbar = coverage.hasMissing || onlyLookedUp || (geocodedCount > 0 && !loading);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('mapView.title')} summary={summary()}>
        {toolbar ? (
          <>
            <MissingCoordinatesChip coverage={coverage} />
            {onlyLookedUp ? (
              <Button size="sm" className="max-md:h-10" onClick={() => navigate('/map')}>{t('mapView.showAllPlaces')}</Button>
            ) : geocodedCount > 0 && !loading ? (
              // Only offered when there is something to review, and never phrased
              // as a problem: a looked-up coordinate is usually right.
              <Button size="sm" className="max-md:h-10" onClick={() => navigate('/map?source=lookup')}>
                {t('mapView.reviewLookedUp', { count: number(geocodedCount) })}
              </Button>
            ) : null}
          </>
        ) : null}
      </PageHeader>
      <div className="relative min-h-0 flex-1">
        <BaseMap
          bounds={bounds}
          markers={markers}
          emptyMessage={loading || coverageExplainsEmpty ? '' : t('mapView.empty')}
        />
        <MissingCoordinatesEmptyState coverage={coverage} visible={nothingPlotted} />
      </div>
    </div>
  );
}
