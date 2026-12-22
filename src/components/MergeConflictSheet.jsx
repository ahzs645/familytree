import React, { useEffect, useMemo, useState } from 'react';
import { CONFLICT_RESOLUTION } from '../lib/mergeImport.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { formatDateTime, formatInteger } from '../lib/i18n.js';
import { fieldName, fieldValueText, isInternalField, recordTitle, recordTypeName } from '../lib/recordText.js';
import { readRef } from '../lib/schema.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { Button } from './ui/Button.jsx';
import { Select } from './ui/Select.jsx';
import { Sheet } from './ui/Sheet.jsx';

const { KEEP_EXISTING, USE_INCOMING, RENAME_INCOMING } = CONFLICT_RESOLUTION;
const RESOLUTIONS = [
  [KEEP_EXISTING, 'merge.resolution.keepCurrent'],
  [USE_INCOMING, 'merge.resolution.useIncoming'],
  [RENAME_INCOMING, 'merge.resolution.keepBoth'],
];

/**
 * MergeConflictSheet — shown before a merge is applied when both copies have
 * the same record with different details. Each record lists its differences
 * and which copy to keep.
 *
 * Every row starts on "Keep current", which is the data-safe default but also
 * the one that throws away everything the other copy changed. That is stated
 * outright while it is still true of every row — merging back a tree a
 * relative reviewed is the common case, and silently dropping their work is
 * the worst outcome this sheet can produce.
 *
 * Props:
 *   plan: result of `planMerge(json)`  — { conflicts, newRecords, assetCollisions }
 *   onApply(resolutions):              — called with { recordName: CONFLICT_RESOLUTION }
 *   onCancel():
 */
export function MergeConflictSheet({ plan, onApply, onCancel, sourceLabel = '' }) {
  const { t, localization } = useTranslation();
  const [resolutions, setResolutions] = useState(() => seedDefaults(plan));
  const records = usePlanRecords(plan);
  const conflicts = plan?.conflicts || [];
  const newCount = plan?.newRecords?.length || 0;
  const deletions = plan?.deletions || [];
  const collisions = plan?.assetCollisions || [];
  const num = (value) => formatInteger(value, localization);

  const setOne = (key, value) => setResolutions((prev) => ({ ...prev, [key]: value }));
  // Deletions have their own controls — a bulk conflict choice must not
  // silently re-answer them.
  const setAll = (value) => setResolutions((prev) => ({
    ...prev,
    ...Object.fromEntries(conflicts.map((entry) => [entry.recordName, value])),
    ...Object.fromEntries(collisions.map((id) => [`asset:${id}`, value])),
  }));
  const setAllDeletions = (value) => setResolutions((prev) => ({
    ...prev,
    ...Object.fromEntries(deletions.map((deletion) => [`delete:${deletion.recordName}`, value])),
  }));

  const counts = useMemo(() => {
    const out = { existing: 0, incoming: 0, rename: 0, deleted: 0 };
    for (const [key, value] of Object.entries(resolutions)) {
      if (key.startsWith('delete:')) out.deleted += value === USE_INCOMING ? 1 : 0;
      else if (out[value] !== undefined) out[value] += 1;
    }
    return out;
  }, [resolutions]);

  const everythingKeepsCurrent = conflicts.length > 0 && counts.incoming === 0 && counts.rename === 0;
  const options = RESOLUTIONS.map(([value, key]) => ({ value, label: t(key) }));
  const title = t('merge.title');
  const nameOf = (recordName, recordType, fallback = '') => (
    recordTitle(records.get(recordName), { people: records, t })
    || (fallback === recordName ? '' : fallback)
    || recordTypeName(t, recordType)
  );

  return (
    <Sheet
      ariaLabel={title}
      align="center"
      maxWidth="max-w-3xl"
      scroll="body"
      maxHeight="max-h-[90vh]"
      bodyClassName="px-4 pb-4 space-y-5"
      title={title}
      subtitle={[
        t('merge.subtitle', { count: conflicts.length, formatted: num(conflicts.length) }),
        newCount ? t('merge.newRecords', { count: newCount, formatted: num(newCount) }) : '',
        deletions.length ? t('merge.deletionsFound', { count: deletions.length, formatted: num(deletions.length) }) : '',
      ].filter(Boolean).join(' ')}
      footerClassName="flex flex-wrap items-center justify-end gap-2"
      footer={(
        <>
          <p className="min-w-0 flex-1 basis-60 text-xs text-muted-foreground">
            {t('merge.footerCounts', { existing: num(counts.existing), incoming: num(counts.incoming), rename: num(counts.rename) })}
            {deletions.length ? ` · ${t('merge.footerDeletions', { count: num(counts.deleted) })}` : ''}
          </p>
          <Button size="md" onClick={onCancel}>{t('common.cancel')}</Button>
          <Button variant="primary" size="md" onClick={() => onApply(resolutions)}>{t('merge.apply')}</Button>
        </>
      )}
    >
      {conflicts.length ? (
        <div className="space-y-2">
          {everythingKeepsCurrent ? (
            <p className="rounded-md bg-warning/10 px-3 py-2 text-sm text-warning-text">
              {t('merge.defaultWarning', { count: num(conflicts.length) })}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button size="md" onClick={() => setAll(KEEP_EXISTING)}>{t('merge.bulkKeepCurrent')}</Button>
            <Button size="md" onClick={() => setAll(USE_INCOMING)}>{t('merge.bulkUseIncoming')}</Button>
            <Button size="md" onClick={() => setAll(RENAME_INCOMING)}>{t('merge.bulkKeepBoth')}</Button>
          </div>
        </div>
      ) : null}

      {deletions.length ? (
        <section>
          <h3 className="text-sm font-semibold">{t('merge.deletionsHeading', { count: num(deletions.length) })}</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{t('merge.deletionsHint')}</p>
          <div className="my-2 flex flex-wrap gap-2">
            <Button size="md" onClick={() => setAllDeletions(USE_INCOMING)}>{t('merge.deleteAll')}</Button>
            <Button size="md" onClick={() => setAllDeletions(KEEP_EXISTING)}>{t('merge.keepAll')}</Button>
          </div>
          {deletions.map((deletion) => (
            <label key={deletion.recordName} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={resolutions[`delete:${deletion.recordName}`] === USE_INCOMING}
                onChange={(e) => setOne(`delete:${deletion.recordName}`, e.target.checked ? USE_INCOMING : KEEP_EXISTING)}
                className="h-[18px] w-[18px] shrink-0"
              />
              <span className="min-w-0">
                <span className="block truncate"><bdi>{nameOf(deletion.recordName, deletion.recordType, deletion.label)}</bdi></span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[
                    recordTypeName(t, deletion.recordType),
                    deletion.deletedBy || sourceLabel ? t('merge.deletedBy', { author: deletion.deletedBy || sourceLabel }) : '',
                  ].filter(Boolean).join(' · ')}
                </span>
              </span>
            </label>
          ))}
        </section>
      ) : null}

      {conflicts.map((entry) => {
        const name = nameOf(entry.recordName, entry.recordType);
        const shown = entry.fields.filter((field) => !isInternalField(field.name));
        return (
          <section key={entry.recordName} className="border-t border-border pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-48">
                <h3 className="truncate text-sm font-semibold"><bdi>{name}</bdi></h3>
                <p className="truncate text-xs text-muted-foreground">
                  {[recordTypeName(t, entry.recordType), editedByLabel(t, entry.editedBy || sourceLabel, entry.editedAt, localization)]
                    .filter(Boolean).join(' · ')}
                </p>
              </div>
              <Select
                value={resolutions[entry.recordName] || KEEP_EXISTING}
                onChange={(value) => setOne(entry.recordName, value)}
                ariaLabel={t('merge.resolutionFor', { record: name })}
                options={options}
                className="w-full wide:w-56"
              />
            </div>
            {shown.length ? (
              <dl className="mt-2 space-y-2 text-sm">
                {shown.map((field) => (
                  <div key={field.name} className="wide:grid wide:grid-cols-[9rem_1fr] wide:gap-3">
                    <dt className="text-muted-foreground">{fieldName(t, field.name)}</dt>
                    <dd className="grid grid-cols-2 gap-3">
                      <Value
                        label={t('merge.current')}
                        text={fieldValueText(t, field.name, field.existing, records)}
                        chosen={resolutions[entry.recordName] !== USE_INCOMING}
                      />
                      <Value
                        label={t('merge.incoming')}
                        text={fieldValueText(t, field.name, field.incoming, records)}
                        chosen={resolutions[entry.recordName] !== KEEP_EXISTING}
                      />
                    </dd>
                  </div>
                ))}
              </dl>
            ) : <p className="mt-2 text-sm text-muted-foreground">{t('merge.onlyInternal')}</p>}
          </section>
        );
      })}

      {collisions.length ? (
        <section className="border-t border-border pt-4">
          <h3 className="text-sm font-semibold">{t('merge.assetCollisions', { count: num(collisions.length) })}</h3>
          {collisions.map((assetId) => (
            <div key={assetId} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="min-w-0 flex-1 basis-48 truncate"><bdi>{assetId}</bdi></span>
              <Select
                value={resolutions[`asset:${assetId}`] || KEEP_EXISTING}
                onChange={(value) => setOne(`asset:${assetId}`, value)}
                ariaLabel={t('merge.resolutionFor', { record: assetId })}
                options={options}
                className="w-full wide:w-56"
              />
            </div>
          ))}
        </section>
      ) : null}
    </Sheet>
  );
}

function Value({ label, text, chosen }) {
  return (
    <div className="min-w-0">
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className={`block break-words ${chosen ? 'font-medium' : 'text-muted-foreground'}`}>
        {text ? <bdi>{text}</bdi> : '–'}
      </span>
    </div>
  );
}

/** The records a plan talks about, and the ones their fields point at, so both can be named. */
function usePlanRecords(plan) {
  const [records, setRecords] = useState(() => new Map());
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const db = getAppDataClient().records;
      const wanted = new Set();
      for (const entry of [...(plan?.conflicts || []), ...(plan?.deletions || [])]) {
        wanted.add(entry.recordName);
        for (const field of entry.fields || []) {
          for (const value of [field.existing, field.incoming]) {
            if (typeof value === 'string' && value.includes('---')) wanted.add(readRef(value));
          }
        }
      }
      const found = await db.getMany([...wanted]);
      const partners = found.filter((record) => record.recordType === 'Family')
        .flatMap((family) => [readRef(family.fields?.man), readRef(family.fields?.woman)])
        .filter((id) => id && !wanted.has(id));
      const more = partners.length ? await db.getMany(partners) : [];
      const map = new Map([...(plan?.newRecords || []), ...found, ...more].map((record) => [record.recordName, record]));
      if (!cancelled) setRecords(map);
    })();
    return () => { cancelled = true; };
  }, [plan]);
  return records;
}

/** "Changed by Ada · 30 Jul 2026", with whichever half we actually have. */
function editedByLabel(t, author, timestamp, localization) {
  const date = timestamp ? formatDateTime(timestamp, localization, { dateStyle: 'medium' }) : '';
  if (author && date) return t('merge.editedByOn', { author, date });
  if (author) return t('merge.editedBy', { author });
  return date ? t('merge.editedOn', { date }) : '';
}

function seedDefaults(plan) {
  const out = {};
  for (const entry of plan?.conflicts || []) out[entry.recordName] = KEEP_EXISTING;
  for (const assetId of plan?.assetCollisions || []) out[`asset:${assetId}`] = KEEP_EXISTING;
  for (const deletion of plan?.deletions || []) out[`delete:${deletion.recordName}`] = KEEP_EXISTING;
  return out;
}

export default MergeConflictSheet;
