/**
 * The command palette's / Settings' view of the destination catalogue.
 *
 * This module used to carry its own hand-written list of routes, which drifted
 * from the sidebar's list in navigationConfig.js. It now derives everything
 * from the one catalogue there, so ⌘K can never lose a sidebar destination and
 * the two surfaces cannot be edited apart. Add routes to `APP_DESTINATIONS`.
 *
 * Intentionally free of `lucide-react` and every other UI import: this file is
 * pulled in by `appPreferences.js`, which runs outside React.
 */
import { APP_DESTINATIONS, FUNCTION_CATEGORY_ORDER } from './navigationConfig.js';

const categoryRank = (category) => {
  const index = FUNCTION_CATEGORY_ORDER.indexOf(category);
  return index === -1 ? FUNCTION_CATEGORY_ORDER.length : index;
};

/**
 * Every destination, as the palette and the Settings pickers want it: no
 * icons, a long-form `label` for search text and for the pickers' English
 * fallback, and ordered by category so the flat "start view" <select> still
 * reads in clusters.
 *
 * Both surfaces render `t(routeLabelKey(to) || label)`, so `label` is the
 * fallback name rather than the displayed one; it stays the long form ("Edit
 * Persons") because the palette also searches it verbatim.
 */
export const APP_FUNCTIONS = APP_DESTINATIONS
  // Pair with the catalogue index so ties keep sidebar order without leaning
  // on Array#sort stability.
  .map((item, index) => [index, item])
  .sort(([ai, a], [bi, b]) => categoryRank(a.category) - categoryRank(b.category) || ai - bi)
  .map(([, item]) => ({
    to: item.to,
    label: item.functionLabel || item.label,
    category: item.category,
    ...(item.unavailable ? { unavailable: true } : null),
  }));

export const DEFAULT_FAVORITE_FUNCTIONS = [
  '/tree',
  '/persons',
  '/charts',
  '/search',
  '/reports',
  '/web-search',
  '/familysearch',
  '/author',
];

export function functionByRoute(route) {
  return APP_FUNCTIONS.find((item) => item.to === route) || null;
}

export function groupedFunctions(functions = APP_FUNCTIONS) {
  return functions.reduce((groups, item) => {
    if (!groups[item.category]) groups[item.category] = [];
    groups[item.category].push(item);
    return groups;
  }, {});
}
