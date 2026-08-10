/**
 * When a chart has nothing to draw at all.
 *
 * Pure predicates, kept out of ChartsApp so the boundary case that matters —
 * "no ancestors anywhere" versus "some ancestors, some empty slots" — is
 * testable without mounting the chart stage.
 */

/**
 * Chart types whose entire content is the proband's ancestry. Types that also
 * draw descendants or partners (hourglass, tree, family-chart, genogram…) are
 * deliberately absent: they still have something to show for a person with no
 * ancestors.
 */
export const ANCESTOR_ONLY_CHART_TYPES = new Set([
  'ancestor',
  'fan',
  'circular',
  'fractal-tree',
  'fractal-h-tree',
  'square-tree',
]);

/**
 * True only when the selected chart is a pure pedigree AND the loaded tree has
 * no parent on either side, i.e. there is no ancestor anywhere to plot. The
 * ancestor layouts fill every one of their 2^N slots regardless, so without
 * this the chart of a person with no recorded parents was ~30 identical "No
 * name recorded" boxes four generations deep.
 *
 * A tree with even one recorded parent is NOT empty and renders normally,
 * blank slots included — an empty slot next to a filled one is information.
 *
 * @param {string} chartType          selected chart type id
 * @param {object|null} ancestorTree  result of buildAncestorTree (null while loading)
 * @param {object} [fanConfig]        the Fan chart draws descendants in one mode
 */
export function isAncestorChartEmpty(chartType, ancestorTree, fanConfig = {}) {
  if (!ANCESTOR_ONLY_CHART_TYPES.has(chartType)) return false;
  if (chartType === 'fan' && fanConfig?.mode === 'descendant') return false;
  // No tree yet means "still loading", not "empty".
  if (!ancestorTree) return false;
  return !ancestorTree.father && !ancestorTree.mother;
}
