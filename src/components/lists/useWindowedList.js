import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { buildListLayout, scrollTopToReveal, sliceListLayout } from './listWindow.js';

/**
 * Below this many rows a list renders every row, exactly as it did before
 * windowing existed. /labels, /todos, /sources and friends usually sit here, so
 * they keep byte-for-byte the same DOM and none of the measurement machinery
 * ever runs. Above it the win is real: /persons is 836 rows on the reference
 * tree and grows monotonically.
 */
export const WINDOWING_MIN_ROWS = 80;

/**
 * Fallback row height, used only for rows that have never been on screen.
 *
 * Derived from the Tailwind scale rather than guessed: a row is `py-2`
 * (8px + 8px) around a `text-sm` line box (line-height 1.25rem = 20px) = 36px,
 * and coarse pointers add `min-h-11` (2.75rem = 44px). Rows with secondary
 * lines (lifespan, patrilineal tail, record id, markers) are taller — which is
 * why this is a *seed*, not an assumption: every row that renders is measured
 * with offsetHeight, and unmeasured rows fall back to the running average of
 * the rows measured so far. Erring small is deliberate; a too-small estimate
 * over-renders for one frame, a too-large one leaves a gap.
 */
export const ESTIMATED_ROW_HEIGHT = 36;
export const ESTIMATED_ROW_HEIGHT_COARSE = 44;

/** `px-3 py-1.5 text-xs` sticky group header: 6 + 16 + 6. Measured at runtime. */
export const ESTIMATED_HEADER_HEIGHT = 28;

const EMPTY_MEASURED = { rows: new Map(), sum: 0, count: 0, header: null };

/**
 * Windowing for the sectioned list surfaces (`PersonList`, `MasterDetailList`).
 *
 * Returns a render plan of spacer/row blocks per section plus the handful of
 * behaviours that naive windowing breaks: a roving tab stop that is always in
 * the DOM, focus that survives scrolling, arrow-key navigation that can reach
 * rows outside the window, and scroll-into-view for the active row.
 *
 * @param {Object} options
 * @param {{ key: string, rowIds: string[] }[]} options.sections
 *   Sections in render order. A collapsed group passes `rowIds: []` so its
 *   header still occupies space. Must be referentially stable across renders
 *   (memoize it) or the layout is rebuilt every frame.
 * @param {boolean} [options.hasHeaders] whether sticky group headers are rendered
 * @param {string | null} [options.activeId] row revealed when it changes
 * @param {number} [options.estimateRowHeight]
 * @param {number} [options.overscan]
 * @param {number} [options.minRows]
 */
export function useWindowedList({
  sections,
  hasHeaders = false,
  activeId = null,
  estimateRowHeight = ESTIMATED_ROW_HEIGHT,
  overscan = 320,
  minRows = WINDOWING_MIN_ROWS,
}) {
  const [scrollEl, setScrollEl] = useState(/** @type {HTMLElement | null} */(null));
  const [scrollTop, setScrollTop] = useState(0);
  // null means "not measured yet" — distinct from 0, which means "measured and
  // the scroller has no layout box" (jsdom, a hidden pane, print).
  const [viewportHeight, setViewportHeight] = useState(/** @type {number | null} */(null));
  // Width feeds nothing in the geometry; it is tracked purely so that resizing
  // the pane re-renders, which re-runs the measure pass below. Rows re-wrap at a
  // new width, and cached heights taken at the old one would leave the spacers
  // slightly wrong until every row happened to scroll back through the window.
  const [, setViewportWidth] = useState(0);
  const [measured, setMeasured] = useState(EMPTY_MEASURED);
  const [focusedId, setFocusedId] = useState(/** @type {string | null} */(null));

  const scrollElRef = useRef(/** @type {HTMLElement | null} */(null));
  const rowEls = useRef(/** @type {Map<string, HTMLElement>} */(new Map()));
  const rowRefCache = useRef(/** @type {Map<string, (el: HTMLElement | null) => void>} */(new Map()));
  const headerEl = useRef(/** @type {HTMLElement | null} */(null));
  const pendingFocus = useRef(/** @type {string | null} */(null));
  const revealedId = useRef(/** @type {string | null} */(null));
  // The row a reveal is still homing in on; null once it is on screen at its
  // measured position, or once the user scrolls for themselves.
  const settlingId = useRef(/** @type {string | null} */(null));

  const scrollRef = useCallback((el) => {
    scrollElRef.current = el;
    setScrollEl(el);
  }, []);

  const headerRef = useCallback((el) => {
    // One header is enough: they are all the same component with the same
    // classes, so the first one on screen sizes the rest.
    if (el) headerEl.current = el;
  }, []);

  const rowRef = useCallback((id) => {
    let fn = rowRefCache.current.get(id);
    if (!fn) {
      fn = (el) => {
        if (el) rowEls.current.set(id, el);
        else rowEls.current.delete(id);
      };
      rowRefCache.current.set(id, fn);
    }
    return fn;
  }, []);

  const orderedRowIds = useMemo(() => sections.flatMap((section) => section.rowIds), [sections]);
  const positions = useMemo(() => {
    /** @type {Map<string, [number, number]>} */
    const map = new Map();
    sections.forEach((section, sectionIndex) => {
      section.rowIds.forEach((id, rowIndex) => {
        if (!map.has(id)) map.set(id, [sectionIndex, rowIndex]);
      });
    });
    return map;
  }, [sections]);

  const rowCount = orderedRowIds.length;
  const headerHeight = hasHeaders ? (measured.header ?? ESTIMATED_HEADER_HEIGHT) : 0;
  const averageRowHeight = measured.count ? measured.sum / measured.count : estimateRowHeight;

  const layout = useMemo(() => buildListLayout(sections.map((section) => ({
    key: section.key,
    headerHeight,
    rowHeights: section.rowIds.map((id) => measured.rows.get(id) ?? averageRowHeight),
  }))), [sections, headerHeight, measured, averageRowHeight]);

  // Short lists never window: identical DOM to before, no measurement, no risk
  // for the many small callers of MasterDetailList.
  const short = rowCount <= minRows;
  // One commit's worth of spacers while the scroller's height is unknown. It is
  // never painted (the geometry read is a layout effect, which resolves it
  // before paint) and it is what stops an 836-row list from building every row
  // once at mount just to unmount it.
  const probing = !short && viewportHeight === null;
  // Once measured, a scroller with no layout box (jsdom, hidden pane, print)
  // falls back to rendering everything rather than showing a blank list.
  const renderAll = !probing && (short || !(viewportHeight > 0));

  // The roving tab stop must exist in the DOM or a keyboard user cannot enter
  // the list at all, and the focused row must exist or focus is destroyed
  // mid-scroll. Pinning renders them at their real layout position, so they are
  // simply off-screen rather than unmounted.
  const pinned = useMemo(() => {
    if (renderAll || probing) return [];
    /** @type {Array<[number, number]>} */
    const out = [];
    for (const id of [focusedId, activeId, orderedRowIds[0]]) {
      if (!id) continue;
      const pos = positions.get(id);
      if (pos) out.push(pos);
    }
    return out;
    // `probing` belongs here: without it the empty list computed while the
    // scroller was unmeasured outlived the measurement, so no row carried the
    // tab stop and Tab skipped the list.
  }, [renderAll, probing, focusedId, activeId, orderedRowIds, positions]);

  const slice = useMemo(() => sliceListLayout(layout, {
    scrollTop,
    viewportHeight: viewportHeight ?? 0,
    overscan,
    pinned,
    renderAll,
    renderNone: probing,
  }), [layout, scrollTop, viewportHeight, overscan, pinned, renderAll, probing]);

  // Track the scroller's geometry. A layout effect, not a passive one, so the
  // probe render above is resolved before the browser paints. ResizeObserver is
  // absent in jsdom and in older Safari, hence the window-resize fallback.
  useLayoutEffect(() => {
    const el = scrollEl;
    if (!el) return undefined;
    const read = () => {
      setScrollTop((current) => (Math.abs(current - el.scrollTop) >= 1 ? el.scrollTop : current));
      setViewportHeight((current) => (current == null || Math.abs(current - el.clientHeight) >= 1 ? el.clientHeight : current));
      setViewportWidth((current) => (Math.abs(current - el.clientWidth) >= 1 ? el.clientWidth : current));
    };
    read();
    el.addEventListener('scroll', read, { passive: true });
    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(read);
      observer.observe(el);
    } else {
      window.addEventListener('resize', read);
    }
    return () => {
      el.removeEventListener('scroll', read);
      if (observer) observer.disconnect();
      else window.removeEventListener('resize', read);
    };
  }, [scrollEl]);

  // Measure whatever is on screen. Runs after every render; the height map only
  // grows when a value actually changes, so it converges in one extra pass
  // instead of looping.
  useLayoutEffect(() => {
    if (rowCount <= minRows) return;
    /** @type {typeof measured | null} */
    let next = null;
    const ensure = () => {
      if (!next) next = { rows: new Map(measured.rows), sum: measured.sum, count: measured.count, header: measured.header };
      return next;
    };
    for (const [id, el] of rowEls.current) {
      if (!el || !el.isConnected) continue;
      const height = el.offsetHeight;
      // jsdom and hidden panes report 0; keeping the estimate beats collapsing
      // every row to nothing.
      if (!height) continue;
      const known = measured.rows.get(id);
      if (known != null && Math.abs(known - height) < 1) continue;
      const draft = ensure();
      if (known != null) draft.sum -= known;
      else draft.count += 1;
      draft.sum += height;
      draft.rows.set(id, height);
    }
    if (hasHeaders && headerEl.current?.isConnected) {
      const height = headerEl.current.offsetHeight;
      if (height && (measured.header == null || Math.abs(measured.header - height) >= 1)) {
        ensure().header = height;
      }
    }
    if (next) setMeasured(next);
  });

  const scrollRowIntoView = useCallback((id) => {
    const el = scrollElRef.current;
    const pos = positions.get(id);
    if (!el || !pos) return false;
    const next = scrollTopToReveal(layout, pos[0], pos[1], {
      scrollTop: el.scrollTop,
      viewportHeight: el.clientHeight,
      stickyHeaderHeight: headerHeight,
    });
    if (next == null) return false;
    el.scrollTop = next;
    return true;
  }, [layout, positions, headerHeight]);

  const scrollToTop = useCallback(() => {
    const el = scrollElRef.current;
    if (el) el.scrollTop = 0;
  }, []);

  // A route that selects a person expects the list to reveal it. Only fires
  // when the active row changes, so it never fights a scrolling user.
  //
  // One scroll is not enough: the first one aims with estimated row heights,
  // and on a long list of tall rows that lands thousands of pixels short. The
  // rows it lands on are then measured, the layout moves, and this effect runs
  // again (scrollRowIntoView changes with the layout) until the row is on
  // screen at its measured position.
  useEffect(() => {
    if (!activeId || !(viewportHeight != null && viewportHeight > 0)) return;
    if (revealedId.current !== activeId) {
      revealedId.current = activeId;
      settlingId.current = activeId;
    }
    if (settlingId.current !== activeId) return;
    const moved = scrollRowIntoView(activeId);
    if (!moved && (short || measured.rows.has(activeId))) settlingId.current = null;
  }, [activeId, viewportHeight, scrollRowIntoView, short, measured]);

  // The user scrolling, pressing or typing in the list ends the homing: from
  // then on the position is theirs.
  useEffect(() => {
    const el = scrollEl;
    if (!el) return undefined;
    const stop = () => { settlingId.current = null; };
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    events.forEach((type) => el.addEventListener(type, stop, { passive: true }));
    return () => events.forEach((type) => el.removeEventListener(type, stop));
  }, [scrollEl]);

  // Focus a row that arrow-key navigation asked for once it has mounted. It
  // always mounts, because `focusedId` pins it into the slice.
  useLayoutEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    const el = rowEls.current.get(id);
    if (!el) return;
    pendingFocus.current = null;
    if (document.activeElement !== el) el.focus();
  });

  const focusRow = useCallback((id) => {
    if (!id) return;
    setFocusedId(id);
    pendingFocus.current = id;
    scrollRowIntoView(id);
    const el = rowEls.current.get(id);
    if (el) {
      pendingFocus.current = null;
      el.focus();
    }
  }, [scrollRowIntoView]);

  /**
   * Arrow/Home/End navigation. Tab cannot reach rows outside the window, and a
   * list of 836 tab stops was never usable anyway, so the rows use a roving tab
   * index and this moves between them.
   * @returns {boolean} whether the key was consumed
   */
  const onRowKeyDown = useCallback((id, event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return false;
    const index = orderedRowIds.indexOf(id);
    if (index < 0) return false;
    let target = -1;
    if (event.key === 'ArrowDown') target = Math.min(orderedRowIds.length - 1, index + 1);
    else if (event.key === 'ArrowUp') target = Math.max(0, index - 1);
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = orderedRowIds.length - 1;
    else return false;
    event.preventDefault();
    focusRow(orderedRowIds[target]);
    return true;
  }, [orderedRowIds, focusRow]);

  const tabStopId = (focusedId && positions.has(focusedId) ? focusedId : null)
    ?? (activeId && positions.has(activeId) ? activeId : null)
    ?? orderedRowIds[0]
    ?? null;

  const onRowFocus = useCallback((id) => {
    setFocusedId((current) => (current === id ? current : id));
  }, []);

  return {
    scrollRef,
    headerRef,
    rowRef,
    slice,
    layout,
    rowCount,
    renderedRowCount: slice.renderedRowCount,
    windowed: !renderAll,
    orderedRowIds,
    focusedId,
    tabStopId,
    rowTabIndex: (id) => (id === tabStopId ? 0 : -1),
    onRowFocus,
    onRowKeyDown,
    focusRow,
    scrollRowIntoView,
    scrollToTop,
  };
}

export default useWindowedList;
