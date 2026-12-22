import { describe, expect, it } from 'vitest';
import { matchRoutes } from 'react-router';
import {
  APP_DESTINATIONS,
  FUNCTION_CATEGORY_ORDER,
  NAV_GROUPS,
  NAV_GROUP_META,
  NAV_PINNED,
  NAV_ROUTES,
  TAB_SETS,
  isLinkActive,
  tabSetForPath,
  visibleNavLinks,
} from './navigationConfig.js';
import { APP_FUNCTIONS, DEFAULT_FAVORITE_FUNCTIONS, functionByRoute } from './functionCatalog.js';
import { ROUTE_MANIFEST } from '../routes/manifest.js';
import { LEGACY_VIEWS_FALLBACK, LEGACY_VIEW_PATHS, legacyViewTarget } from '../routes/Views.jsx';
import { RETIRED_PATHS, retiredPathTarget } from '../routes/RetiredPaths.jsx';

const navRoutes = [...NAV_PINNED, ...NAV_GROUPS.flatMap((g) => g.links)].map((l) => l.to);
const paletteRoutes = APP_FUNCTIONS.map((fn) => fn.to);

/** The manifest as react-router route objects, mirroring App.jsx's unrolling. */
function asRouteObjects(entries) {
  return entries.map((entry) => ({
    path: entry.path,
    ...(entry.children ? { children: asRouteObjects(entry.children) } : null),
  }));
}
const routeObjects = [{ index: true, path: '/' }, ...asRouteObjects(ROUTE_MANIFEST)];

/** Does `pathname` resolve to a route App.jsx actually renders? */
function routeResolves(pathname) {
  const matches = matchRoutes(routeObjects, pathname);
  return Boolean(matches && matches.length > 0);
}

describe('one navigation catalogue', () => {
  // The whole point of the merge: both surfaces are derived from
  // APP_DESTINATIONS, so a route can no longer be added to one of them alone.
  // If someone reintroduces a hand-written list in either module, this fails.
  it('makes the command palette a superset of the sidebar', () => {
    const missingFromPalette = navRoutes.filter((to) => !paletteRoutes.includes(to));
    expect(missingFromPalette).toEqual([]);
  });

  it('exposes nothing in the palette that is not a declared destination', () => {
    expect([...paletteRoutes].sort()).toEqual(APP_DESTINATIONS.map((d) => d.to).sort());
  });

  it('makes everything without a sidebar link reachable from a tab row', () => {
    const inTabs = new Set(TAB_SETS.flatMap((set) => set.routes));
    const stranded = APP_DESTINATIONS.filter((d) => d.nav == null && !inTabs.has(d.to)).map((d) => d.to);
    // Opened by the New person buttons on Home and Persons.
    expect(stranded).toEqual(['/person/new']);
    expect(NAV_ROUTES).toEqual(navRoutes);
  });

  it('gives every tab set exactly one sidebar link, its first tab', () => {
    for (const set of TAB_SETS) {
      expect(set.routes.filter((route) => navRoutes.includes(route)), set.id).toEqual([set.routes[0]]);
      expect(set.routes.filter((route) => !paletteRoutes.includes(route)), set.id).toEqual([]);
    }
    const all = TAB_SETS.flatMap((set) => set.routes);
    expect(new Set(all).size).toBe(all.length);
  });

  it('lists every destination exactly once', () => {
    const seen = APP_DESTINATIONS.map((d) => d.to);
    expect(new Set(seen).size).toBe(seen.length);
  });
});

describe('catalogue integrity', () => {
  it('points every destination at a route the app renders', () => {
    const unresolved = APP_DESTINATIONS.map((d) => d.to).filter((to) => !routeResolves(to));
    expect(unresolved).toEqual([]);
  });

  it('gives every entry an icon, a label and a known category', () => {
    for (const item of APP_DESTINATIONS) {
      expect(item.icon, `${item.to} has no icon`).toBeTruthy();
      expect(item.label, `${item.to} has no label`).toBeTruthy();
      expect(FUNCTION_CATEGORY_ORDER, `${item.to} category`).toContain(item.category);
    }
  });

  it('assigns every non-pinned entry to a real group', () => {
    const groupIds = NAV_GROUP_META.map((g) => g.id);
    for (const item of APP_DESTINATIONS) {
      if (item.nav == null || item.nav === 'pinned') continue;
      expect(groupIds, `${item.to} group`).toContain(item.nav);
    }
    expect(NAV_GROUPS.every((g) => g.links.length > 0)).toBe(true);
  });

  it('keeps the default favourites and the palette lookup in sync', () => {
    for (const route of DEFAULT_FAVORITE_FUNCTIONS) {
      expect(functionByRoute(route), `${route} is not in the catalogue`).toBeTruthy();
    }
  });

  it('orders the palette by category so the flat pickers still read in clusters', () => {
    const ranks = APP_FUNCTIONS.map((fn) => FUNCTION_CATEGORY_ORDER.indexOf(fn.category));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });
});

describe('retired /views shell', () => {
  it('advertises no /views/* route on either surface', () => {
    expect(APP_DESTINATIONS.filter((d) => d.to.startsWith('/views'))).toEqual([]);
  });

  it('redirects every old /views URL to the canonical route', () => {
    expect(legacyViewTarget('/views/virtual-map')).toBe('/map');
    expect(legacyViewTarget('/views/map')).toBe('/map');
    expect(legacyViewTarget('/views/virtual-globe')).toBe('/globe');
    expect(legacyViewTarget('/views/globe')).toBe('/globe');
    expect(legacyViewTarget('/views/statistic-maps')).toBe('/maps-diagram');
    expect(legacyViewTarget('/views/maps-diagram')).toBe('/maps-diagram');
    expect(legacyViewTarget('/views/family-quiz')).toBe('/quiz');
    expect(legacyViewTarget('/views/quiz')).toBe('/quiz');
    // `/views` keeps the old index landing (it used to redirect to its first
    // tab); unknown slugs never reach the component, but map defensively.
    expect(legacyViewTarget('/views')).toBe(LEGACY_VIEWS_FALLBACK);
    expect(legacyViewTarget('/views/')).toBe(LEGACY_VIEWS_FALLBACK);
    expect(legacyViewTarget('/views/who-knows')).toBe(LEGACY_VIEWS_FALLBACK);
    expect(legacyViewTarget('/views/constructor')).toBe(LEGACY_VIEWS_FALLBACK);
  });

  it('carries the query string, the hash and the read-only gallery flag across', () => {
    // Six editors deep-link into the gallery with a subject; the `/views/`
    // prefix is what used to put Media.jsx in read-only mode.
    expect(legacyViewTarget('/views/media-gallery', '?targetId=p1&targetType=Person'))
      .toBe('/media?targetId=p1&targetType=Person&mode=gallery');
    expect(legacyViewTarget('/views/media-gallery')).toBe('/media?mode=gallery');
    expect(legacyViewTarget('/views/media')).toBe('/media?mode=gallery');
    // An explicit mode wins, so `?mode=editor` is not overwritten.
    expect(legacyViewTarget('/views/media-gallery', '?mode=editor')).toBe('/media?mode=editor');
    expect(legacyViewTarget('/views/virtual-map', '?placeId=x', '#pin')).toBe('/map?placeId=x#pin');
  });

  it('registers every legacy URL it answers in the manifest', () => {
    // The redirect map and the manifest keep their own copies of the slug list;
    // this is what stops one of them from losing an entry.
    expect(LEGACY_VIEW_PATHS.filter((path) => !routeResolves(path))).toEqual([]);
    expect(LEGACY_VIEW_PATHS).toHaveLength(11);
  });

  it('sends every legacy URL somewhere the app renders', () => {
    for (const path of LEGACY_VIEW_PATHS) {
      expect(routeResolves(legacyViewTarget(path).split('?')[0]), `${path} redirects nowhere`).toBe(true);
    }
  });

  it('no longer answers /views URLs the old shell never had', () => {
    expect(routeResolves('/views/who-knows')).toBe(false);
  });
});

describe('retired duplicate route spellings', () => {
  /** Every `{ path, loader }` in the manifest, children included. */
  function flatten(entries, prefix = '') {
    return entries.flatMap((entry) => {
      const path = `${prefix}/${entry.path}`;
      return [{ ...entry, fullPath: path }, ...(entry.children ? flatten(entry.children, path) : [])];
    });
  }
  const manifestEntries = flatten(ROUTE_MANIFEST);

  it('declares every path exactly once', () => {
    const paths = manifestEntries.map((e) => e.fullPath);
    const duplicated = paths.filter((p, i) => paths.indexOf(p) !== i);
    expect(duplicated).toEqual([]);
  });

  // The defect this block exists for: `/marriage-list` and `/marriages` each
  // had their own `() => import('./MarriageList.jsx')`, so the two URLs mounted
  // two independent instances of one screen with two sets of state. Two entries
  // may still point at one module — `/search` and `/search-and-replace` do —
  // but only by *sharing the loader function*, which is what makes `memoLazy`
  // hand them the same lazy component instead of two.
  it('never loads one module through two different loaders', () => {
    // The quoted path out of the loader's source. Deliberately not anchored on
    // `import(`: Vite rewrites dynamic imports to `__vite_ssr_dynamic_import__(
    // "/src/routes/FactsList.jsx")` under vitest, and a regex that expects the
    // literal call would match nothing and pass this test vacuously — which is
    // exactly what it did before. The specifier spelling differs between the
    // two forms but is consistent within a run, which is all the grouping needs.
    const moduleOf = (loader) => /['"]([^'"]+\.[jt]sx?)['"]/.exec(loader.toString())?.[1];
    const loaders = manifestEntries.filter((entry) => entry.loader);

    // Guard against the regex silently going stale again.
    expect(loaders.filter((entry) => !moduleOf(entry.loader)).map((e) => e.fullPath)).toEqual([]);
    expect(loaders.length).toBeGreaterThan(80);

    const byModule = new Map();
    for (const entry of loaders) {
      const specifier = moduleOf(entry.loader);
      if (!byModule.has(specifier)) byModule.set(specifier, []);
      byModule.get(specifier).push(entry);
    }
    const forked = [...byModule.entries()]
      .filter(([, entries]) => new Set(entries.map((e) => e.loader)).size > 1)
      .map(([specifier, entries]) => `${specifier}: ${entries.map((e) => e.fullPath).join(', ')}`);
    expect(forked).toEqual([]);
  });

  it('still answers every retired URL', () => {
    expect([...RETIRED_PATHS].sort()).toEqual([
      '/actions',
      '/anniversary-list',
      '/author-information',
      '/facts-list',
      '/family-search',
      '/lists',
      '/marriage-list',
      '/publish',
      '/statistic-maps',
    ]);
    // The redirect map and the manifest keep their own copies of the list;
    // this is what stops one of them from losing an entry.
    expect(RETIRED_PATHS.filter((path) => !routeResolves(path))).toEqual([]);
  });

  it('redirects each retired spelling to the canonical screen', () => {
    expect(retiredPathTarget('/marriage-list')).toBe('/marriages');
    expect(retiredPathTarget('/facts-list')).toBe('/facts');
    expect(retiredPathTarget('/anniversary-list')).toBe('/anniversaries');
    expect(retiredPathTarget('/author-information')).toBe('/author');
    expect(retiredPathTarget('/family-search')).toBe('/familysearch');
    expect(retiredPathTarget('/statistic-maps')).toBe('/maps-diagram');
    expect(retiredPathTarget('/lists')).toBe('/persons');
    expect(retiredPathTarget('/publish')).toBe('/export');
    expect(retiredPathTarget('/actions', '?focus=contacts-import')).toBe('/export?focus=contacts-import');
    // A trailing slash is the same URL.
    expect(retiredPathTarget('/marriage-list/')).toBe('/marriages');
    // Unmapped input cannot loop back on itself.
    expect(retiredPathTarget('/constructor')).toBe('/');
  });

  // The whole point of using a component instead of the manifest's `alias`:
  // `<Navigate to="…">` drops everything after the path. `/family-search`
  // carries `?pane=` and the `?code=`/`?state=` OAuth callback, and any of
  // these URLs may have been bookmarked or shared with a query or a fragment.
  it('carries the query string and the hash across every redirect', () => {
    expect(retiredPathTarget('/family-search', '?pane=statistics'))
      .toBe('/familysearch?pane=statistics');
    expect(retiredPathTarget('/family-search', '?code=abc123&state=xyz'))
      .toBe('/familysearch?code=abc123&state=xyz');
    expect(retiredPathTarget('/marriage-list', '?scope=fam1', '#row-7'))
      .toBe('/marriages?scope=fam1#row-7');
    expect(retiredPathTarget('/author-information', '', '#contact')).toBe('/author#contact');
    for (const path of RETIRED_PATHS) {
      const target = retiredPathTarget(path, '?a=1&b=2', '#frag');
      expect(target, `${path} lost its query or hash`).toMatch(/\?a=1&b=2#frag$/);
      expect(routeResolves(target.split('?')[0]), `${path} redirects nowhere`).toBe(true);
    }
  });

  it('advertises only canonical spellings as destinations', () => {
    const retired = new Set(RETIRED_PATHS);
    expect(APP_DESTINATIONS.map((d) => d.to).filter((to) => retired.has(to))).toEqual([]);
  });

  // `/search-and-replace` is not on the retired list: SearchApp.jsx renders its
  // replace panel only on that pathname, so it is a mode of the search screen
  // rather than a second name for it. It has to keep resolving to the screen
  // itself, not to a redirect.
  it('keeps /search-and-replace a real route, not a redirect', () => {
    expect(RETIRED_PATHS).not.toContain('/search-and-replace');
    expect(retiredPathTarget('/search-and-replace')).not.toBe('/search');
    const entry = manifestEntries.find((e) => e.fullPath === '/search-and-replace');
    expect(entry?.loader).toBeTruthy();
    expect(entry.loader.toString()).toMatch(/Search\.jsx/);
    expect(routeResolves('/search-and-replace')).toBe(true);
  });
});

describe('active-link matching', () => {
  it('keeps Home exact and everything else prefix-matched', () => {
    const home = NAV_PINNED.find((l) => l.to === '/');
    expect(isLinkActive(home, '/')).toBe(true);
    expect(isLinkActive(home, '/persons')).toBe(false);
    const persons = NAV_PINNED.find((l) => l.to === '/persons');
    expect(isLinkActive(persons, '/persons')).toBe(true);
    expect(isLinkActive(persons, '/person/p1')).toBe(true);
  });

  it('highlights the shared link on every tab of its set', () => {
    const maps = NAV_GROUPS.flatMap((g) => g.links).find((l) => l.to === '/map');
    expect(['/map', '/globe', '/maps-diagram'].every((path) => isLinkActive(maps, path))).toBe(true);
    expect(isLinkActive(maps, '/media')).toBe(false);
    expect(tabSetForPath('/globe/')?.id).toBe('maps');
    expect(tabSetForPath('/persons')).toBe(null);
  });

  it('opens the first tab still shown, and drops a link only when all are hidden', () => {
    const maps = NAV_GROUPS.flatMap((g) => g.links).filter((l) => l.to === '/map');
    expect(visibleNavLinks(maps, new Set(['/map']))[0].target).toBe('/globe');
    expect(visibleNavLinks(maps, new Set(['/map', '/globe', '/maps-diagram']))).toEqual([]);
  });
});
