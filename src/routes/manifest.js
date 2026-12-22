/**
 * Route manifest — single source of truth for the SPA's lazy-loaded routes.
 *
 * The manifest is a flat list of `{ path, loader, alias?, children? }` entries
 * that App.jsx unrolls into <Route> elements. Aliases are rendered as
 * <Navigate replace /> so old URLs keep redirecting (e.g. `/about` →
 * `/author`); note that `<Navigate to="…">` drops the query string, so a
 * redirect that has to carry search params needs a component instead (see the
 * `/views` and retired-spelling entries). Children belong to the nested
 * <Settings> outlet.
 *
 * A path appears here at most once. Registering one screen under two paths,
 * each with its own `loader`, gives the app two URLs that mount two independent
 * instances of the same component — the duplicate spelling redirects instead.
 */
import { lazy } from 'react';

const lazyRoute = (importer) => lazy(importer);

// Shared identity so `memoLazy` hands every entry below the same component.
const legacyViewsRedirect = () => import('./Views.jsx');
const retiredPathRedirect = () => import('./RetiredPaths.jsx');
// `/search` and `/search-and-replace` are two modes of one screen rather than
// two screens, so they share a loader: `memoLazy` then hands both the same lazy
// component and switching modes keeps the query you already typed.
const searchScreen = () => import('./Search.jsx');

export const ROUTE_MANIFEST = [
  { path: 'welcome', loader: () => import('./Welcome.jsx') },
  { path: 'about', alias: '/author' },
  { path: 'help', alias: '/maintenance?focus=help' },
  { path: 'tree', loader: () => import('./Tree.jsx') },
  { path: 'heritage-tree', loader: () => import('./HeritageTree.jsx') },
  { path: 'persons', loader: () => import('./Persons.jsx') },
  { path: 'families', loader: () => import('./Families.jsx') },
  { path: 'charts', loader: () => import('./Charts.jsx') },
  { path: 'search', loader: searchScreen },
  { path: 'duplicates', loader: () => import('./Duplicates.jsx') },
  { path: 'reports', loader: () => import('./Reports.jsx') },
  { path: 'books', loader: () => import('./Books.jsx') },
  { path: 'websites', loader: () => import('./Websites.jsx') },
  { path: 'change-log', loader: () => import('./ChangeLog.jsx') },
  { path: 'person/new', loader: () => import('./NewPerson.jsx') },
  { path: 'person/:id', loader: () => import('./PersonEditor.jsx') },
  { path: 'family/:id', loader: () => import('./FamilyEditor.jsx') },
  { path: 'places', loader: () => import('./Places.jsx') },
  { path: 'sources', loader: () => import('./Sources.jsx') },
  { path: 'events', loader: () => import('./Events.jsx') },
  { path: 'family-events', loader: () => import('./FamilyEvents.jsx') },
  { path: 'media', loader: () => import('./Media.jsx') },
  { path: 'map', loader: () => import('./MapView.jsx') },
  { path: 'globe', loader: () => import('./Globe.jsx') },
  { path: 'maps-diagram', loader: () => import('./MapsDiagram.jsx') },

  // Retired `/views/*` shell. Every screen it framed is a top-level route in
  // this manifest (`/map`, `/globe`, `/maps-diagram`, `/media`, `/quiz`), so
  // the parallel copies are gone and the old URLs redirect instead. Views.jsx
  // does the mapping rather than an `alias` entry because `alias` renders a
  // bare <Navigate to="…"> and would drop `?targetId=…&targetType=…` — which
  // six editors still send to `/views/media-gallery`.
  //
  // Enumerated rather than matched with a `views/*` splat so the surface stays
  // exactly the one the old shell answered — anything else under /views still
  // falls through to NotFound, as it did before — and so React Router's
  // v7_relativeSplatPath warning stays out of the console. Views.jsx knows the
  // same slugs; navigationConfig.test.js asserts the two lists agree.
  ...[
    'views',
    'views/virtual-map', 'views/map',
    'views/virtual-globe', 'views/globe',
    'views/statistic-maps', 'views/maps-diagram',
    'views/media-gallery', 'views/media',
    'views/family-quiz', 'views/quiz',
  ].map((path) => ({ path, loader: legacyViewsRedirect })),

  // Retired duplicate spellings. Each of these was a second `loader` for a
  // component the canonical route below already loads, so the app answered two
  // URLs with two independent instances of one screen. Only the canonical
  // spelling is a route now; these redirect. Like `/views/*` they go through a
  // component rather than an `alias` entry, because `alias` renders a bare
  // <Navigate to="…"> and would drop the query string — `/family-search` in
  // particular carries `?pane=` and the `?code=`/`?state=` OAuth callback.
  //
  // Note `/search-and-replace` is deliberately absent: it looks like a seventh
  // duplicate of `/search`, but SearchApp.jsx switches its replace panel on the
  // pathname, so those two are modes of one screen and both stay real routes.
  //
  // RetiredPaths.jsx knows the same list; navigationConfig.test.js asserts the
  // two agree.
  ...[
    'marriage-list',
    'facts-list',
    'anniversary-list',
    'author-information',
    'family-search',
    'statistic-maps',
    'lists',
    'publish',
    'actions',
  ].map((path) => ({ path, loader: retiredPathRedirect })),

  { path: 'saved-charts', loader: () => import('./SavedCharts.jsx') },
  { path: 'chart-split', loader: () => import('./ChartSplitWizard.jsx') },
  { path: 'reference-numbering', loader: () => import('./ReferenceNumbering.jsx') },
  { path: 'lineages', loader: () => import('./Lineages.jsx') },
  { path: 'custom-validation', loader: () => import('./CustomValidationSchemas.jsx') },
  { path: 'statistics', loader: () => import('./Statistics.jsx') },
  { path: 'plausibility', loader: () => import('./Plausibility.jsx') },
  { path: 'plausibility-list', loader: () => import('./PlausibilityList.jsx') },
  { path: 'marriages', loader: () => import('./MarriageList.jsx') },
  { path: 'facts', loader: () => import('./FactsList.jsx') },
  { path: 'anniversaries', loader: () => import('./AnniversaryList.jsx') },
  { path: 'distinctive-persons', loader: () => import('./DistinctivePersons.jsx') },
  { path: 'person-analysis', loader: () => import('./PersonAnalysis.jsx') },
  { path: 'lds-ordinances', loader: () => import('./LdsOrdinances.jsx') },
  { path: 'maintenance', loader: () => import('./Maintenance.jsx') },
  { path: 'smart-filters', loader: () => import('./SmartFilters.jsx') },
  { path: 'custom-types', loader: () => import('./CustomTypes.jsx') },
  { path: 'bookmarks', loader: () => import('./Bookmarks.jsx') },
  { path: 'todos', loader: () => import('./ToDos.jsx') },
  { path: 'stories', loader: () => import('./Stories.jsx') },
  { path: 'groups', loader: () => import('./PersonGroups.jsx') },
  { path: 'tribal-affiliations', loader: () => import('./TribalAffiliations.jsx') },
  { path: 'dna', loader: () => import('./DNAResults.jsx') },
  { path: 'repositories', loader: () => import('./SourceRepositories.jsx') },
  { path: 'slideshow', loader: () => import('./Slideshow.jsx') },
  { path: 'world-history', loader: () => import('./WorldHistory.jsx') },
  { path: 'research', loader: () => import('./Research.jsx') },
  { path: 'templates', loader: () => import('./Templates.jsx') },
  { path: 'labels', loader: () => import('./Labels.jsx') },
  { path: 'quiz', loader: () => import('./Quiz.jsx') },
  { path: 'backup', loader: () => import('./Backup.jsx') },
  { path: 'export', loader: () => import('./Export.jsx') },
  { path: 'subtree', loader: () => import('./SubtreeWizard.jsx') },

  {
    path: 'settings',
    loader: () => import('./Settings.jsx'),
    children: [
      { path: 'general', loader: () => import('../components/settings/panels/GeneralPanel.jsx') },
      { path: 'names-dates', loader: () => import('../components/settings/panels/NamesDatesPanel.jsx') },
      { path: 'appearance', loader: () => import('../components/settings/panels/AppearancePanel.jsx') },
      { path: 'arabic-islamic', loader: () => import('../components/settings/panels/ArabicIslamicPanel.jsx') },
      { path: 'charts-reports', loader: () => import('../components/settings/panels/ChartsReportsPanel.jsx') },
      { path: 'maps-media', loader: () => import('../components/settings/panels/MapsMediaPanel.jsx') },
      { path: 'privacy-sharing', loader: () => import('../components/settings/panels/PrivacySharingPanel.jsx') },
      { path: 'data-checks', loader: () => import('../components/settings/panels/DataChecksPanel.jsx') },
      { path: 'connections', loader: () => import('../components/settings/panels/ConnectionsPanel.jsx') },
      // The seventeen tabs these replaced.
      { path: 'edit-controllers', alias: '/settings/general' },
      { path: 'formats', alias: '/settings/names-dates' },
      { path: 'colors', alias: '/settings/appearance' },
      { path: 'functions', alias: '/settings/appearance' },
      { path: 'categories', alias: '/settings/appearance' },
      { path: 'tree-layout', alias: '/settings/charts-reports' },
      { path: 'pdf', alias: '/settings/charts-reports' },
      { path: 'history', alias: '/settings/charts-reports' },
      { path: 'maps', alias: '/settings/maps-media' },
      { path: 'media', alias: '/settings/maps-media' },
      { path: 'content-download', alias: '/settings/maps-media' },
      { path: 'export', alias: '/settings/privacy-sharing' },
      { path: 'privacy', alias: '/settings/privacy-sharing' },
      { path: 'plausibility', alias: '/settings/data-checks' },
      { path: 'integrations', alias: '/settings/connections' },
    ],
  },

  { path: 'author', loader: () => import('./AuthorInformation.jsx') },
  { path: 'web-search', loader: () => import('./WebSearch.jsx') },
  { path: 'familysearch', loader: () => import('./FamilySearch.jsx') },
  // Not a duplicate of `/search`: SearchApp.jsx renders its replace panel only
  // on this pathname, so the two paths are two modes of one screen. Sharing the
  // loader identity keeps `memoLazy` handing both the same lazy component.
  { path: 'search-and-replace', loader: searchScreen },
  { path: 'favorites', loader: () => import('./Favorites.jsx') },
];

export const SHARE_PREVIEW_ROUTE = {
  path: 'view/:token',
  loader: () => import('./ChartPreview.jsx'),
};

/**
 * Memoized React.lazy wrapper around `loader`. We memoize on the function
 * identity so repeated reads of the manifest don't create new lazy refs
 * (which would defeat Suspense's caching).
 */
const lazyCache = new WeakMap();
export function memoLazy(loader) {
  if (!loader) return null;
  let cached = lazyCache.get(loader);
  if (!cached) {
    cached = lazyRoute(loader);
    lazyCache.set(loader, cached);
  }
  return cached;
}
