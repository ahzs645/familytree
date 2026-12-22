/**
 * Home route — dashboard, branched on whether the current tree has records.
 *
 * Loaded (`hasData`), top to bottom:
 *   - Current tree: name, record counts that open their lists, and the primary
 *     way back in — a "Continue to <view>" button that honours
 *     `prefs.general.startRoute` instead of hard-coding /tree.
 *   - Next anniversaries (max 4)
 *   - Saved trees ("My family trees")
 *   - Data footer: a collapsed import and the demoted "Clear data".
 *
 * First run (no records), top to bottom:
 *   - Hero (title + body)
 *   - Create-a-tree CTA
 *   - Import drop zone + "Load sample"
 *   - Saved trees, when the library has any.
 *
 * That branch is reached only when there is *something* to come back to: with
 * no data, no library and no active-tree pointer the route redirects to
 * /welcome (see below). So "no data" here means an empty current tree beside a
 * non-empty library — or a `?url=` deep link still resolving — and it still
 * needs the hero and the drop zone.
 *
 * Wayfinding lives in the sidebar; this page no longer mirrors it.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { ArrowRight, Ellipsis, Star } from 'lucide-react';
import { AnchoredPopover } from '../components/ui/AnchoredPopover.jsx';
import { Button, buttonClasses } from '../components/ui/Button.jsx';
import { Select } from '../components/ui/Select.jsx';
import { ImportDropZone } from '../components/ImportDropZone.jsx';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useRemoteDataset } from '../components/RemoteDatasetLoader.jsx';
import { loadSampleTree } from '../lib/sampleTree.js';
import { APP_PREFERENCES_EVENT, getAppPreferences } from '../lib/appPreferences.js';
import { functionByRoute } from '../lib/functionCatalog.js';
import {
  ACTIVE_TREE_CHANGED_EVENT,
  deleteTreeSnapshot,
  getActiveTreeId,
  listTreeSnapshots,
  renameTreeSnapshot,
  setTreeSnapshotFavorite,
  setTreeSnapshotLabel,
  switchToTree,
  upsertActiveTreeSnapshot,
} from '../lib/treeLibrary.js';
import { loadAnniversaryRows } from '../lib/listData.js';
import { TreeArtwork, TreeArtworkEditorSheet } from '../components/TreeArtwork.jsx';

const DEFAULT_START_ROUTE = '/tree';

export function Home() {
  const navigate = useNavigate();
  const { t, localization } = useTranslation();
  const { hasData, summary, loading, refresh, clear } = useDatabaseStatus();
  const remoteDataset = useRemoteDataset();
  const modal = useModal();

  const [sortBy, setSortBy] = useState(() => {
    try { return localStorage.getItem('treeLibrary.homeSortBy') || 'favorites'; } catch { return 'favorites'; }
  });
  const [snapshots, setSnapshots] = useState([]);
  const [snapshotsLoaded, setSnapshotsLoaded] = useState(false);
  const [activeTreeId, setActiveTreeIdState] = useState(() => getActiveTreeId());
  const [upcomingAnniversaries, setUpcomingAnniversaries] = useState([]);
  const [busy, setBusy] = useState(false);
  const [artworkSnapshot, setArtworkSnapshot] = useState(null);
  const [startRoute, setStartRoute] = useState(DEFAULT_START_ROUTE);
  const [importOpen, setImportOpen] = useState(false);
  const closeArtwork = useCallback(() => setArtworkSnapshot(null), []);

  const reload = useCallback(async () => {
    setSnapshots(await listTreeSnapshots({ sortBy }));
    setSnapshotsLoaded(true);
  }, [sortBy]);

  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    const onActiveChange = () => setActiveTreeIdState(getActiveTreeId());
    window.addEventListener(ACTIVE_TREE_CHANGED_EVENT, onActiveChange);
    return () => window.removeEventListener(ACTIVE_TREE_CHANGED_EVENT, onActiveChange);
  }, []);
  // The "continue" button sends you to the start view chosen in Settings ›
  // General, so Home agrees with what the preference promises. Re-read on the
  // preferences event: Settings can change it while this page is mounted.
  useEffect(() => {
    let cancelled = false;
    const apply = (prefs) => {
      if (!cancelled) setStartRoute(prefs?.general?.startRoute || DEFAULT_START_ROUTE);
    };
    getAppPreferences().then(apply).catch(() => {});
    const onPreferences = (event) => {
      if (event?.detail) apply(event.detail);
      else getAppPreferences().then(apply).catch(() => {});
    };
    window.addEventListener(APP_PREFERENCES_EVENT, onPreferences);
    return () => {
      cancelled = true;
      window.removeEventListener(APP_PREFERENCES_EVENT, onPreferences);
    };
  }, []);
  // Re-fetch anniversaries when the locale changes — month/day/year strings are
  // formatted at fetch time, so a stale fetch keeps the previous locale's text.
  useEffect(() => {
    if (!hasData) {
      setUpcomingAnniversaries([]);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      const rows = await loadAnniversaryRows();
      if (!cancelled) setUpcomingAnniversaries(nextAnniversaries(rows, 30).slice(0, 4));
    })();
    return () => { cancelled = true; };
  }, [hasData, summary?.total, localization?.locale]);
  useEffect(() => {
    try { localStorage.setItem('treeLibrary.homeSortBy', sortBy); } catch {}
  }, [sortBy]);

  const withBusy = (fn) => async (...args) => {
    setBusy(true);
    try { await fn(...args); } finally { setBusy(false); }
  };

  const onFavorite = withBusy(async (snapshot) => {
    await setTreeSnapshotFavorite(snapshot.id, !snapshot.favorite);
    await reload();
  });

  const onRename = withBusy(async (snapshot) => {
    const name = await modal.prompt(t('home.renamePrompt'), snapshot.name, { title: t('home.renameTitle') });
    if (!name) return;
    await renameTreeSnapshot(snapshot.id, name);
    await reload();
  });

  const onLabel = withBusy(async (snapshot) => {
    const label = await modal.prompt(t('home.labelPrompt'), snapshot.label || '', { title: t('home.labelTitle') });
    if (label === null) return;
    await setTreeSnapshotLabel(snapshot.id, label);
    await reload();
  });

  const onArtwork = withBusy(async (snapshot) => {
    if (snapshot.id === activeTreeId) await upsertActiveTreeSnapshot();
    const refreshed = await listTreeSnapshots({ sortBy });
    setSnapshots(refreshed);
    setArtworkSnapshot(refreshed.find((item) => item.id === snapshot.id) || snapshot);
  });

  const onRestore = withBusy(async (snapshot) => {
    if (snapshot.id === activeTreeId) return;
    if (!(await modal.confirm(t('home.openConfirm', { name: snapshot.name }), { title: t('home.openTitle'), okLabel: t('home.openOk') }))) return;
    await switchToTree(snapshot.id);
    await refresh();
    await reload();
  });

  const onDelete = withBusy(async (snapshot) => {
    const answer = await modal.prompt(t('home.deletePrompt', { name: snapshot.name }), '', { title: t('home.deleteTitle'), okLabel: t('home.deleteOk'), placeholder: snapshot.name });
    if (answer === null) return;
    if (answer.trim() !== snapshot.name.trim()) {
      await modal.alert(t('home.deleteMismatch'));
      return;
    }
    await deleteTreeSnapshot(snapshot.id);
    await reload();
  });

  const onClear = async () => {
    if (await modal.confirm(t('home.clearConfirm'), { title: t('home.clearTitle'), okLabel: t('home.clearOk'), destructive: true })) await clear();
  };

  const onImported = useCallback(async (result) => {
    // Register the import in the tree library so the switcher and the
    // "My family trees" list reflect it (Welcome.jsx does the same).
    try { await upsertActiveTreeSnapshot({ name: result?.treeName }); } catch { /* non-fatal */ }
    navigate('/tree');
  }, [navigate]);

  const localeForFormat = localization?.locale || 'en';

  const activeSnapshot = useMemo(
    () => snapshots.find((snapshot) => snapshot.id === activeTreeId) || null,
    [snapshots, activeTreeId],
  );
  // '/' would send "continue" straight back to this page; anything else the
  // start-view picker offers is a real destination.
  const continueRoute = startRoute && startRoute !== '/' ? startRoute : DEFAULT_START_ROUTE;
  const continueLabel = t(`appFunctions.${continueRoute}`, {
    defaultValue: functionByRoute(continueRoute)?.label || continueRoute,
  });
  const statTiles = summary ? [
    { to: '/persons', label: t('nav.persons'), value: summary.types?.Person || 0 },
    { to: '/families', label: t('nav.families'), value: summary.types?.Family || 0 },
    { to: '/events', label: t('nav.events'), value: summary.types?.PersonEvent || 0 },
    { to: '/places', label: t('nav.places'), value: summary.types?.Place || 0 },
    { to: '/sources', label: t('nav.sources'), value: summary.types?.Source || 0 },
  ] : [];

  // First-run: no data, no library, no active pointer → guide the user
  // straight into onboarding. Wait until both status and library list
  // settled so we don't bounce mid-load, and never while a `?url=` deep link
  // is still confirming, downloading, or offering a retry — a shared link
  // should not flash the create-a-tree wizard on its way in.
  if (!loading && snapshotsLoaded && !hasData && snapshots.length === 0 && !activeTreeId
      && !remoteDataset.pending) {
    return <Navigate to="/welcome" replace />;
  }

  return (
    <div className="h-full overflow-auto px-4 pb-12 pt-5 sm:px-6 sm:pt-10">
      {artworkSnapshot && <TreeArtworkEditorSheet snapshot={artworkSnapshot} onClose={closeArtwork} onSaved={reload} />}
      <div className="mx-auto flex max-w-4xl flex-col gap-9">
        {!hasData && (
          <>
            <section>
              <h2 className="text-2xl sm:text-3xl font-bold mb-3">{t('home.heroTitle')}</h2>
              <p className="text-muted-foreground leading-relaxed max-w-3xl">
                {t('home.heroBody')}
              </p>
            </section>

            <section>
              <div className="mb-4 flex flex-wrap items-center justify-center gap-3 text-sm">
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => navigate('/welcome')}
                >
                  {t('home.createTree', { defaultValue: 'Create a new family tree' })}
                </Button>
                <span className="text-xs text-muted-foreground">
                  {t('home.createTreeHint', { defaultValue: 'Start from scratch — add yourself, then your relatives.' })}
                </span>
              </div>
              <ImportDropZone onImported={onImported} />
              <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm">
                <span className="text-muted-foreground">{t('home.or')}</span>
                <button
                  type="button"
                  onClick={async () => {
                    const count = await loadSampleTree();
                    if (count) navigate('/tree');
                  }}
                  className="bg-secondary rounded-md px-3 py-1.5 hover:bg-accent"
                >
                  {t('home.loadSample')}
                </button>
                <span className="text-xs text-muted-foreground">{t('home.sampleHint')}</span>
              </div>
            </section>
          </>
        )}

        {hasData && (
          <section>
            <div className="flex items-start gap-4">
              {activeSnapshot && <TreeArtwork snapshot={activeSnapshot} className="hidden h-16 w-16 sm:inline-flex" />}
              <div className="min-w-0 flex-1">
                <h2 className="text-2xl font-semibold leading-tight text-balance sm:text-3xl">
                  <bdi>{activeSnapshot?.name || t('home.untitledTree')}</bdi>
                </h2>
                {activeSnapshot ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {t('home.treeUpdated', { date: formatUpdated(activeSnapshot.updatedAt, localeForFormat) })}
                  </p>
                ) : null}
              </div>
            </div>

            {/* The counts are the way into each list, not a scoreboard. */}
            <ul className="mt-5 flex flex-wrap gap-x-1 gap-y-1 -mx-3">
              {statTiles.map((tile) => (
                <li key={tile.to}>
                  <Link to={tile.to} className="block rounded-lg px-3 py-2 hover:bg-accent">
                    <span className="block text-2xl font-semibold tabular-nums">{tile.value.toLocaleString(localeForFormat)}</span>
                    <span className="block text-sm text-muted-foreground">{tile.label}</span>
                  </Link>
                </li>
              ))}
            </ul>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button variant="primary" size="md" className="w-full gap-2 px-4 sm:w-auto" onClick={() => navigate(continueRoute)}>
                {t('home.continueTo', { view: continueLabel })}
                <ArrowRight size={16} className="rtl:-scale-x-100" aria-hidden="true" />
              </Button>
              <Link to="/person/new" className={buttonClasses({ variant: 'secondary', size: 'md', className: 'flex-1 px-4 sm:flex-none' })}>
                {t('persons.newPerson')}
              </Link>
              <Link to="/search" className={buttonClasses({ variant: 'secondary', size: 'md', className: 'flex-1 px-4 sm:flex-none' })}>
                {t('nav.search')}
              </Link>
            </div>
          </section>
        )}

        {upcomingAnniversaries.length > 0 && (
          <section>
            <SectionHeading title={t('home.nextAnniversaries')}>
              <Link to="/anniversaries" className="text-sm font-medium text-interactive hover:underline">{t('home.openList')}</Link>
            </SectionHeading>
            <ul className="overflow-hidden rounded-xl bg-card">
              {upcomingAnniversaries.map((row) => (
                <li key={`${row.personId}-${row.type}-${row.month}-${row.day}`} className="border-b border-border last:border-b-0">
                  <Link to={`/person/${row.personId}`} className="flex items-center gap-4 px-4 py-3 hover:bg-accent">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium"><bdi>{row.personName}</bdi></span>
                      <span className="block text-sm text-muted-foreground">
                        {translateAnniversaryType(t, row.type)}, {row.monthDayLabel}
                        {row.yearLabel ? ` ${translateYearLabel(t, row.yearLabel)}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-end text-sm">
                      <span className="block font-medium">
                        {row.daysUntil === 0 ? t('home.today') : t('home.inDays', { count: row.daysUntil })}
                      </span>
                      {row.year ? (
                        <span className="block text-muted-foreground">{t('home.yearsAgo', { count: new Date().getFullYear() - row.year })}</span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {snapshots.length > 0 && (
          <section>
            <SectionHeading title={t('home.myTrees')}>
              {snapshots.length > 1 ? (
                <Select
                  value={sortBy}
                  onChange={setSortBy}
                  options={[
                    { value: 'favorites', label: t('home.sortFavorites') },
                    { value: 'updatedAt', label: t('home.sortUpdated') },
                    { value: 'name', label: t('home.sortName') },
                  ]}
                  ariaLabel={t('home.sortAria')}
                  triggerClassName="h-10 text-xs fine:h-8"
                />
              ) : null}
            </SectionHeading>
            <ul className="overflow-hidden rounded-xl bg-card">
              {snapshots.map((snapshot) => {
                const isActive = snapshot.id === activeTreeId;
                const favoriteLabel = snapshot.favorite ? t('home.treeUnfavorite') : t('home.treeFavorite');
                return (
                  <li key={snapshot.id} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0">
                    <TreeArtwork snapshot={snapshot} className="h-11 w-11" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium"><bdi>{snapshot.name}</bdi></span>
                        {isActive ? (
                          <span className="shrink-0 rounded-full bg-selected px-2 py-0.5 text-xs font-medium text-interactive">{t('home.treeCurrent')}</span>
                        ) : null}
                      </div>
                      <div className="truncate text-sm text-muted-foreground">
                        {t('home.treeStats', {
                          records: snapshot.recordCount.toLocaleString(localeForFormat),
                          assets: snapshot.assetCount.toLocaleString(localeForFormat),
                        })}
                        {snapshot.label ? ` · ${snapshot.label}` : ''}
                      </div>
                    </div>
                    {isActive ? null : (
                      <Button onClick={() => onRestore(snapshot)} disabled={busy}>{t('home.treeOpen')}</Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => onFavorite(snapshot)}
                      disabled={busy}
                      title={favoriteLabel}
                      aria-label={favoriteLabel}
                      aria-pressed={Boolean(snapshot.favorite)}
                    >
                      <Star size={17} aria-hidden="true" className={snapshot.favorite ? 'fill-warning text-warning' : 'text-muted-foreground'} />
                    </Button>
                    <TreeMenu
                      label={t('home.treeActions', { name: snapshot.name })}
                      disabled={busy}
                      items={[
                        { label: t('home.treeRename'), onSelect: () => onRename(snapshot) },
                        { label: t('home.treeLabel'), onSelect: () => onLabel(snapshot) },
                        { label: t('home.treeArtwork'), onSelect: () => onArtwork(snapshot) },
                        { label: t('home.treeDelete'), onSelect: () => onDelete(snapshot), destructive: true },
                      ]}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {hasData && (
          // Import and Clear data, quiet and last: both are about the file on
          // disk, not about the tree, and Clear data is destructive.
          <section className="border-t border-border pt-5">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold">
                  {t('home.dataTitle', { defaultValue: 'Data' })}
                </h2>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {t('home.dataHint', { defaultValue: 'Import another family tree file, or remove everything stored in this browser.' })}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                aria-expanded={importOpen}
                onClick={() => setImportOpen((open) => !open)}
              >
                {importOpen ? t('common.cancel') : t('home.importFile', { defaultValue: 'Import a file' })}
              </Button>
              <Button variant="destructiveOutline" size="sm" onClick={onClear}>
                {t('home.clearData')}
              </Button>
            </div>
            {importOpen && (
              <div className="mt-4">
                <ImportDropZone onImported={onImported} />
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

export default Home;

function SectionHeading({ title, children }) {
  return (
    <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </div>
  );
}

function TreeMenu({ label, items, disabled }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="shrink-0">
      <Button
        ref={buttonRef}
        variant="ghost"
        size="icon"
        disabled={disabled}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Ellipsis size={18} aria-hidden="true" />
      </Button>
      {open ? (
        <AnchoredPopover
          anchorRef={buttonRef}
          align="end"
          maxHeight={280}
          role="menu"
          className="w-44 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => { setOpen(false); item.onSelect(); }}
              className={`block w-full rounded-md px-3 py-2 text-start text-sm hover:bg-accent ${item.destructive ? 'text-destructive-text' : ''}`}
            >
              {item.label}
            </button>
          ))}
        </AnchoredPopover>
      ) : null}
    </div>
  );
}

function formatUpdated(timestamp, locale) {
  return new Date(timestamp).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

function translateAnniversaryType(t, type) {
  if (type === 'Birth') return t('home.anniversaryBirth');
  if (type === 'Death') return t('home.anniversaryDeath');
  return type;
}

function translateYearLabel(t, yearLabel) {
  if (yearLabel === 'Year unknown') return t('home.yearUnknown');
  return yearLabel;
}

function nextAnniversaries(rows, daysAhead = 30, from = new Date()) {
  const start = startOfDay(from);
  return (rows || [])
    .map((row) => ({ ...row, daysUntil: daysUntilMonthDay(row.month, row.day, start) }))
    .filter((row) => Number.isFinite(row.daysUntil) && row.daysUntil <= daysAhead)
    .sort((a, b) => a.daysUntil - b.daysUntil || String(a.personName).localeCompare(String(b.personName)));
}

function daysUntilMonthDay(month, day, from) {
  if (!month || !day) return Infinity;
  const thisYear = new Date(from.getFullYear(), month - 1, day);
  const target = thisYear < from ? new Date(from.getFullYear() + 1, month - 1, day) : thisYear;
  return Math.round((target - from) / 86400000);
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
