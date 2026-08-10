/**
 * Home route — dashboard, branched on whether the current tree has records.
 *
 * Loaded (`hasData`), top to bottom:
 *   - Current tree panel: artwork, tree name, record total, per-type stat
 *     tiles, and the primary way back in — a "Continue to <view>" button that
 *     honours `prefs.general.startRoute` instead of hard-coding /tree.
 *   - Next anniversaries (max 4)
 *   - Saved trees ("My family trees")
 *   - Data footer, pinned to the bottom of the column: a collapsed import and
 *     the demoted "Clear data".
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
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button.jsx';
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
    { key: 'persons', label: t('nav.persons'), value: summary.types?.Person || 0 },
    { key: 'families', label: t('nav.families'), value: summary.types?.Family || 0 },
    { key: 'events', label: t('nav.events'), value: summary.types?.PersonEvent || 0 },
    { key: 'places', label: t('nav.places'), value: summary.types?.Place || 0 },
    { key: 'sources', label: t('nav.sources'), value: summary.types?.Source || 0 },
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
    <div className="px-4 sm:px-6 py-6 sm:py-8 pb-16 h-full overflow-auto">
      {artworkSnapshot && <TreeArtworkEditorSheet snapshot={artworkSnapshot} onClose={closeArtwork} onSaved={reload} />}
      {/* min-h-full + gap: the sections stack from the top and the data footer
          takes `mt-auto`, so a short loaded page ends at the bottom of the
          column instead of trailing off into a third of an empty viewport. */}
      <div className="min-h-full flex flex-col gap-8">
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
                  className="bg-secondary border border-border rounded-md px-3 py-1.5 hover:bg-accent"
                >
                  {t('home.loadSample')}
                </button>
                <span className="text-xs text-muted-foreground">{t('home.sampleHint')}</span>
              </div>
            </section>
          </>
        )}

        {hasData && (
          <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-4">
              {activeSnapshot && <TreeArtwork snapshot={activeSnapshot} className="h-14 w-14" />}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  {t('home.currentTree', { defaultValue: 'Current tree' })}
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold truncate">
                  {activeSnapshot?.name || t('home.untitledTree', { defaultValue: 'Your family tree' })}
                </h2>
                <div className="text-sm text-muted-foreground mt-0.5">
                  {t('common.records', { count: summary?.total || 0 })}
                  {activeSnapshot
                    ? ` · ${t('home.treeUpdated', { date: new Date(activeSnapshot.updatedAt).toLocaleString(localeForFormat) })}`
                    : ''}
                </div>
              </div>
              <div className="flex flex-col items-stretch gap-1">
                <Button variant="primary" size="md" onClick={() => navigate(continueRoute)}>
                  {t('home.continueTo', { defaultValue: 'Continue to {view}', view: continueLabel })}
                </Button>
                <span className="text-2xs text-muted-foreground text-center">
                  {t('home.continueHint', { defaultValue: 'Your start view — change it in Settings.' })}
                </span>
              </div>
            </div>
            {statTiles.length > 0 && (
              <dl className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {statTiles.map((tile) => (
                  <div key={tile.key} className="rounded-lg border border-border bg-background p-4">
                    <dt className="text-xs text-muted-foreground">{tile.label}</dt>
                    <dd className="text-2xl font-bold mt-1">{tile.value.toLocaleString(localeForFormat)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        )}

        {upcomingAnniversaries.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t('home.nextAnniversaries')}</h2>
              <button type="button" onClick={() => navigate('/anniversaries')} className="text-xs text-interactive hover:underline">{t('home.openList')}</button>
            </div>
            {/* Fixed columns rather than auto-fill: at most four cards, so
                auto-fill left a wide desktop row two columns short. */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {upcomingAnniversaries.map((row) => (
                <button
                  key={`${row.personId}-${row.type}-${row.month}-${row.day}`}
                  type="button"
                  onClick={() => navigate(`/person/${row.personId}`)}
                  className="text-start rounded-lg border border-border bg-card p-3 hover:bg-accent"
                >
                  <div className="text-sm font-semibold truncate">{row.personName}</div>
                  <div className="text-xs text-muted-foreground">
                    {translateAnniversaryType(t, row.type)} · {row.monthDayLabel}
                    {row.yearLabel ? ` · ${translateYearLabel(t, row.yearLabel)}` : ''}
                  </div>
                  <div className="text-2xs text-muted-foreground mt-1">
                    {row.daysUntil === 0
                      ? t('home.today')
                      : t('home.inDays', { count: row.daysUntil })}
                    {row.year ? ` · ${t('home.yearsAgo', { count: new Date().getFullYear() - row.year })}` : ''}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {snapshots.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{t('home.myTrees')}</h2>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="bg-secondary border border-border rounded-md px-2 py-1 text-xs"
                aria-label={t('home.sortAria')}
              >
                <option value="favorites">{t('home.sortFavorites')}</option>
                <option value="updatedAt">{t('home.sortUpdated')}</option>
                <option value="name">{t('home.sortName')}</option>
              </select>
            </div>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-3">
              {snapshots.map((snapshot) => {
                const isActive = snapshot.id === activeTreeId;
                return (
                <li key={snapshot.id} className={`p-4 rounded-xl border bg-card ${isActive ? 'border-primary ring-1 ring-primary/30' : 'border-border'}`}>
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <TreeArtwork snapshot={snapshot} className="h-14 w-14" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold truncate">
                        {snapshot.favorite && <span aria-hidden className="text-yellow-500 me-1">★</span>}
                        {snapshot.name}
                        {isActive && (
                          <span className="ms-2 inline-block rounded-full bg-primary/15 text-interactive text-2xs font-semibold uppercase tracking-wide px-1.5 py-0.5 align-middle">
                            {t('home.treeCurrent', { defaultValue: 'Current' })}
                          </span>
                        )}
                      </div>
                      <div className="text-2xs text-muted-foreground mt-0.5">
                        {t('home.treeStats', {
                          records: snapshot.recordCount.toLocaleString(localeForFormat),
                          assets: snapshot.assetCount.toLocaleString(localeForFormat),
                        })}
                        {snapshot.label ? ` · ${snapshot.label}` : ''}
                      </div>
                      <div className="text-2xs text-muted-foreground">
                        {t('home.treeUpdated', { date: new Date(snapshot.updatedAt).toLocaleString(localeForFormat) })}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onFavorite(snapshot)}
                      disabled={busy}
                      title={snapshot.favorite ? t('home.treeUnfavorite') : t('home.treeFavorite')}
                      aria-label={snapshot.favorite ? t('home.treeUnfavorite') : t('home.treeFavorite')}
                      className="text-lg text-muted-foreground hover:text-yellow-500"
                    >
                      {snapshot.favorite ? '★' : '☆'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    <Button variant="primary" size="sm" onClick={() => onRestore(snapshot)} disabled={busy || isActive} className="py-1">{isActive ? t('home.treeCurrentBtn', { defaultValue: 'Open' }) : t('home.treeOpen')}</Button>
                    <button onClick={() => onRename(snapshot)} disabled={busy} className="text-xs border border-border bg-secondary rounded-md px-2.5 py-1 hover:bg-accent">{t('home.treeRename')}</button>
                    <button onClick={() => onLabel(snapshot)} disabled={busy} className="text-xs border border-border bg-secondary rounded-md px-2.5 py-1 hover:bg-accent">{t('home.treeLabel')}</button>
                    <button onClick={() => onArtwork(snapshot)} disabled={busy} className="text-xs border border-border bg-secondary rounded-md px-2.5 py-1 hover:bg-accent">{t('home.treeArtwork')}</button>
                    <button onClick={() => onDelete(snapshot)} disabled={busy} className="text-xs border border-border bg-transparent text-destructive-text rounded-md px-2.5 py-1 hover:bg-destructive/10 ms-auto">{t('home.treeDelete')}</button>
                  </div>
                </li>
                );
              })}
            </ul>
          </section>
        )}

        {hasData && (
          // Import and Clear data, quiet and last: both are about the file on
          // disk, not about the tree, and Clear data is destructive.
          <section className="mt-auto rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  {t('home.dataTitle', { defaultValue: 'Data' })}
                </h2>
                <p className="text-2xs text-muted-foreground mt-0.5">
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
