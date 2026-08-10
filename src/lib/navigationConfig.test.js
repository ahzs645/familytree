import { describe, expect, it } from 'vitest';
import { matchRoutes } from 'react-router-dom';
import {
  APP_DESTINATIONS,
  FUNCTION_CATEGORY_ORDER,
  NAV_GROUPS,
  NAV_GROUP_META,
  NAV_PINNED,
  NAV_ROUTES,
  findGroupForPath,
  isLinkActive,
} from './navigationConfig.js';
import { APP_FUNCTIONS, DEFAULT_FAVORITE_FUNCTIONS, functionByRoute } from './functionCatalog.js';
import { ROUTE_MANIFEST } from '../routes/manifest.js';
import { LEGACY_VIEWS_FALLBACK, LEGACY_VIEW_PATHS, legacyViewTarget } from '../routes/Views.jsx';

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

  it('keeps the two surfaces derived from the same array', () => {
    // Sidebar = the entries that opted in; palette = all of them. Anything with
    // `nav: null` is a deliberate palette-only call, listed here so promoting or
    // demoting a route is a conscious edit rather than a silent drift.
    const paletteOnly = APP_DESTINATIONS.filter((d) => d.nav == null).map((d) => d.to);
    expect(paletteOnly.sort()).toEqual([
      '/chart-split',
      '/custom-types',
      '/custom-validation',
      '/globe',
      '/lists',
      '/maps-diagram',
      '/person/new',
      '/reference-numbering',
      '/smart-filters',
    ]);
    expect(NAV_ROUTES).toEqual(navRoutes);
    expect(navRoutes.length + paletteOnly.length).toBe(APP_DESTINATIONS.length);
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

  it('resolves every alias used for active-link highlighting', () => {
    const aliases = APP_DESTINATIONS.flatMap((d) => d.aliases || []);
    expect(aliases.filter((to) => !routeResolves(to))).toEqual([]);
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
    expect(APP_DESTINATIONS.flatMap((d) => d.aliases || []).filter((a) => a.startsWith('/views'))).toEqual([]);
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

describe('active-link matching', () => {
  it('keeps Home exact and everything else prefix-matched', () => {
    const home = NAV_PINNED.find((l) => l.to === '/');
    expect(isLinkActive(home, '/')).toBe(true);
    expect(isLinkActive(home, '/persons')).toBe(false);
    const persons = NAV_GROUPS[0].links.find((l) => l.to === '/persons');
    expect(isLinkActive(persons, '/persons')).toBe(true);
    expect(isLinkActive(persons, '/persons/p1')).toBe(true);
  });

  it('highlights Maps for the sibling views its own switcher reaches', () => {
    expect(findGroupForPath('/globe')).toBe('viewsReports');
    expect(findGroupForPath('/maps-diagram')).toBe('viewsReports');
    expect(findGroupForPath('/persons')).toBe('people');
    expect(findGroupForPath('/nowhere')).toBe(null);
  });
});
