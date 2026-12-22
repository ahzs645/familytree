/**
 * Batch place lookup with explicit review for every selected place. Candidates
 * use the same detailed chooser as single-place lookup; no first-result write
 * happens without the user seeing the feature type, hierarchy, and map.
 *
 * What this actually does, and what the UI therefore has to admit:
 *
 *   * It calls a remote service. `lookupPlaceCandidates` searches installed
 *     geographic packages first and falls back to OpenStreetMap's Nominatim,
 *     so with no packages installed this is entirely network work — and it
 *     fails in exactly the condition that makes the basemap fail. A network
 *     failure stops the run and says so once, instead of marching through the
 *     rest of the list turning every row red.
 *   * It is rate limited. Nominatim's usage policy is one request a second for
 *     an application like this one; the run paces itself accordingly and says
 *     what it is waiting for. The map preferences' `batchLimit` (default 10,
 *     max 50) is what the initial selection is capped at.
 *   * It guesses, and a wrong guess writes a wrong coordinate onto a real
 *     record. Hence the per-row review sheet: nothing is written until a
 *     candidate is chosen.
 *   * It can take minutes, so it reports progress and can be stopped. Stopping
 *     leaves the places it has not reached untouched and still selected, so
 *     "Review" picks up where it left off.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { compareStrings, formatInteger } from '../lib/i18n.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { saveWithChangeLog } from '../lib/changeLog.js';
import { createWithChangeLog } from '../lib/recordWrite.js';
import { refValue } from '../lib/recordRef.js';
import {
  applyPlaceLookupCandidate,
  buildCoordinateRecord,
  getMapPreferences,
  isGeocoderRateLimit,
  lookupPlaceCandidates,
} from '../lib/placeGeocoding.js';
import { computePlaceCoordinateCoverage, lookupProviderLabel } from '../lib/placeCoordinateCoverage.js';
import { PlaceLookupCandidateSheet } from './PlaceLookupCandidateSheet.jsx';
import { Button, buttonClasses } from './ui/Button.jsx';
import { Sheet } from './ui/Sheet.jsx';

const STATUS = {
  PENDING: 'pending',
  WAITING: 'waiting',
  RUNNING: 'running',
  MATCHED: 'matched',
  NO_MATCH: 'no-match',
  SKIPPED: 'skipped',
  ERROR: 'error',
};

// Nominatim's usage policy for an app like this one is at most one request per
// second from a single source. 1100ms leaves room for clock skew rather than
// sitting exactly on the limit.
export const LOOKUP_INTERVAL_MS = 1100;

/**
 * A failed `fetch` — offline, blocked CDN, DNS — rejects with a TypeError and
 * no status code. An HTTP error from a service that did answer is a different
 * thing: that place may simply be unmappable, and the run should carry on.
 */
export function isNetworkFailure(error) {
  if (!error) return false;
  if (error.name === 'TypeError') return true;
  return /failed to fetch|networkerror|load failed|network request failed|err_internet_disconnected/i
    .test(String(error.message || ''));
}

/** Cancellable pause. Polls so "Stop" does not have to wait out the interval. */
function pause(ms, cancelRef) {
  if (!(ms > 0)) return Promise.resolve();
  return new Promise((resolve) => {
    const deadline = Date.now() + ms;
    const tick = () => {
      if (cancelRef.current || Date.now() >= deadline) resolve();
      else setTimeout(tick, Math.min(100, ms));
    };
    setTimeout(tick, Math.min(100, ms));
  });
}

export function BatchPlaceLookupSheet({ onClose, onDone, lookupIntervalMs = LOOKUP_INTERVAL_MS }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const reviewResolverRef = useRef(null);
  const cancelRef = useRef(false);
  const [rows, setRows] = useState(null);
  const [applied, setApplied] = useState([]);
  const [unnamed, setUnnamed] = useState(0);
  const [selected, setSelected] = useState({});
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [review, setReview] = useState(null);
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);

  useEffect(() => {
    previousFocusRef.current = document.activeElement;
    dialogRef.current?.querySelector('button, input')?.focus();
    const onKeyDown = (event) => {
      if (event.key !== 'Escape' || review) return;
      event.preventDefault();
      // Escape during a run means "stop", not "abandon a run still writing
      // records in the background".
      if (running) cancelRef.current = true;
      else onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [onClose, review, running]);

  useEffect(() => {
    const update = () => setOffline(typeof navigator !== 'undefined' && navigator.onLine === false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  // A review changes `review` and therefore restarts the keyboard/focus effect
  // above. Only settle an outstanding review when the whole batch sheet is
  // actually removed; otherwise opening the chooser immediately skips it.
  useEffect(() => () => {
    cancelRef.current = true;
    const resolve = reviewResolverRef.current;
    reviewResolverRef.current = null;
    resolve?.(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const client = getAppDataClient();
        const [{ records: places }, { records: coords }, prefs] = await Promise.all([
          client.records.query('Place', { limit: 100000 }),
          client.records.query('Coordinate', { limit: 100000 }),
          getMapPreferences().catch(() => ({ batchLimit: 10 })),
        ]);
        const coverage = computePlaceCoordinateCoverage(places, coords);
        const missing = coverage.missingPlaces
          .filter((place) => place.label)
          .map((place) => ({ recordName: place.recordName, label: place.label, status: STATUS.PENDING, message: '' }));
        missing.sort((a, b) => compareStrings(a.label, b.label));
        if (cancelled) return;
        setRows(missing);
        setUnnamed(coverage.missing - coverage.lookupable);
        // Pre-select only as far as the configured batch limit: a first click
        // on "Review" should not silently commit the user to 400 lookups.
        const limit = Math.max(1, Number(prefs?.batchLimit) || 10);
        setSelected(Object.fromEntries(missing.slice(0, limit).map((row) => [row.recordName, true])));
      } catch {
        if (!cancelled) setError(t('placeLookup.batch.loadFailed'));
      }
    })();
    return () => { cancelled = true; };
  }, [t]);

  const toggleAll = (value) => {
    if (!rows) return;
    setSelected(Object.fromEntries(rows.map((row) => [row.recordName, value])));
  };

  const summary = useMemo(() => {
    const result = { total: rows?.length || 0, selected: 0, matched: 0, noMatch: 0, skipped: 0, errors: 0 };
    for (const row of rows || []) {
      if (selected[row.recordName]) result.selected += 1;
      if (row.status === STATUS.MATCHED) result.matched += 1;
      if (row.status === STATUS.NO_MATCH) result.noMatch += 1;
      if (row.status === STATUS.SKIPPED) result.skipped += 1;
      if (row.status === STATUS.ERROR) result.errors += 1;
    }
    return result;
  }, [rows, selected]);

  const requestReview = (row, candidates) => new Promise((resolve) => {
    reviewResolverRef.current = resolve;
    setReview({ row, candidates });
  });

  const finishReview = (choice) => {
    const resolve = reviewResolverRef.current;
    reviewResolverRef.current = null;
    setReview(null);
    resolve?.(choice);
  };

  // Stop now. Any review sheet waiting for an answer is settled as "skip" so the
  // loop is not left parked on a promise nobody will resolve.
  const requestCancel = () => {
    cancelRef.current = true;
    if (reviewResolverRef.current) finishReview(null);
  };

  const run = async () => {
    if (!rows) return;
    const queue = rows.filter((row) => selected[row.recordName] && row.status !== STATUS.MATCHED);
    if (queue.length === 0) return;
    cancelRef.current = false;
    setError('');
    setNotice('');
    setRunning(true);
    setProgress({ done: 0, total: queue.length });

    const client = getAppDataClient();
    let done = 0;
    let lastLookupAt = 0;
    let stoppedEarly = false;

    const advance = () => {
      done += 1;
      setProgress({ done, total: queue.length });
    };

    for (const row of queue) {
      if (cancelRef.current) { stoppedEarly = true; break; }

      const wait = lastLookupAt ? lookupIntervalMs - (Date.now() - lastLookupAt) : 0;
      if (wait > 0) {
        setRows((current) => updateRow(current, row.recordName, {
          status: STATUS.WAITING,
          message: t('placeLookup.batch.paced'),
        }));
        await pause(wait, cancelRef);
        if (cancelRef.current) { stoppedEarly = true; break; }
      }

      setRows((current) => updateRow(current, row.recordName, { status: STATUS.RUNNING, message: t('placeLookup.batch.lookingUp') }));
      lastLookupAt = Date.now();

      let candidates;
      try {
        candidates = await lookupPlaceCandidates(row.label, { limit: 8 });
      } catch (lookupError) {
        // Two failures mean "stop", not "this one place failed": the service is
        // unreachable, or it has told us to back off. Continuing through the
        // rest of the list turns a temporary throttle into a lasting block and
        // paints every remaining row red for no reason.
        const unreachable = isNetworkFailure(lookupError);
        if (unreachable || isGeocoderRateLimit(lookupError)) {
          // Put the row back the way it was so a retry is a single click.
          setRows((current) => updateRow(current, row.recordName, { status: STATUS.PENDING, message: '' }));
          setError(unreachable
            ? t('placeLookup.batch.unreachable')
            : t('placeLookup.batch.rateLimited'));
          stoppedEarly = true;
          break;
        }
        setRows((current) => updateRow(current, row.recordName, { status: STATUS.ERROR, message: t('placeLookup.batch.lookupFailed') }));
        advance();
        continue;
      }

      if (cancelRef.current) { stoppedEarly = true; break; }

      if (!candidates.length) {
        setRows((current) => updateRow(current, row.recordName, { status: STATUS.NO_MATCH, message: t('placeLookup.batch.noMatch') }));
        advance();
        continue;
      }

      const choice = await requestReview(row, candidates);
      if (cancelRef.current) { stoppedEarly = true; break; }
      if (!choice) {
        setRows((current) => updateRow(current, row.recordName, { status: STATUS.SKIPPED, message: t('placeLookup.batch.skipped') }));
        advance();
        continue;
      }

      try {
        const place = await client.records.get(row.recordName);
        if (!place) {
          setRows((current) => updateRow(current, row.recordName, { status: STATUS.ERROR, message: t('placeLookup.batch.recordMissing') }));
          advance();
          continue;
        }
        const coordinate = buildCoordinateRecord(place.recordName, choice.candidate);
        await createWithChangeLog(coordinate);
        const namedPlace = applyPlaceLookupCandidate(place, choice.candidate, choice.chosenName);
        await saveWithChangeLog({
          ...namedPlace,
          fields: {
            ...namedPlace.fields,
            coordinate: { value: refValue(coordinate.recordName, 'Coordinate'), type: 'REFERENCE' },
          },
        });
        const coordinates = `${choice.candidate.latitude.toFixed(4)}, ${choice.candidate.longitude.toFixed(4)}`;
        const name = choice.chosenName || choice.candidate.name;
        setRows((current) => updateRow(current, row.recordName, {
          status: STATUS.MATCHED,
          message: t('placeLookup.batch.matchedMessage', { coordinates, name }),
        }));
        // The audit trail for the run: what the place was called, what was
        // matched to it, and which service produced the guess.
        setApplied((current) => [...current, {
          recordName: row.recordName,
          label: row.label,
          name,
          coordinates,
          provider: lookupProviderLabel(choice.candidate.provider),
        }]);
      } catch {
        setRows((current) => updateRow(current, row.recordName, { status: STATUS.ERROR, message: t('placeLookup.batch.lookupFailed') }));
      }
      advance();
    }

    if (stoppedEarly && cancelRef.current) {
      setNotice(t('placeLookup.batch.stopped', { count: done }));
    }
    cancelRef.current = false;
    setRunning(false);
    setProgress(null);
    onDone?.();
  };

  const runLabel = running
    ? t('placeLookup.batch.running')
    : summary.matched + summary.skipped + summary.noMatch + summary.errors > 0
      ? t('placeLookup.batch.resume', { count: summary.selected, })
      : t('placeLookup.batch.run', { count: summary.selected });

  return (
    <>
      <Sheet
        dialogRef={dialogRef}
        ariaLabel={t('placeLookup.batch.ariaLabel')}
        offset="pt-[6vh]"
        maxWidth="max-w-3xl"
        scroll="card"
        maxHeight="max-h-[85vh]"
        bodyClassName="p-4"
        title={t('placeLookup.batch.title')}
        subtitle={t('placeLookup.batch.subtitle')}
        headerExtra={rows && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">{t('placeLookup.batch.summary', { total: formatInteger(summary.total), selected: formatInteger(summary.selected) })}</span>
            {summary.matched > 0 && <span className="text-success-text">{t('placeLookup.batch.matchedCount', { count: formatInteger(summary.matched) })}</span>}
            {summary.noMatch > 0 && <span className="text-muted-foreground">{t('placeLookup.batch.noMatchCount', { count: formatInteger(summary.noMatch) })}</span>}
            {summary.skipped > 0 && <span className="text-muted-foreground">{t('placeLookup.batch.skippedCount', { count: formatInteger(summary.skipped) })}</span>}
            {summary.errors > 0 && <span className="text-destructive-text">{t('placeLookup.batch.errorCount', { count: formatInteger(summary.errors) })}</span>}
            <div className="ms-auto flex gap-1">
              <Button variant="ghost" onClick={() => toggleAll(true)} disabled={running}>{t('lists.selectAll')}</Button>
              <Button variant="ghost" onClick={() => toggleAll(false)} disabled={running}>{t('lists.selectNone')}</Button>
            </div>
          </div>
        )}
        footerClassName="flex flex-wrap items-center gap-2"
        footer={(
          <>
            <Button size="md" onClick={onClose} disabled={running}>{t('common.close')}</Button>
            {running && (
              <Button size="md" onClick={requestCancel}>
                {t('placeLookup.batch.stop')}
              </Button>
            )}
            <Button variant="primary" size="md" onClick={run} disabled={running || !rows || summary.selected === 0} className="ms-auto">
              {runLabel}
            </Button>
          </>
        )}
      >
        {error && <div className="mb-3 text-sm text-destructive-text" role="alert">{error}</div>}
        {notice && <div className="mb-3 text-sm text-muted-foreground" role="status">{notice}</div>}

        {/* A geocoder guesses, so a run has to leave a trail: what each place
            was called, what it was matched to, which service said so — and a
            way to go and look at the new points. */}
        {applied.length > 0 && (
          <section className="mb-4 rounded-lg bg-secondary p-3">
            <h3 className="text-sm font-medium">
              {t('placeLookup.batch.appliedTitle', {
                count: applied.length,
                })}
            </h3>
            <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
              {applied.map((item) => (
                <li key={item.recordName} dir="auto">
                  {t('placeLookup.batch.appliedRow', {
                    label: item.label,
                    name: item.name,
                    coordinates: item.coordinates,
                    provider: item.provider,
                    })}
                </li>
              ))}
            </ul>
            {!running && (
              <Link
                to="/map?source=lookup"
                onClick={onClose}
                className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'mt-2 bg-card' })}
              >
                {t('placeLookup.batch.showOnMap')}
              </Link>
            )}
          </section>
        )}

        {rows && rows.length > 0 && (
          <p className="mb-3 text-xs text-muted-foreground">
            {t('placeLookup.batch.remoteNote')}
          </p>
        )}
        {offline && rows && rows.length > 0 && (
          <p className="mb-3 text-xs text-muted-foreground" role="status">
            {t('placeLookup.batch.offlineHint')}
          </p>
        )}
        {unnamed > 0 && (
          <p className="mb-3 text-xs text-muted-foreground">
            {t('placeLookup.batch.unnamed', {
              count: unnamed,
              })}
          </p>
        )}
        {progress && (
          <div className="mb-3">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span role="status" aria-live="polite">
                {t('placeLookup.batch.progress', {
                  done: formatInteger(progress.done),
                  total: formatInteger(progress.total),
                  })}
              </span>
            </div>
            <div
              className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-secondary"
              role="progressbar"
              aria-valuenow={progress.done}
              aria-valuemin={0}
              aria-valuemax={progress.total}
            >
              <div className="h-full bg-primary transition-[width]" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
            </div>
          </div>
        )}

        {!rows ? (
          <div className="text-sm text-muted-foreground">{t('placeLookup.batch.loading')}</div>
        ) : rows.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            {unnamed > 0
              ? t('placeLookup.batch.noneNamed')
              : t('placeLookup.batch.complete')}
          </div>
        ) : (
          <ul>
            {rows.map((row) => (
              <li key={row.recordName} className="flex min-h-11 items-center gap-3 py-1.5">
                <label className="inline-flex p-1">
                  <span className="sr-only">{t('placeLookup.batch.selectPlace', { name: row.label })}</span>
                  <input
                    type="checkbox"
                    checked={!!selected[row.recordName]}
                    disabled={running || row.status === STATUS.MATCHED}
                    onChange={(event) => setSelected((previous) => ({ ...previous, [row.recordName]: event.target.checked }))}
                  />
                </label>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm"><bdi>{row.label}</bdi></div>
                  {row.message && <div className={`truncate text-xs ${statusTone(row.status)}`}>{row.message}</div>}
                </div>
                <div className={`shrink-0 text-xs ${statusTone(row.status)}`}>{statusLabel(row.status, t)}</div>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
      {review && (
        <PlaceLookupCandidateSheet
          query={review.row.label}
          candidates={review.candidates}
          onApply={finishReview}
          onCancel={() => finishReview(null)}
        />
      )}
    </>
  );
}

function updateRow(list, recordName, patch) {
  return (list || []).map((row) => row.recordName === recordName ? { ...row, ...patch } : row);
}

function statusLabel(status, t) {
  if (status === STATUS.PENDING) return '';
  return t(`placeLookup.batch.status.${status}`);
}

function statusTone(status) {
  if (status === STATUS.MATCHED) return 'text-success-text';
  if (status === STATUS.ERROR) return 'text-destructive-text';
  if (status === STATUS.RUNNING) return 'text-interactive';
  return 'text-muted-foreground';
}

export default BatchPlaceLookupSheet;
