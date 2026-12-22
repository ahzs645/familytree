import React, { useEffect, useRef, useState } from 'react';
import { File, FileText, Film, Image, Link2, Music } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { mediaTitle, loadAssetsForMedia } from '../../lib/mediaManagement.js';
import { mediaAssetSrc } from '../../lib/mediaPresentation.js';
import { cn } from '../../lib/utils.js';

const ICONS = { MediaPicture: Image, MediaPDF: FileText, MediaURL: Link2, MediaAudio: Music, MediaVideo: Film };

/**
 * Whether the record's file came with the tree. Everything that stores a file
 * writes `assetIds` on the record, so this needs no lookup.
 */
export function hasStoredFile(record) {
  if (record.recordType === 'MediaURL') return Boolean(record.fields?.url?.value);
  return (record.fields?.assetIds?.value || []).length > 0;
}

/** The picture itself, read from storage only once the tile is in view. */
function useThumbnail(record, ref) {
  const wanted = record.recordType === 'MediaPicture' && hasStoredFile(record);
  const [src, setSrc] = useState(null);
  useEffect(() => {
    setSrc(null);
    if (!wanted || !ref.current) return undefined;
    let cancelled = false;
    const load = async () => {
      const assets = await loadAssetsForMedia([record]).catch(() => ({}));
      if (!cancelled) setSrc(mediaAssetSrc(assets[record.recordName]?.[0]));
    };
    if (typeof IntersectionObserver === 'undefined') {
      load();
      return () => { cancelled = true; };
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      load();
    }, { rootMargin: '300px' });
    observer.observe(ref.current);
    return () => { cancelled = true; observer.disconnect(); };
  }, [record, ref, wanted]);
  return src;
}

/**
 * One tile of the media grid. The whole tile opens the record, or marks it
 * while selecting; the tick box sits over its corner, not inside the button.
 */
export function MediaTile({ record, details = [], active, selected, showCheck, selecting, onOpen, onToggle }) {
  const { t } = useTranslation();
  const ref = useRef(null);
  const src = useThumbnail(record, ref);
  const title = mediaTitle(record);
  const Icon = ICONS[record.recordType] || File;
  const lines = hasStoredFile(record) ? details : [...details, t('mediaManager.noStoredFile')];
  return (
    <li ref={ref} className="group relative min-w-0 [contain-intrinsic-size:auto_12rem] [content-visibility:auto]">
      <button
        type="button"
        onClick={(event) => (selecting ? onToggle({ range: event.shiftKey }) : onOpen())}
        aria-current={active && !selecting ? 'true' : undefined}
        aria-pressed={selecting ? selected : undefined}
        className={cn(
          'flex h-full w-full flex-col rounded-xl p-2 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
          active || selected ? 'bg-selected' : 'bg-card hover:bg-accent',
        )}
      >
        <span className="grid aspect-[4/3] w-full place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
          {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <Icon size={28} strokeWidth={1.5} aria-hidden="true" />}
        </span>
        <span className="mt-2 block w-full truncate px-0.5 text-sm font-medium" title={title}><bdi>{title}</bdi></span>
        {lines.map((line, index) => (
          <span key={index} className="block w-full truncate px-0.5 text-xs text-muted-foreground"><bdi>{line}</bdi></span>
        ))}
      </button>
      {onToggle ? (
        <label
          className={cn(
            'absolute end-3 top-3 grid h-8 w-8 cursor-pointer place-items-center rounded-md bg-card/90 max-md:h-11 max-md:w-11',
            !showCheck && 'opacity-0 focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:hidden',
          )}
        >
          <input
            type="checkbox"
            checked={selected}
            onChange={(event) => onToggle({ range: event.nativeEvent?.shiftKey })}
            aria-label={t('mediaManager.selectItem', { name: title })}
          />
        </label>
      ) : null}
    </li>
  );
}
