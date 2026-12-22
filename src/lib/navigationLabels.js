import { MESSAGE_CATALOGS } from './translate.js';

const ROUTE_LABEL_KEYS = {
  '/': 'nav.home',
  '/anniversaries': 'nav.anniversaries',
  '/author': 'nav.author',
  '/backup': 'nav.backup',
  '/quiz': 'nav.quiz',
  '/bookmarks': 'nav.bookmarks',
  '/books': 'nav.books',
  '/change-log': 'nav.changeLog',
  '/charts': 'nav.charts',
  '/distinctive-persons': 'nav.distinctivePersons',
  '/dna': 'nav.dna',
  '/families': 'nav.families',
  '/duplicates': 'nav.duplicates',
  '/events': 'nav.events',
  '/family-events': 'nav.familyEvents',
  '/export': 'nav.export',
  '/facts': 'nav.facts',
  '/familysearch': 'nav.familySearch',
  '/favorites': 'nav.favorites',
  '/globe': 'nav.globe',
  '/groups': 'nav.personGroups',
  '/heritage-tree': 'nav.heritageTree',
  '/labels': 'nav.labels',
  '/lineages': 'nav.lineages',
  '/lds-ordinances': 'nav.ldsOrdinances',
  '/maintenance': 'nav.maintenance',
  '/map': 'nav.map',
  '/maps-diagram': 'nav.mapsDiagram',
  '/marriages': 'nav.marriages',
  '/media': 'nav.media',
  '/person-analysis': 'nav.personAnalysis',
  '/persons': 'nav.persons',
  '/places': 'nav.places',
  '/plausibility': 'nav.plausibility',
  '/plausibility-list': 'nav.plausibilityList',
  '/repositories': 'nav.repositories',
  '/reports': 'nav.reports',
  '/research': 'nav.research',
  '/saved-charts': 'nav.savedCharts',
  '/search': 'nav.search',
  '/settings': 'nav.settings',
  '/subtree': 'nav.subtree',
  '/slideshow': 'nav.slideshow',
  '/sources': 'nav.sources',
  '/search-and-replace': 'nav.searchAndReplace',
  '/statistics': 'nav.statistics',
  '/stories': 'nav.stories',
  '/templates': 'nav.templates',
  '/todos': 'nav.todos',
  '/tree': 'nav.tree',
  '/tribal-affiliations': 'nav.tribalAffiliations',
  '/views': 'nav.views',
  '/views/family-quiz': 'nav.familyQuiz',
  '/views/media-gallery': 'nav.media',
  '/views/statistic-maps': 'nav.mapsDiagram',
  '/views/virtual-globe': 'nav.globe',
  '/views/virtual-map': 'nav.map',
  '/family-search': 'nav.familySearch',
  '/web-search': 'nav.webSearch',
  '/websites': 'nav.websites',
  '/world-history': 'nav.worldHistory',
  // Secondary paths that render the same page as a labelled route, plus the
  // settings panels. Without a key here the page name falls back to the raw
  // path segment — which the mobile title bar now shows to the reader.
  '/statistic-maps': 'nav.mapsDiagram',
  '/virtual-map': 'nav.map',
  '/virtual-globe': 'nav.globe',
  '/media-gallery': 'nav.media',
  '/family-quiz': 'nav.familyQuiz',
  '/marriage-list': 'nav.marriages',
  '/facts-list': 'nav.facts',
  '/anniversary-list': 'nav.anniversaries',
  '/author-information': 'nav.author',
  '/chart-split': 'nav.chartSplit',
  '/reference-numbering': 'nav.referenceNumbering',
  '/custom-validation': 'nav.customValidation',
  '/smart-filters': 'nav.smartFilters',
  '/custom-types': 'nav.customTypes',
  '/settings/general': 'settingsPage.sections.general.name',
  '/settings/names-dates': 'settingsPage.sections.names-dates.name',
  '/settings/appearance': 'settingsPage.sections.appearance.name',
  '/settings/arabic-islamic': 'settingsPage.sections.arabic-islamic.name',
  '/settings/charts-reports': 'settingsPage.sections.charts-reports.name',
  '/settings/maps-media': 'settingsPage.sections.maps-media.name',
  '/settings/privacy-sharing': 'settingsPage.sections.privacy-sharing.name',
  '/settings/data-checks': 'settingsPage.sections.data-checks.name',
  '/settings/connections': 'settingsPage.sections.connections.name',
  // Record editors and the onboarding wizard. Nothing links to them from the
  // nav, but the shell still has to name the page — and without a key here it
  // named them after the URL: "person", "family", "welcome". `/person` covers
  // `/person/:id` through the caller's segment lookup; `/person/new` keeps its
  // own entry because an exact path is matched first and "New Person" is a
  // different page from the editor it opens into.
  '/person': 'nav.personEditor',
  // Named for the page, not the action. The command palette used to resolve
  // through this same table, so one key had to serve both an action ("Add
  // Person") and a page name ("New Person") — it cannot. While neither entry
  // existed in the catalog the collision was invisible, because each surface
  // silently fell back to its own English default. Actions now read
  // functionLabelKey instead; see below.
  '/person/new': 'nav.newPersonPage',
  '/family': 'nav.familyEditor',
  '/welcome': 'nav.welcome',
};

/**
 * English page names for the routes above that have no nav link to borrow a
 * label from, plus the roots that need a name that is not their slug.
 *
 * These are the `defaultValue` the shell hands to `t()`, so the titles read
 * correctly before the matching `nav.*` catalog entries land.
 */
const ROUTE_LABEL_FALLBACKS = {
  '/': 'Home',
  '/person': 'Person',
  '/person/new': 'New Person',
  '/family': 'Family',
  '/welcome': 'Welcome',
};

const CATEGORY_KEYS = {
  Charts: 'categories.charts',
  Edit: 'categories.edit',
  Favorites: 'categories.favorites',
  General: 'categories.general',
  Tools: 'categories.tools',
  Lists: 'categories.lists',
  Publish: 'categories.publish',
  Reports: 'categories.reports',
  Views: 'categories.views',
};

/**
 * Whether the English catalog — the one `translate()` itself falls back to —
 * has a message for `key`.
 *
 * `translate()` returns the raw key when a message is missing and the caller
 * passed no `defaultValue`, and not every caller can pass one: the command
 * palette renders `t(routeLabelKey(fn.to) || fn.label)`. So a route listed
 * above whose catalog entry has not landed yet would surface as a literal
 * key string in the palette.
 */
function resolves(key) {
  return String(key).split('.').reduce((cursor, part) => (
    cursor && Object.prototype.hasOwnProperty.call(cursor, part) ? cursor[part] : undefined
  ), MESSAGE_CATALOGS.en) != null;
}

/**
 * The `nav.*` key naming `route`, or null when there is none — including when
 * the key exists here but has no message yet, so callers fall back to their own
 * label instead of printing a key at the reader.
 */
export function routeLabelKey(route) {
  const key = ROUTE_LABEL_KEYS[route] || null;
  return key && resolves(key) ? key : null;
}

/**
 * The key naming `route` *as an action* — what the command palette and the
 * Functions settings panel list. A destination's `functionLabel` is allowed to
 * differ from its nav label ("Add Person" vs "New Person"), so an action
 * surface that reads the page-title key gets the wrong words; `appFunctions.*`
 * is where those entries live. Falls back to the page-title key for the many
 * routes where the two coincide.
 */
export function functionLabelKey(route) {
  const key = `appFunctions.${route}`;
  return resolves(key) ? key : routeLabelKey(route);
}

/** Title-case a URL slug: "search-and-replace" → "Search And Replace". */
function titleCaseSlug(slug) {
  return slug.replace(/-+/g, ' ').replace(/\S+/g, (word) => word[0].toUpperCase() + word.slice(1));
}

/**
 * The English name for `path` when no catalog entry resolves: the exact path,
 * else its first segment, else the slug title-cased — so an unlabelled future
 * route reads as a name ("Smart Filters") rather than as a URL ("smart
 * filters").
 */
export function routeFallbackLabel(path) {
  const clean = String(path || '').replace(/\/+$/, '') || '/';
  const segment = clean.split('/')[1] || '';
  return ROUTE_LABEL_FALLBACKS[clean]
    || ROUTE_LABEL_FALLBACKS[`/${segment}`]
    || titleCaseSlug(segment || 'Page');
}

/**
 * The `categories.*` key naming a palette section, or null when there is none —
 * including when the key is listed here but has no message yet, for the same
 * reason `routeLabelKey` guards: the palette renders
 * `t(categoryLabelKey(c) || c)`, so an untranslated section would print
 * "categories.general" at the reader instead of "General".
 */
export function categoryLabelKey(category) {
  const key = CATEGORY_KEYS[category] || null;
  return key && resolves(key) ? key : null;
}
