/**
 * Fit-to-content math for the Heritage Tree canvas.
 *
 * The canvas is a plain absolutely-positioned layer whose origin sits at the
 * canvas area's top-left (`#canvas { top: var(--ht-header-h); left: 0 }`) and
 * which is moved with `translate(tx, ty) scale(scale)`. These helpers work in
 * that space: give them the person boxes and the size of the visible area
 * BELOW the toolbar and they return the view that frames the whole tree.
 *
 * Zoom bounds:
 *
 *  - MAX 1.0 — a fit never enlarges past 1:1. Person cards are fixed 192px
 *    boxes with ~14px type; blowing a two-person tree up to fill a desktop
 *    pane would render a pair of billboards.
 *  - MIN 0.25 — a very large tree stops shrinking at quarter size (cards ~48px
 *    wide: still a readable shape, panning reaches the rest) instead of
 *    dissolving into a speck. The manual zoom controls keep their own wider
 *    0.1–2 range; this only bounds what the app picks on the user's behalf.
 *
 * `insets` reserves the floating chrome that overlays the canvas — today the
 * Legend card in the bottom-end corner — so the framed tree is never laid
 * under it.
 */

export const HERITAGE_FIT_MIN_SCALE = 0.25;
export const HERITAGE_FIT_MAX_SCALE = 1;
// Breathing room between the tree and the edges of the canvas area, in px.
export const HERITAGE_FIT_PADDING = 24;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Bounding box of the laid-out person cards, in canvas coordinates.
 * Returns null for an empty tree.
 */
export function heritageContentBounds(nodes, cardWidth) {
  if (!Array.isArray(nodes) || nodes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    const x = Number(node?.x);
    const y = Number(node?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const height = Number.isFinite(Number(node?.h)) ? Number(node.h) : 90;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + cardWidth);
    maxY = Math.max(maxY, y + height);
  }
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}

/**
 * View ({ scale, tx, ty }) that centres `bounds` inside the canvas area.
 * `viewport` is the area below the toolbar; `insets` reserves overlaying
 * chrome. Returns null when nothing is measurable yet — callers must not
 * apply a fit computed against a zero-sized pane.
 */
export function computeHeritageFitView(bounds, viewport, options = {}) {
  const {
    insets = {},
    minScale = HERITAGE_FIT_MIN_SCALE,
    maxScale = HERITAGE_FIT_MAX_SCALE,
    padding = HERITAGE_FIT_PADDING,
  } = options;
  if (!bounds || !(bounds.width >= 1) || !(bounds.height >= 1)) return null;
  const viewportWidth = Number(viewport?.width) || 0;
  const viewportHeight = Number(viewport?.height) || 0;
  if (viewportWidth < 1 || viewportHeight < 1) return null;

  const horizontal = fitAxis(viewportWidth, (Number(insets.left) || 0) + padding, (Number(insets.right) || 0) + padding);
  const vertical = fitAxis(viewportHeight, (Number(insets.top) || 0) + padding, (Number(insets.bottom) || 0) + padding);

  const scale = clamp(
    Math.min(horizontal.length / bounds.width, vertical.length / bounds.height),
    Math.min(minScale, maxScale),
    maxScale
  );
  return {
    scale,
    tx: horizontal.start + (horizontal.length - bounds.width * scale) / 2 - bounds.x * scale,
    ty: vertical.start + (vertical.length - bounds.height * scale) / 2 - bounds.y * scale,
  };
}

// Usable span on one axis. Insets (chrome + padding) are scaled back
// proportionally if they would eat more than half the pane — a tall legend on
// a short window must not starve the tree of room.
function fitAxis(size, startInset, endInset) {
  const total = startInset + endInset;
  const budget = size / 2;
  const factor = total > budget && total > 0 ? budget / total : 1;
  const start = startInset * factor;
  const end = endInset * factor;
  return { start, length: Math.max(1, size - start - end) };
}
