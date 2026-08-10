/**
 * Legacy `/views/*` redirector.
 *
 * `/views` used to be a second shell with its own tab bar, framing the very
 * same Map / Globe / Statistic-maps / Media / Quiz screens that already live at
 * top-level routes — so the app presented two routes, two tab bars and two nav
 * entries for one view. The shell is gone; these URLs may still be bookmarked
 * or shared, so every one of them now redirects to its canonical route.
 *
 * Why a component rather than the manifest's `alias` mechanism: `alias` renders
 * a bare `<Navigate to="/media" replace />`, which drops the query string, and
 * six editors still link to `/views/media-gallery?targetId=…&targetType=…`.
 * The redirect below carries the search params and hash across, and re-adds the
 * `mode=gallery` flag that `Media.jsx` used to infer from the `/views/` prefix
 * so the gallery still opens read-only.
 */
import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';

/**
 * Old `/views/<slug>` → canonical route. Both naming schemes the old shell
 * accepted are listed: its tabs used `virtual-map`/`media-gallery`/
 * `family-quiz` while its aliases accepted the plain `map`/`media`/`quiz`
 * spellings.
 */
const LEGACY_VIEW_ROUTES = {
  'virtual-map': { to: '/map' },
  map: { to: '/map' },
  'virtual-globe': { to: '/globe' },
  globe: { to: '/globe' },
  'statistic-maps': { to: '/maps-diagram' },
  'maps-diagram': { to: '/maps-diagram' },
  'media-gallery': { to: '/media', params: { mode: 'gallery' } },
  media: { to: '/media', params: { mode: 'gallery' } },
  'family-quiz': { to: '/quiz' },
  quiz: { to: '/quiz' },
};

/** Where `/views` itself, and anything unrecognised under it, used to land. */
export const LEGACY_VIEWS_FALLBACK = '/map';

/**
 * Every legacy URL this component answers. routes/manifest.js registers the
 * same list; navigationConfig.test.js checks the two have not drifted.
 */
export const LEGACY_VIEW_PATHS = ['/views', ...Object.keys(LEGACY_VIEW_ROUTES).map((slug) => `/views/${slug}`)];

/**
 * Canonical URL for a legacy `/views/...` location, preserving the query string
 * and hash. Returns the old index destination for `/views` and for slugs the
 * shell never had, so no shared link dead-ends on a blank frame.
 */
export function legacyViewTarget(pathname, search = '', hash = '') {
  const slug = String(pathname || '')
    .replace(/^\/+/, '')
    .replace(/^views\/?/, '')
    .replace(/\/+$/, '')
    .split('/')[0];
  // hasOwnProperty, not a bare lookup: `/views/constructor` would otherwise
  // find Object.prototype's and redirect to "undefined".
  const entry = Object.prototype.hasOwnProperty.call(LEGACY_VIEW_ROUTES, slug)
    ? LEGACY_VIEW_ROUTES[slug]
    : null;
  if (!entry) return `${LEGACY_VIEWS_FALLBACK}${search || ''}${hash || ''}`;

  const params = new URLSearchParams(search || '');
  for (const [key, value] of Object.entries(entry.params || {})) {
    if (!params.has(key)) params.set(key, value);
  }
  const query = params.toString();
  return `${entry.to}${query ? `?${query}` : ''}${hash || ''}`;
}

export default function Views() {
  const location = useLocation();
  return <Navigate to={legacyViewTarget(location.pathname, location.search, location.hash)} replace />;
}
