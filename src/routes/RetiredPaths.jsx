/**
 * Retired duplicate route spellings.
 *
 * Six screens were registered in routes/manifest.js twice, under two spellings,
 * each with its own `loader` — so `/marriage-list` and `/marriages` mounted two
 * separate instances of MarriageList with two separate sets of state, and the
 * app carried a second URL for a screen that already had one. Only the
 * canonical spelling is a real route now; the retired one redirects.
 *
 * Why a component rather than the manifest's `alias` mechanism: `alias` renders
 * a bare `<Navigate to="/familysearch" replace />`, which drops the query
 * string and the hash. `/family-search` cannot afford that — FamilySearch.jsx
 * reads `?pane=` for its active pane and `?code=`/`?state=` for the OAuth
 * callback, so a bare redirect would strip an in-flight sign-in. The same
 * mechanism is used for all six so a bookmarked URL keeps whatever it carries,
 * exactly as the `/views/*` redirect in Views.jsx does.
 *
 * Later three hub pages (`/lists`, `/publish`, `/actions`) were removed; they
 * redirect the same way.
 *
 * Unlike Views.jsx there is no per-entry `params` here: none of the renamed six
 * behaved differently depending on which spelling reached it, so the redirect
 * is a pure rename. (`/search-and-replace` is *not* in this list — it looks
 * like a seventh duplicate of `/search` but SearchApp.jsx reads the pathname to
 * decide whether to render the replace panel, so the two paths are two modes of
 * one screen, not one screen under two names. It stays a route of its own.)
 */
import React from 'react';
import { Navigate, useLocation } from 'react-router';

/** Retired spelling → the canonical route that already rendered the screen. */
const RETIRED_PATH_ROUTES = {
  '/marriage-list': '/marriages',
  '/facts-list': '/facts',
  '/anniversary-list': '/anniversaries',
  '/author-information': '/author',
  '/family-search': '/familysearch',
  '/statistic-maps': '/maps-diagram',
  // Hub pages that only listed links to other pages.
  '/lists': '/persons',
  '/publish': '/export',
  '/actions': '/export',
};

/**
 * Where a path this component answers but does not recognise would land. Only
 * reachable if manifest.js registers a path the map above forgot; sending it
 * home is loop-free, and RetiredPaths.test coverage in navigationConfig.test.js
 * asserts the two lists agree so it should never fire.
 */
export const RETIRED_PATH_FALLBACK = '/';

/**
 * Every retired URL this component answers. routes/manifest.js registers the
 * same list; navigationConfig.test.js checks the two have not drifted.
 */
export const RETIRED_PATHS = Object.keys(RETIRED_PATH_ROUTES);

/**
 * Canonical URL for a retired location, preserving the query string and hash.
 */
export function retiredPathTarget(pathname, search = '', hash = '') {
  const key = `/${String(pathname || '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')}`;
  // hasOwnProperty, not a bare lookup, so `/constructor` cannot find
  // Object.prototype's and redirect to "undefined".
  const to = Object.prototype.hasOwnProperty.call(RETIRED_PATH_ROUTES, key)
    ? RETIRED_PATH_ROUTES[key]
    : RETIRED_PATH_FALLBACK;
  return `${to}${search || ''}${hash || ''}`;
}

export default function RetiredPath() {
  const location = useLocation();
  return <Navigate to={retiredPathTarget(location.pathname, location.search, location.hash)} replace />;
}
