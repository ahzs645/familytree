/** Media one after another, on a timer: all of it, or the ones in `?mediaIds=`. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Images, Maximize, Minimize, Pause, Play } from 'lucide-react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { FiltersMenu } from '../components/lists/FiltersMenu.jsx';
import { FilterField, FilterSelect } from '../components/lists/listFilterFields.jsx';
import { hasStoredFile } from '../components/media/MediaTile.jsx';
import { paneSwitchClass } from '../components/editors/RecordPane.jsx';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Input } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Switch } from '../components/ui/Switch.jsx';
import { getAppPreferences } from '../lib/appPreferences.js';
import { eventTypeLabel } from '../lib/catalogs.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { useRecords } from '../lib/data/useRecords.js';
import { formatInteger, formatList } from '../lib/i18n.js';
import { loadAssetsForMedia, mediaTitle } from '../lib/mediaManagement.js';
import {
  DEFAULT_MEDIA_SLIDESHOW_SETTINGS,
  mediaAssetSrc,
  mediaRecordFallbackSrc,
  mediaTypesForFilter,
  parseMediaSlideshowSearchParams,
} from '../lib/mediaPresentation.js';
import { recordTitle } from '../lib/recordText.js';
import { readRef } from '../lib/schema.js';
import { mediaOfEventType, playOrder } from '../lib/slideshowMedia.js';
import { useIsMobile } from '../lib/useIsMobile.js';
import { cn } from '../lib/utils.js';
import { formatEventDate } from '../utils/formatDate.js';

const KINDS = ['all', 'MediaPicture', 'MediaPDF', 'MediaURL', 'MediaAudio', 'MediaVideo'];
const EVENTS = ['birth', 'marriage', 'death', 'residence'];
const STAGE = { dark: 'bg-black text-white', light: 'bg-white text-black', soft: 'bg-muted text-foreground' };
const PICTURE_ADDRESS = /\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i;
const FIT = { contain: 'max-h-full max-w-full object-contain', cover: 'h-full w-full object-cover', actual: 'max-h-none max-w-none object-none' };

async function queryAll(types) {
  const data = getAppDataClient();
  const results = await Promise.all(types.map((type) => data.records.query(type, { limit: 100000 })));
  return results.flatMap(({ records }) => records);
}

export default function Slideshow() {
  const { t, localization } = useTranslation();
  const isMobile = useIsMobile();
  const [searchParams] = useSearchParams();
  const [settings, setSettings] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [media, setMedia] = useState(null);
  const [relations, setRelations] = useState([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [fullScreen, setFullScreen] = useState(false);
  const stageRef = useRef(null);
  const set = (patch) => setSettings((current) => ({ ...current, ...patch }));

  useEffect(() => {
    let cancelled = false;
    getAppPreferences().then((preferences) => {
      if (cancelled) return;
      const parsed = parseMediaSlideshowSearchParams(searchParams, preferences.media?.slideshow);
      setSelectedIds(parsed.selectedIds);
      setSettings(parsed.settings);
    });
    return () => { cancelled = true; };
  }, [searchParams]);

  const { filter, eventFilter, random, loop, interval } = settings || DEFAULT_MEDIA_SLIDESHOW_SETTINGS;
  const ready = Boolean(settings);
  useEffect(() => {
    if (!ready) return undefined;
    let cancelled = false;
    (async () => {
      const [records, links, events] = await Promise.all([
        selectedIds.length ? getAppDataClient().records.getMany(selectedIds) : queryAll(mediaTypesForFilter(filter)),
        queryAll(['MediaRelation']),
        eventFilter === 'all' ? [] : queryAll(['PersonEvent', 'FamilyEvent']),
      ]);
      if (cancelled) return;
      setRelations(links);
      setMedia(mediaOfEventType(records.filter(Boolean), links, events, eventFilter));
      setIndex(0);
    })();
    return () => { cancelled = true; };
  }, [eventFilter, filter, ready, selectedIds]);

  const order = useMemo(() => playOrder(media?.length || 0, random), [media, random]);
  const current = media?.[order[index]] || null;

  // One file at a time: a tree's worth of pictures does not fit in memory.
  const [file, setFile] = useState({ id: null, src: null });
  useEffect(() => {
    if (!current) return undefined;
    let cancelled = false;
    loadAssetsForMedia([current]).then((assets) => {
      if (!cancelled) setFile({ id: current.recordName, src: mediaAssetSrc(assets[current.recordName]?.[0]) || mediaRecordFallbackSrc(current) });
    });
    return () => { cancelled = true; };
  }, [current]);
  const src = file.id === current?.recordName ? file.src : null;

  const step = useCallback((by) => setIndex((value) => (order.length ? (value + by + order.length) % order.length : 0)), [order.length]);
  const advance = useCallback(() => {
    if (index + 1 < order.length || loop) step(1);
    else setPlaying(false);
  }, [index, loop, order.length, step]);
  // Sound and film say themselves when they are over.
  const timed = !(src && (current?.recordType === 'MediaAudio' || current?.recordType === 'MediaVideo'));
  useEffect(() => {
    if (!playing || !timed || order.length < 2) return undefined;
    const timer = setTimeout(advance, interval * 1000);
    return () => clearTimeout(timer);
  }, [advance, interval, order.length, playing, timed]);

  useEffect(() => {
    const onChange = () => setFullScreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFullScreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else stageRef.current?.requestFullscreen?.().catch(() => {});
  };

  const { records: people } = useRecords('Person');
  const details = useMemo(() => {
    if (!settings?.showMetadata || !current) return [];
    const byId = new Map(people.map((person) => [person.recordName, person]));
    const names = relations
      .filter((relation) => readRef(relation.fields?.media) === current.recordName)
      .map((relation) => byId.get(readRef(relation.fields?.target)))
      .filter(Boolean)
      .map((person) => recordTitle(person, { t }));
    return [formatEventDate(current.fields?.date?.value), formatList(names)].filter(Boolean);
  }, [current, people, relations, settings?.showMetadata, t]);

  if (!settings || !media) return <p className="p-10 text-sm text-muted-foreground">{t('common.loading')}</p>;

  const filterCount = (filter === 'all' || selectedIds.length ? 0 : 1) + (eventFilter === 'all' ? 0 : 1);
  const showEverything = () => set({ filter: 'all', eventFilter: 'all' });
  const settingsMenu = (
    <FiltersMenu label={t('slideshow.settings')} showLabel={!isMobile} activeCount={filterCount} onReset={showEverything}>
      {selectedIds.length ? null : (
        <FilterSelect
          label={t('settingsPage.mapsMedia.show')}
          value={filter}
          onChange={(value) => set({ filter: value })}
          options={KINDS.map((value) => ({ value, label: t(`settingsPage.mapsMedia.kinds.${value}`) }))}
        />
      )}
      <FilterSelect
        label={t('slideshow.eventFilter')}
        value={eventFilter}
        onChange={(value) => set({ eventFilter: value })}
        options={[
          { value: 'all', label: t('slideshow.anyEvent') },
          ...[...new Set([...EVENTS, ...(eventFilter === 'all' ? [] : [eventFilter])])]
            .map((value) => ({ value, label: eventTypeLabel(value[0].toUpperCase() + value.slice(1)) })),
        ]}
      />
      <FilterField label={t('slideshow.secondsEach')}>
        <Input
          type="number"
          min={1}
          max={60}
          value={interval}
          aria-label={t('slideshow.secondsEach')}
          onChange={(event) => set({ interval: Math.min(60, Math.max(1, Number(event.target.value) || 1)) })}
        />
      </FilterField>
      <FilterSelect
        label={t('settingsPage.mapsMedia.fit')}
        value={settings.fit}
        onChange={(fit) => set({ fit })}
        options={Object.keys(FIT).map((value) => ({ value, label: t(`settingsPage.mapsMedia.fits.${value}`) }))}
      />
      <FilterSelect
        label={t('settingsPage.mapsMedia.background')}
        value={settings.background}
        onChange={(background) => set({ background })}
        options={Object.keys(STAGE).map((value) => ({ value, label: t(`settingsPage.mapsMedia.backgrounds.${value}`) }))}
      />
      <div>
        <Switch className={paneSwitchClass} label={t('settingsPage.mapsMedia.captions')} checked={settings.showCaption} onChange={(showCaption) => set({ showCaption })} />
        <Switch className={paneSwitchClass} label={t('settingsPage.mapsMedia.details')} checked={settings.showMetadata} onChange={(showMetadata) => set({ showMetadata })} />
        <Switch className={paneSwitchClass} label={t('settingsPage.mapsMedia.loop')} checked={loop} onChange={(value) => set({ loop: value })} />
        <Switch className={paneSwitchClass} label={t('settingsPage.mapsMedia.shuffle')} checked={random} onChange={(value) => { set({ random: value }); setIndex(0); }} />
      </div>
    </FiltersMenu>
  );

  if (!media.length) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title={t('slideshow.title')} actions={filterCount ? settingsMenu : null} />
        <EmptyState
          icon={Images}
          title={t('slideshow.emptyTitle')}
          description={t(filterCount ? 'slideshow.filteredBody' : 'slideshow.emptyBody')}
          action={filterCount ? { label: t('slideshow.showEverything'), onClick: showEverything } : { label: t('slideshow.openMedia'), to: '/media' }}
        />
      </div>
    );
  }

  const title = mediaTitle(current);
  const iconButton = 'h-10 w-10 fine:h-8 fine:w-8';
  const arrow = 'absolute top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-card/80 text-card-foreground hover:bg-card';
  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('slideshow.title')}
        summary={t('slideshow.position', { current: formatInteger(index + 1, localization), total: formatInteger(media.length, localization) })}
        actions={(
          <>
            {settingsMenu}
            {document.fullscreenEnabled ? (
              <Button size="icon" className={iconButton} onClick={toggleFullScreen} aria-label={t('slideshow.fullScreen')} title={t('slideshow.fullScreen')}>
                <Maximize size={17} aria-hidden="true" />
              </Button>
            ) : null}
            <Button variant="primary" size="md" className="fine:h-8" onClick={() => setPlaying((value) => !value)}>
              {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
              {t(playing ? 'slideshow.pause' : 'slideshow.play')}
            </Button>
          </>
        )}
      />
      <div
        ref={stageRef}
        tabIndex={0}
        role="group"
        aria-label={t('slideshow.title')}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          const forward = localization.direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') step(event.key === forward ? 1 : -1);
          else if (event.key === ' ') setPlaying((value) => !value);
          else return;
          event.preventDefault();
        }}
        className={cn('relative flex min-h-0 flex-1 items-center justify-center overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', settings.fit !== 'cover' && 'p-4 md:p-6', STAGE[settings.background])}
      >
        <Slide key={current.recordName} record={current} src={src} title={title} fit={FIT[settings.fit]} playing={playing} onEnded={advance} />
        {settings.showCaption ? (
          <div className="absolute inset-x-0 bottom-4 mx-auto w-fit max-w-[min(28rem,80%)] rounded-lg bg-card/85 px-4 py-2 text-center text-sm text-card-foreground" aria-live={playing ? 'off' : 'polite'}>
            <div className="line-clamp-2"><bdi>{title}</bdi></div>
            {details.map((line, position) => <div key={position} className="mt-0.5 text-xs text-muted-foreground"><bdi>{line}</bdi></div>)}
          </div>
        ) : null}
        {order.length > 1 ? (
          <>
            <button type="button" onClick={() => step(-1)} aria-label={t('slideshow.previous')} title={t('slideshow.previous')} className={cn(arrow, 'start-3')}>
              <ChevronLeft size={20} aria-hidden="true" className="rtl:rotate-180" />
            </button>
            <button type="button" onClick={() => step(1)} aria-label={t('slideshow.next')} title={t('slideshow.next')} className={cn(arrow, 'end-3')}>
              <ChevronRight size={20} aria-hidden="true" className="rtl:rotate-180" />
            </button>
          </>
        ) : null}
        {fullScreen ? (
          <button type="button" onClick={toggleFullScreen} aria-label={t('slideshow.exitFullScreen')} title={t('slideshow.exitFullScreen')} className={cn(arrow, 'end-3 top-3 translate-y-0')}>
            <Minimize size={18} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Slide({ record, src, title, fit, playing, onEnded }) {
  const { t } = useTranslation();
  if (!src) {
    return (
      <div className="flex flex-col items-center gap-3 px-14 text-center text-sm opacity-80">
        <Images size={40} strokeWidth={1.25} aria-hidden="true" />
        {hasStoredFile(record) ? null : t('mediaManager.previewMissingReadOnly')}
      </div>
    );
  }
  switch (record.recordType) {
    case 'MediaAudio':
      return <audio controls autoPlay={playing} onEnded={onEnded} src={src} aria-label={title} className="mx-12 w-full max-w-2xl" />;
    case 'MediaVideo':
      return <video controls autoPlay={playing} onEnded={onEnded} src={src} aria-label={title} className="max-h-full max-w-full rounded-lg" />;
    case 'MediaPDF':
      return <iframe title={title} src={src} className="h-full w-full max-w-5xl rounded-lg bg-white" />;
    case 'MediaURL':
      if (PICTURE_ADDRESS.test(src)) return <img src={src} alt={title} className={fit} />;
      return <a href={src} target="_blank" rel="noreferrer" dir="ltr" className="break-all px-14 text-center text-lg underline">{src}</a>;
    default:
      return <img src={src} alt={title} className={fit} />;
  }
}
