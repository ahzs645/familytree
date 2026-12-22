export const MAC_FAMILY_GRAPH_LAYOUT = {
  // Tight rows like the native viewer — bands nearly abut (~30% band-height
  // gutter) so inter-generation connectors stay short.
  // Native contour packing yields ~104 web units row pitch for body-only rows
  // and ~126 ordinary horizontal pitch (1 native unit = 58 web; see decompile
  // notes in docs/archive/interactive-tree-parity.md). Web labels hang below figures,
  // so the row pitch keeps some headroom above the native body-only baseline.
  generationStep: 200,
  childGap: 127,
  rootCardWidth: 640,
  familyPadding: 120,
  blockGap: 90,
  branchGap: 96,
  rootParentGap: 320,
  regularModelSize: 58,
  featuredModelSize: 88,
  regularShadowWidth: 194,
  regularShadowHeight: 66,
  featuredShadowScale: 1.16,
  // Distance from node center where connector lines anchor. Kept inside the
  // figure silhouette (regularModelSize 76) and well below the band half-height
  // (~92) so drops reach the person instead of re-emerging at the band edge.
  regularConnectorRadius: 30,
  // Featured node carries a large root ring (outer torus at ROOT_CARD.w*0.38 ≈
  // 92). Attach the incoming connector at the ring's top edge so the line meets
  // the ring cleanly instead of diving deep inside the focal circle.
  featuredConnectorRadius: 96,
  // Horizontal radii are much smaller — partner lines span the gap between
  // adjacent figures and need to start near the figure's silhouette edge.
  regularHorizontalConnectorRadius: 60,
  featuredHorizontalConnectorRadius: 90,
  childBusGap: 34,
  // How far below the spouses' body centres the couple/union bar runs.
  coupleBarDrop: 30,
  parentBridgeGap: 28,
  familyRouteSplitGap: 260,
  maxFamilyHorizontalSpan: 820,
  maxParentBridgeSpan: 600,
};

/**
 * The name under each figure, in scene units. Labels stand upright facing the
 * camera, so these are also proportional to their size on screen: at the
 * opening zoom (LEGIBLE_ZOOM) a name is about 13px high.
 *
 * `minScale` stops a label from shrinking along with a minified figure; people
 * are still told apart by the size of the figure, but every name can be read.
 */
export const PERSON_LABEL = {
  width: 120,
  nameSize: 16,
  nameLine: 18,
  maxNameLines: 2,
  detailSize: 12,
  detailLine: 14,
  top: 16,
  minScale: 0.84,
};

/** Siblings are drawn smaller than the people the lineage runs through. */
export const COLLATERAL_SCALE = 0.7;

/** Zoom at which names are comfortable to read; the opening view never goes below it. */
export const LEGIBLE_ZOOM = 0.86;

/** Strip along the top edge of a band that holds the generation's name. */
export const BAND_LABEL_STRIP = 24;

export function personLabelScale(scale = 1) {
  return Math.max(PERSON_LABEL.minScale, Math.min(1, scale));
}

export function personLabelHeight({ scale = 1, detailRows = 1 } = {}) {
  return (PERSON_LABEL.maxNameLines * PERSON_LABEL.nameLine + detailRows * PERSON_LABEL.detailLine + 4)
    * personLabelScale(scale);
}

export function macBandSplitGap(generation) {
  if (generation >= 0) return Infinity;
  if (generation === -1) return 980;
  if (generation === -2) return 760;
  if (generation === -3) return 560;
  return 520;
}
