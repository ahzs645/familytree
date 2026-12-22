/**
 * Every chart the app can draw: how the gallery groups them, and which
 * controls each one needs. Names are `charts.chartType.<id>`, one-line
 * descriptions `charts.about.<id>`.
 *
 *   generations  which depths can be set, as [state key, label key, min, max]
 *   needsSecond  asks for a second person
 *   compact      can leave out the empty places of unrecorded ancestors
 *   branch       can follow one side of the family only
 */
const ANCESTORS = ['generations', 'ancestorGenerations', 2, 8];
const DESCENDANTS = ['descendantGenerations', 'descendantGenerations', 1, 8];

export const CHART_GROUPS = ['ancestors', 'descendants', 'both', 'relationships', 'time', 'other'];

export const CHART_TYPES = [
  { id: 'ancestor', group: 'ancestors', generations: [ANCESTORS], compact: true, branch: true },
  { id: 'fan', group: 'ancestors', generations: [['generations', 'generationsLabel', 2, 8]], branch: true },
  { id: 'circular', group: 'ancestors', generations: [ANCESTORS], compact: true, branch: true },
  {
    id: 'double-ancestor',
    group: 'ancestors',
    needsSecond: true,
    compact: true,
    generations: [['doubleAncestorLeftGens', 'firstPersonGenerations', 1, 8], ['doubleAncestorRightGens', 'secondPersonGenerations', 1, 8]],
  },
  { id: 'square-tree', group: 'ancestors', generations: [ANCESTORS], branch: true },
  { id: 'fractal-tree', group: 'ancestors', generations: [ANCESTORS], branch: true },
  { id: 'fractal-h-tree', group: 'ancestors', generations: [ANCESTORS], branch: true },

  { id: 'descendant', group: 'descendants', generations: [DESCENDANTS] },
  { id: 'radial-descendant', group: 'descendants', generations: [DESCENDANTS] },

  {
    id: 'hourglass',
    group: 'both',
    compact: true,
    generations: [['hourglassAncestorGens', 'ancestorGenerations', 1, 8], ['hourglassDescendantGens', 'descendantGenerations', 1, 8]],
  },
  { id: 'symmetrical', group: 'both', generations: [ANCESTORS, DESCENDANTS], compact: true },
  { id: 'family-chart', group: 'both', generations: [ANCESTORS, DESCENDANTS] },
  { id: 'tree', group: 'both', generations: [] },
  { id: 'virtual', group: 'both', generations: [['generations', 'generationsLabel', 2, 8]] },

  { id: 'relationship', group: 'relationships', generations: [], needsSecond: true },
  { id: 'genogram', group: 'relationships', generations: [DESCENDANTS] },
  { id: 'sociogram', group: 'relationships', generations: [] },

  { id: 'timeline', group: 'time', generations: [] },
  { id: 'lifespan', group: 'time', generations: [DESCENDANTS] },

  { id: 'statistics', group: 'other', generations: [], everyone: true },
  { id: 'distribution', group: 'other', generations: [], everyone: true },
];

const BY_ID = new Map(CHART_TYPES.map((type) => [type.id, type]));

/** The entry for `id`; an unknown id (an old link) is the ancestor chart. */
export function chartTypeInfo(id) {
  return BY_ID.get(id) || BY_ID.get('ancestor');
}

/**
 * Does this address name a chart to open? Without one, /charts shows the
 * gallery. `person` alone does not: it only says who the chart will be about.
 */
export function opensChart(searchParams) {
  return ['type', 'document', 'template', 'imported'].some((key) => searchParams.get(key));
}

/**
 * Does the chart grow from the right? New charts follow the language. A saved
 * chart keeps the direction it was drawn in, because text and pictures were
 * placed on it.
 */
export function mirrorsChart(ancestorConfig, localization) {
  if (ancestorConfig.direction) return ancestorConfig.direction === 'rtl';
  return Boolean(ancestorConfig.compact) && localization.direction === 'rtl';
}

const LAST_USED_KEY = 'cloudtreeweb:charts:lastUsed';

export function readLastChartType() {
  try {
    const id = window.localStorage.getItem(LAST_USED_KEY);
    return BY_ID.has(id) ? id : null;
  } catch {
    return null;
  }
}

export function rememberChartType(id) {
  try {
    if (BY_ID.has(id)) window.localStorage.setItem(LAST_USED_KEY, id);
  } catch {
    // Remembering is optional.
  }
}
