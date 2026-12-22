/** What the person and family profiles are made of. */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { eventTypeLabel } from '../../lib/catalogs.js';
import { getAppDataClient } from '../../lib/data/AppDataClient.js';
import { graphemes } from '../../lib/i18n.js';
import { mediaAssetSrc, mediaDisplayLabel, mediaRecordFallbackSrc } from '../../lib/mediaPresentation.js';
import { isNoName } from '../../lib/noName.js';
import { cn } from '../../lib/utils.js';
import { Gender, lifeSpanLabel } from '../../models/index.js';
import { formatEventDate } from '../../utils/formatDate.js';
import { LtrText } from '../BdiText.jsx';

const GENDER_TINT = {
  [Gender.Male]: 'bg-male/15 text-male',
  [Gender.Female]: 'bg-female/15 text-female',
};
const genderTint = (gender) => GENDER_TINT[gender] || 'bg-secondary text-muted-foreground';

export function Avatar({ summary, size = 'md' }) {
  const box = size === 'lg' ? 'h-16 w-16 text-2xl' : 'h-9 w-9 text-sm';
  if (summary.thumbnail) return <img src={summary.thumbnail} alt="" className={cn('shrink-0 rounded-full object-cover', box)} />;
  const initial = isNoName(summary.fullName) ? '?' : graphemes(summary.fullName.trim())[0] || '?';
  return (
    <span aria-hidden="true" className={cn('flex shrink-0 items-center justify-center rounded-full font-medium', box, genderTint(summary.gender))}>
      {initial}
    </span>
  );
}

/** `note` says what they are to the subject; without a person, `missing` says why. */
export function PersonLink({ person, note, missing }) {
  const { t } = useTranslation();
  if (!person) return <span className="block px-2 py-1.5 text-sm text-muted-foreground">{missing}</span>;
  const span = lifeSpanLabel(person);
  return (
    <Link to={`/person/${encodeURIComponent(person.recordName)}`} className="flex min-h-11 items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-accent">
      <Avatar summary={person} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">
          <bdi>{person.fullName}</bdi>
        </span>
        {note || span ? (
          <span className="block truncate text-xs text-muted-foreground">
            {span ? <LtrText>{span}</LtrText> : null}{note && span ? ' · ' : ''}{note}
          </span>
        ) : null}
      </span>
    </Link>
  );
}

export function Card({ title, action, children, className }) {
  return (
    <section className={cn('rounded-xl bg-card p-4', className)}>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function RelativeGroup({ title, action, children }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 px-2 pb-1 text-xs">
        <h4 className="font-medium text-muted-foreground">{title}</h4>
        {action}
      </div>
      <div className="grid gap-x-3 @xl:grid-cols-2">{children}</div>
    </div>
  );
}

export function TimelineCard({ timeline, title }) {
  const { t, localization } = useTranslation();
  if (!timeline.length) return null;
  return (
    <Card title={title || t('profile.timeline')}>
      <ol>
        {timeline.map((entry, index) => {
          const body = (
            <>
              <span className="block text-sm font-medium">
                {eventTypeLabel(entry.type, t('glossary.event'))}
                {entry.partner ? <> · <bdi>{entry.partner.fullName}</bdi></> : null}
              </span>
              {entry.date || entry.time ? (
                <span className="block text-sm text-muted-foreground">
                  <bdi>{[formatEventDate(entry.date, localization), entry.time].filter(Boolean).join(' · ')}</bdi>
                </span>
              ) : null}
              {entry.place ? <span className="block text-sm text-muted-foreground"><bdi>{entry.place}</bdi></span> : null}
              {entry.detail ? <span className="mt-0.5 block text-sm"><bdi>{entry.detail}</bdi></span> : null}
            </>
          );
          return (
            <li key={entry.id} className="relative flex gap-3 pb-1 last:pb-0">
              {index < timeline.length - 1 ? <span aria-hidden="true" className="absolute bottom-0 start-[5px] top-5 w-px bg-border" /> : null}
              <span aria-hidden="true" className="mt-[13px] h-[11px] w-[11px] shrink-0 rounded-full border-2 border-interactive bg-card" />
              {entry.kind === 'event' || entry.kind === 'familyEvent' ? (
                <Link to={`/events?eventId=${encodeURIComponent(entry.id)}`} className="min-w-0 flex-1 rounded-lg px-2 py-1.5 hover:bg-accent">{body}</Link>
              ) : <div className="min-w-0 flex-1 px-2 py-1.5">{body}</div>}
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

export function MediaCard({ media, ownerId, ownerType }) {
  const { t } = useTranslation();
  const [images, setImages] = useState([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const assets = getAppDataClient().assets;
      const next = await Promise.all(media.slice(0, 8).map(async (record) => {
        const [asset] = record.recordType === 'MediaPicture' ? await assets.listForRecord(record.recordName) : [];
        return { id: record.recordName, label: mediaDisplayLabel(record), src: mediaAssetSrc(asset) || (record.recordType === 'MediaPicture' ? mediaRecordFallbackSrc(record) : null) };
      }));
      if (!cancelled) setImages(next);
    })();
    return () => { cancelled = true; };
  }, [media]);
  if (!media.length) return null;
  return (
    <Card
      title={t('glossary.media')}
      action={(
        <Link to={`/media?targetId=${encodeURIComponent(ownerId)}&targetType=${ownerType}&mode=gallery`} className="text-sm text-interactive hover:underline">
          {t('profile.allMedia', { count: media.length })}
        </Link>
      )}
    >
      <ul className="grid grid-cols-3 gap-2 @xl:grid-cols-4">
        {images.map((image) => (
          <li key={image.id} className="min-w-0">
            {image.src
              ? <img src={image.src} alt={image.label} className="aspect-square w-full rounded-lg object-cover" />
              : <span className="flex aspect-square items-center justify-center rounded-lg bg-secondary p-2 text-center text-xs"><bdi className="line-clamp-3">{image.label}</bdi></span>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** rows: { id, label, value, to? } */
export function DetailsCard({ rows }) {
  const { t } = useTranslation();
  if (!rows.length) return null;
  return (
    <Card title={t('profile.details')}>
      <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
        {rows.map((row) => (
          <React.Fragment key={row.id}>
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0 break-words">
              {row.to ? <Link to={row.to} className="text-interactive hover:underline"><bdi>{row.value}</bdi></Link> : <bdi>{row.value || '—'}</bdi>}
            </dd>
          </React.Fragment>
        ))}
      </dl>
    </Card>
  );
}

export function NotesCard({ notes }) {
  const { t } = useTranslation();
  if (!notes.length) return null;
  return (
    <Card title={t('editor.person.notes')}>
      <div className="grid gap-3">
        {notes.map((note) => <p key={note.id} dir="auto" className="whitespace-pre-wrap text-sm leading-relaxed">{note.text}</p>)}
      </div>
    </Card>
  );
}

export function SourcesCard({ sources }) {
  const { t } = useTranslation();
  if (!sources.length) return null;
  return (
    <Card title={t('nav.sources')}>
      <ul className="grid gap-1 text-sm">
        {sources.map((source) => (
          <li key={source.id}>
            <Link to={`/sources?sourceId=${encodeURIComponent(source.id)}`} className="text-interactive hover:underline"><bdi>{source.title}</bdi></Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Buttons for the parts this record has nothing in: [section, name] pairs. */
export function AddChips({ items, editPath }) {
  const { t } = useTranslation();
  if (!editPath || !items.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {items.map(([section, name]) => (
        <Link key={section} to={editPath(section)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-secondary px-3 text-sm hover:bg-accent max-md:min-h-11">
          <Plus size={14} aria-hidden="true" />
          {t(`profile.addKind.${name}`)}
        </Link>
      ))}
    </div>
  );
}

/** Small facts about the record itself: { label, icon?, color?, strong? } */
export function Marks({ items }) {
  if (!items.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5 text-xs">
      {items.map(({ icon: Icon, label, color, strong }) => (
        <li key={label} className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1', strong ? 'bg-selected font-medium text-interactive' : 'bg-secondary')}>
          {Icon ? <Icon size={12} aria-hidden="true" /> : null}
          {color ? <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: color }} /> : null}
          <bdi>{label}</bdi>
        </li>
      ))}
    </ul>
  );
}
