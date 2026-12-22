/**
 * Fit-to-content math for the pan/zoom chart canvas (ChartCanvas).
 *
 * Kept separate from the component so the scale decision is unit-testable —
 * the rendering is not, but "what zoom should this content get in this pane"
 * is the part that was wrong.
 *
 * Zoom bounds for an AUTOMATIC fit (mount, data change, pane resize, Reset):
 *
 *  - MAX 1.0 — a fit never enlarges content past the size the chart was drawn
 *    at. Chart type sizes are absolute SVG px, so scaling up scales the text
 *    up with it: a one-generation fan is a ~180px disc, and fitting it to a
 *    desktop pane at the old 4x cap produced a 700px circle with the name set
 *    at ~48px — wider than a 390px phone viewport, with the label clipped at
 *    both edges. Content smaller than the pane is simply centred at 1:1.
 *
 *  - MIN 0.25 — a very large tree stops shrinking at quarter size rather than
 *    fitting to an unreadable speck (a 10k-px-wide descendant chart in a
 *    1,200px pane would otherwise land near 0.1, i.e. 1px type). Past that
 *    point the content overflows the pane and is reached by panning, which is
 *    the honest trade: legible-and-pannable beats complete-and-unreadable.
 *
 * The manual +/- controls keep their own wider range (the `minZoom`/`maxZoom`
 * props) — this only bounds what the app chooses on the user's behalf.
 */

export const CHART_FIT_MAX_SCALE = 1;
export const CHART_FIT_MIN_SCALE = 0.25;
// Leave a margin around the content so nothing touches the pane edge.
export const CHART_FIT_PADDING = 0.92;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Scale that fits `content` ({ width, height }) inside `viewport`
 * ({ width, height }), clamped to the automatic-fit bounds.
 * Returns null when either box is not measurable yet (a zero-sized container
 * before layout, or an empty chart) — callers must not fit on a null.
 */
export function computeFitScale(content, viewport, options = {}) {
  const {
    minScale = CHART_FIT_MIN_SCALE,
    maxScale = CHART_FIT_MAX_SCALE,
    padding = CHART_FIT_PADDING,
  } = options;
  const contentWidth = Number(content?.width) || 0;
  const contentHeight = Number(content?.height) || 0;
  const viewportWidth = Number(viewport?.width) || 0;
  const viewportHeight = Number(viewport?.height) || 0;
  if (contentWidth < 1 || contentHeight < 1) return null;
  if (viewportWidth < 1 || viewportHeight < 1) return null;
  const raw = Math.min(viewportWidth / contentWidth, viewportHeight / contentHeight) * padding;
  return clamp(raw, Math.min(minScale, maxScale), maxScale);
}

/**
 * Full view transform ({ x, y, k }) that centres `content` (an SVG bbox with
 * x/y/width/height) inside `viewport`. Null when nothing is measurable.
 */
export function computeFitView(content, viewport, options = {}) {
  const k = computeFitScale(content, viewport, options);
  if (k === null) return null;
  const x = (viewport.width - content.width * k) / 2 - content.x * k;
  const y = (viewport.height - content.height * k) / 2 - content.y * k;
  return { x, y, k };
}

/** Below this automatic scale names cannot be read; start on one person instead. */
export const CHART_READABLE_SCALE = 0.45;
const CHART_FOCUS_SCALE = 0.7;

/**
 * The first view of a chart too large to read whole: `focus` (the box of the
 * person it is about) at a readable size, as central as it can be without
 * leaving an empty margin on one side. Null when the chart fits readably.
 */
export function computeFocusView(content, focus, viewport) {
  const fit = computeFitScale(content, viewport, { minScale: 0 });
  if (fit === null || fit >= CHART_READABLE_SCALE || !focus) return null;
  const k = CHART_FOCUS_SCALE;
  const along = (contentStart, contentSize, focusMiddle, pane) => {
    const margin = pane * (1 - CHART_FIT_PADDING) / 2;
    if (contentSize * k <= pane - 2 * margin) return (pane - contentSize * k) / 2 - contentStart * k;
    const centred = pane / 2 - focusMiddle * k;
    return clamp(centred, pane - margin - (contentStart + contentSize) * k, margin - contentStart * k);
  };
  return {
    k,
    x: along(content.x, content.width, focus.x + focus.width / 2, viewport.width),
    y: along(content.y, content.height, focus.y + focus.height / 2, viewport.height),
  };
}

/**
 * Stable signature of "what is drawn, in what pane". The canvas refits when
 * this changes (new person, new chart type, resized pane) and ignores every
 * other re-render — so a user's manual pan/zoom is never stolen back.
 */
export function fitSignature(content, viewport) {
  if (!content || !viewport) return null;
  return [
    Math.round(content.x),
    Math.round(content.y),
    Math.round(content.width),
    Math.round(content.height),
    Math.round(viewport.width),
    Math.round(viewport.height),
  ].join(':');
}
