/** Globe — every event whose place has coordinates, on a globe. */
import React, { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { MapLegend } from '../components/charts/MapLegend.jsx';
import { MapYears } from '../components/charts/MapYears.jsx';
import { useMapEvents } from '../components/charts/useMapEvents.js';
import { VisualOptionsDrawer } from '../components/charts/VisualOptionsDrawer.jsx';
import { MissingCoordinatesChip, MissingCoordinatesEmptyState } from '../components/PlaceCoordinateCoverage.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Map as MapView } from '../components/map/Map.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { eventTypeLabel } from '../lib/catalogs.js';
import { formatInteger } from '../lib/i18n.js';
import { mapEventMatches, pointCenter } from '../lib/statisticMapData.js';
import {
  attachEventCounts,
  buildChronologicalConnections,
  colorForVisualEvent,
  EVENT_COLORS,
  eventOverlay,
  heatmapOptions,
  normalizeVisualViewOptions,
  usesHeatMap,
  usesMarkerPins,
} from '../lib/visualViewOptions.js';
import { formatEventDate } from '../utils/formatDate.js';

const OVERLAYS = Object.keys(EVENT_COLORS);

export default function Globe() {
  const { t, localization } = useTranslation();
  const [overlay, setOverlay] = useState('all');
  const [yearRange, setYearRange] = useState(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [options, setOptions] = useState(() => normalizeVisualViewOptions('globe'));
  const { loading, events, yearBounds, coverage, nothingPlotted, coverageExplainsEmpty } = useMapEvents();

  const shown = useMemo(() => events.filter((event) => (
    (overlay === 'all' || eventOverlay(event.conclusionType) === overlay) && mapEventMatches(event, options, yearRange)
  )), [events, overlay, options, yearRange]);

  const counts = useMemo(() => {
    const result = { all: events.length };
    for (const event of events) {
      const id = eventOverlay(event.conclusionType);
      result[id] = (result[id] || 0) + 1;
    }
    return result;
  }, [events]);

  const center = useMemo(() => pointCenter(shown), [shown]);
  const markers = useMemo(() => (options.colorBy === 'events-count' ? attachEventCounts(shown) : shown).map((event) => ({
    id: event.recordName,
    year: event.year,
    lat: event.lat,
    lng: event.lng,
    color: colorForVisualEvent(event, options, yearBounds),
    size: options.markerSize,
    popup: [eventTypeLabel(event.conclusionType), event.subjectName, formatEventDate(event.date), event.placeName].filter(Boolean).join(' · '),
  })), [shown, options, yearBounds]);
  const connections = useMemo(
    () => buildChronologicalConnections(markers, options.connectionLines, { connectionColor: options.connectionColor }),
    [markers, options.connectionLines, options.connectionColor],
  );

  const number = (value) => formatInteger(value, localization);
  const legend = options.colorBy === 'event' && usesMarkerPins(options) && markers.length
    ? OVERLAYS.filter((id) => counts[id]).map((id) => [EVENT_COLORS[id], t(`maps.type.${id}`)])
    : [];

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('nav.globe')}
        summary={loading ? t('statisticMaps.loading') : t('maps.eventCount', { shown: number(shown.length), total: number(events.length) })}
        actions={(
          <Button size="sm" className="max-md:h-10" aria-pressed={optionsOpen} onClick={() => setOptionsOpen((open) => !open)}>
            <SlidersHorizontal size={15} aria-hidden="true" />
            <span className="max-sm:sr-only">{t('maps.options')}</span>
          </Button>
        )}
      >
        <div className="w-52 max-md:w-auto max-md:min-w-0 max-md:flex-1">
          <Select
            ariaLabel={t('maps.eventType')}
            value={overlay}
            onChange={setOverlay}
            options={['all', ...OVERLAYS].map((id) => ({ value: id, label: `${t(`maps.type.${id}`)} (${number(counts[id] || 0)})` }))}
          />
        </div>
        <MapYears bounds={yearBounds} range={yearRange} onChange={setYearRange} />
        <MissingCoordinatesChip coverage={coverage} />
      </PageHeader>
      <div className="relative flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <MapView
            center={center}
            zoom={1.6}
            markers={markers}
            showMarkers={usesMarkerPins(options)}
            connections={connections}
            heatmap={heatmapOptions(options, usesHeatMap(options))}
            projection={GLOBE}
            background={options.globeBackground === 'light' ? '#eef2f7' : '#0a0a14'}
            connectionOptions={{ pattern: options.connectionPattern, width: options.connectionWidth, animate: options.animateConnections }}
            sunMode={options.sunMode}
            tileNames={options.tileNames}
            mapType={options.mapType}
            displayCurrentLocation={options.displayCurrentLocation}
            emptyMessage={loading || coverageExplainsEmpty ? '' : t(events.length ? 'maps.noMatch' : 'maps.noEvents')}
          >
            <MapLegend items={legend} />
          </MapView>
          <MissingCoordinatesEmptyState coverage={coverage} visible={nothingPlotted} />
        </div>
        {optionsOpen ? (
          <VisualOptionsDrawer kind="globe" options={options} onChange={setOptions} onClose={() => setOptionsOpen(false)} without={['slideshow']} />
        ) : null}
      </div>
    </div>
  );
}

const GLOBE = { type: 'globe' };
