/**
 * Statistic maps — the tree's events, or a figure worked out from them, by
 * place. The side panel lists what is on the map, shows the pressed event, or
 * holds the map options.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { List, Pause, Play, Palette } from 'lucide-react';
import { BdiText } from '../components/BdiText.jsx';
import { MapLegend } from '../components/charts/MapLegend.jsx';
import { MapYears } from '../components/charts/MapYears.jsx';
import { useMapEvents } from '../components/charts/useMapEvents.js';
import { VisualOptionsDrawer } from '../components/charts/VisualOptionsDrawer.jsx';
import { FiltersMenu } from '../components/lists/FiltersMenu.jsx';
import { MissingCoordinatesChip, MissingCoordinatesEmptyState } from '../components/PlaceCoordinateCoverage.jsx';
import { Button, buttonClasses } from '../components/ui/Button.jsx';
import { Map as MapView } from '../components/map/Map.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { SidePanel } from '../components/ui/SidePanel.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { eventTypeLabel } from '../lib/catalogs.js';
import { formatDecimal, formatInteger } from '../lib/i18n.js';
import {
  aggregateLegend,
  buildAggregateStatisticPoints,
  GENDER_COLORS,
  mapEventMatches,
  nextSlideRange,
  pointBounds,
  STATISTIC_MAP_SOURCES,
  statisticColor,
  statisticEventMatches,
  VALUE_COLORS,
} from '../lib/statisticMapData.js';
import { useIsMobile } from '../lib/useIsMobile.js';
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
import { genderLabel } from '../models/index.js';
import { formatEventDate } from '../utils/formatDate.js';

/** Rows in the list; the filters reach the rest. */
const MAX_ROWS = 300;

export default function MapsDiagram() {
  const { t, localization } = useTranslation();
  const isMobile = useIsMobile();
  const [sourceId, setSourceId] = useState('events');
  const [subjectId, setSubjectId] = useState('');
  const [eventType, setEventType] = useState('');
  const [yearRange, setYearRange] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [playing, setPlaying] = useState(false);
  // null | 'list' | 'options'
  const [panel, setPanel] = useState(isMobile ? null : 'list');
  const [options, setOptions] = useState(() => normalizeVisualViewOptions('mapStory'));
  const { loading, events, yearBounds, coverage, nothingPlotted, coverageExplainsEmpty, families, childRelations } = useMapEvents();

  const source = STATISTIC_MAP_SOURCES.find((item) => item.id === sourceId);
  const number = (value) => formatInteger(value, localization);

  const subjects = useMemo(
    () => [...new Map(events.filter((event) => event.subjectId && event.subjectName).map((event) => [event.subjectId, event.subjectName])).entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, localization.locale)),
    [events, localization.locale],
  );
  const eventTypes = useMemo(
    () => [...new Set(events.map((event) => event.conclusionType))]
      .map((value) => ({ value, label: eventTypeLabel(value) }))
      .sort((a, b) => a.label.localeCompare(b.label, localization.locale)),
    [events, localization.locale],
  );

  // What the statistic and the filters leave, over all years; the map is framed
  // on these, so it stays still while the years change.
  const inScope = useMemo(() => {
    if (source.aggregate) return buildAggregateStatisticPoints(source.id, { events, families, childRelations });
    return events.filter((event) => (
      statisticEventMatches(event, source)
      && (!eventType || event.conclusionType === eventType)
      && (!subjectId || event.subjectId === subjectId)
      && mapEventMatches(event, options, null)
    ));
  }, [source, events, families, childRelations, eventType, subjectId, options]);
  const shown = useMemo(
    () => (source.aggregate || !yearRange ? inScope : inScope.filter((event) => mapEventMatches(event, options, yearRange))),
    [source, inScope, options, yearRange],
  );
  const bounds = useMemo(
    () => pointBounds(options.slideshowFit && playing && shown.length ? shown : inScope),
    [inScope, shown, options.slideshowFit, playing],
  );

  const { slideshowYearStep: step, slideshowExpandRange: expand, slideshowSkipEmptyYears: skipEmpty, slideshowDelayMs: delay } = options;
  useEffect(() => {
    if (!playing || !yearBounds) return undefined;
    const hasEvents = (range) => !skipEmpty || inScope.some((event) => event.year >= range[0] && event.year <= range[1]);
    const id = setInterval(() => setYearRange((range) => nextSlideRange(range || yearBounds, yearBounds, { step, expand, hasEvents })), delay);
    return () => clearInterval(id);
  }, [playing, yearBounds, inScope, step, expand, skipEmpty, delay]);

  const play = () => {
    if (!options.slideshowStartCurrentYear || !yearRange) setYearRange(nextSlideRange(yearBounds, yearBounds, { step }));
    setPlaying(true);
  };

  const changeSource = (id) => {
    setSourceId(id);
    setSelectedId(null);
    if (STATISTIC_MAP_SOURCES.find((item) => item.id === id).aggregate) {
      setPlaying(false);
      setYearRange(null);
    }
  };

  const valueText = (value, unit) => t(`statisticMaps.units.${unit}`, { value: formatDecimal(value, localization) });
  const markers = useMemo(() => (options.colorBy === 'events-count' ? attachEventCounts(shown) : shown).map((event) => ({
    id: event.recordName,
    year: event.year,
    lat: event.lat,
    lng: event.lng,
    color: event.color || statisticColor(event, source) || colorForVisualEvent(event, options, yearBounds),
    size: event.size || options.markerSize,
    popup: source.aggregate
      ? t('statisticMaps.aggregatePopup', { place: event.placeName, value: t(`statisticMaps.units.${event.unit}`, { value: formatDecimal(event.value, localization) }), count: event.sampleCount })
      : [eventTypeLabel(event.conclusionType), event.subjectName, formatEventDate(event.date), event.placeName].filter(Boolean).join(' · '),
    onClick: () => setSelectedId(event.recordName),
  })), [shown, source, options, yearBounds, localization, t]);
  const connections = useMemo(
    () => (source.aggregate ? [] : buildChronologicalConnections(markers, options.connectionLines, { connectionColor: options.connectionColor })),
    [source, markers, options.connectionLines, options.connectionColor],
  );

  const showPins = Boolean(source.aggregate) || (source.mode !== 'heat' && usesMarkerPins(options)) || options.markerMode === 'pins-heat';
  const legend = () => {
    if (!shown.length || !showPins) return null;
    if (source.aggregate) {
      const { min, max, unit } = aggregateLegend(shown);
      return <MapLegend items={[[VALUE_COLORS[0], valueText(min, unit)], ...(max > min ? [[VALUE_COLORS.at(-1), valueText(max, unit)]] : [])]} />;
    }
    if (source.colorBy === 'gender') return <MapLegend items={Object.entries(GENDER_COLORS).map(([gender, color]) => [color, genderLabel(Number(gender))])} />;
    if (source.colorBy || options.colorBy !== 'event') return null;
    const kinds = new Set(shown.map((event) => eventOverlay(event.conclusionType)));
    return <MapLegend items={Object.keys(EVENT_COLORS).filter((id) => kinds.has(id)).map((id) => [EVENT_COLORS[id], t(`maps.type.${id}`)])} />;
  };

  const selected = shown.find((event) => event.recordName === selectedId);
  const activeFilters = (eventType ? 1 : 0) + (subjectId ? 1 : 0);
  const togglePanel = (id) => {
    setSelectedId(null);
    setPanel((current) => (current === id && !selected ? null : id));
  };
  const panelButton = (id, Icon, label) => (
    <Button size="sm" className="max-md:h-10" aria-pressed={panel === id && !selected} onClick={() => togglePanel(id)}>
      <Icon size={15} aria-hidden="true" />
      <span className="max-sm:sr-only">{label}</span>
    </Button>
  );

  const sidePanel = () => {
    if (selected) return <EventPanel event={selected} valueText={valueText} onClose={() => setSelectedId(null)} />;
    if (panel === 'options') return <VisualOptionsDrawer options={options} onChange={setOptions} onClose={() => setPanel(null)} />;
    if (panel !== 'list') return null;
    return (
      <SidePanel title={t(source.aggregate ? 'maps.places' : 'maps.events')} onClose={() => setPanel(null)}>
        {shown.length === 0 ? <p className="text-sm text-muted-foreground">{t('maps.noMatch')}</p> : (
          <ul className="-mx-2">
            {shown.slice(0, MAX_ROWS).map((event) => (
              <li key={event.recordName}>
                <button
                  type="button"
                  onClick={() => setSelectedId(event.recordName)}
                  className="flex min-h-11 w-full flex-col justify-center rounded-md px-2 py-1.5 text-start hover:bg-accent"
                >
                  <span className="text-sm">
                    {source.aggregate
                      ? <BdiText>{event.placeName}</BdiText>
                      : <>{eventTypeLabel(event.conclusionType)}{event.subjectName ? <> · <BdiText>{event.subjectName}</BdiText></> : null}</>}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {source.aggregate
                      ? valueText(event.value, event.unit)
                      : <>{formatEventDate(event.date) || t('maps.undated')} · <BdiText>{event.placeName}</BdiText></>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {shown.length > MAX_ROWS ? <p className="pt-3 text-xs text-muted-foreground">{t('maps.moreRows', { count: number(MAX_ROWS) })}</p> : null}
      </SidePanel>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('nav.mapsDiagram')}
        summary={loading ? t('statisticMaps.loading') : source.aggregate ? null : t('maps.eventCount', { shown: number(shown.length), total: number(events.length) })}
        actions={(
          <>
            {panelButton('list', List, t('maps.list'))}
            {panelButton('options', Palette, t('maps.options'))}
          </>
        )}
      >
        <div className="w-64 max-md:w-full">
          <Select
            ariaLabel={t('maps.statistic')}
            value={sourceId}
            onChange={changeSource}
            options={STATISTIC_MAP_SOURCES.map((item) => ({ value: item.id, label: t(`statisticMaps.sources.${item.labelKey}`) }))}
          />
        </div>
        {source.aggregate ? null : (
          <>
            <MapYears bounds={yearBounds} range={yearRange} onChange={(range) => { setPlaying(false); setYearRange(range); }}>
              <Button className="max-md:h-11" onClick={playing ? () => setPlaying(false) : play}>
                {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" className="rtl:rotate-180" />}
                {t(playing ? 'maps.stop' : 'maps.play')}
              </Button>
            </MapYears>
            <FiltersMenu activeCount={activeFilters} onReset={() => { setEventType(''); setSubjectId(''); }}>
              <label>
                <span className="text-xs text-muted-foreground">{t('maps.eventType')}</span>
                <Select ariaLabel={t('maps.eventType')} value={eventType} onChange={setEventType} options={[{ value: '', label: t('maps.type.all') }, ...eventTypes]} />
              </label>
              <label>
                <span className="text-xs text-muted-foreground">{t('maps.person')}</span>
                <Select ariaLabel={t('maps.person')} value={subjectId} onChange={setSubjectId} options={[{ value: '', label: t('maps.everyone') }, ...subjects]} />
              </label>
            </FiltersMenu>
          </>
        )}
        <MissingCoordinatesChip coverage={coverage} />
      </PageHeader>
      <div className="relative flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <MapView
            bounds={bounds}
            markers={markers}
            showMarkers={showPins}
            connections={connections}
            connectionOptions={{ pattern: options.connectionPattern, width: options.connectionWidth, animate: options.animateConnections }}
            tileNames={options.tileNames}
            mapType={options.mapType}
            displayCurrentLocation={options.displayCurrentLocation}
            heatmap={heatmapOptions(options, !source.aggregate && (source.mode === 'heat' || usesHeatMap(options)))}
            emptyMessage={loading || coverageExplainsEmpty ? '' : t(events.length === 0 ? 'maps.noEvents' : source.aggregate ? 'maps.noStatistic' : 'maps.noMatch')}
          >
            {legend()}
          </MapView>
          <MissingCoordinatesEmptyState coverage={coverage} visible={nothingPlotted} />
        </div>
        {sidePanel()}
      </div>
    </div>
  );
}

function EventPanel({ event, valueText, onClose }) {
  const { t } = useTranslation();
  const link = buttonClasses({ className: 'max-md:h-11' });
  const place = <Link to={`/places?placeId=${encodeURIComponent(event.placeId)}`} className={link}>{t('maps.openPlace')}</Link>;
  if (event.recordType === 'PlaceAggregate') {
    return (
      <SidePanel title={<BdiText>{event.placeName}</BdiText>} label={event.placeName} onClose={onClose}>
        <p className="text-2xl font-semibold">{valueText(event.value, event.unit)}</p>
        <p className="mb-4 text-xs text-muted-foreground">{t('statisticMaps.averageSamples', { count: event.sampleCount })}</p>
        {place}
      </SidePanel>
    );
  }
  const type = eventTypeLabel(event.conclusionType);
  const rows = [
    [t('maps.date'), formatEventDate(event.date) || t('maps.undated')],
    [t('maps.place'), event.placeName],
    [t('maps.description'), event.description],
  ].filter(([, value]) => value);
  return (
    <SidePanel
      label={type}
      onClose={onClose}
      title={(
        <>
          {type}
          {event.subjectName ? <span className="block text-sm font-normal text-muted-foreground"><BdiText>{event.subjectName}</BdiText></span> : null}
        </>
      )}
    >
      <dl className="flex flex-col gap-2.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="break-words"><BdiText>{value}</BdiText></dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link to={`/events?eventId=${encodeURIComponent(event.recordName)}`} className={link}>{t('maps.openEvent')}</Link>
        {place}
        {event.recordType === 'PersonEvent' && event.personId ? <Link to={`/person/${encodeURIComponent(event.personId)}`} className={link}>{t('maps.openPerson')}</Link> : null}
        <Link to={`/media?targetId=${encodeURIComponent(event.recordName)}&targetType=${event.recordType}&mode=gallery`} className={link}>{t('maps.media')}</Link>
      </div>
    </SidePanel>
  );
}
