// @ts-check

/**
 * Geometry for windowed (virtualized) sectioned lists.
 *
 * This module is deliberately pure and DOM-free: given section row heights, a
 * scroll offset and a viewport height it answers "which rows must be in the
 * DOM, and how much empty space goes before and after them". Keeping it
 * separate from React is what makes the windowing logic testable without a
 * layout engine — jsdom has none, so a hook-only implementation would only ever
 * be exercised through mocks.
 *
 * Layout model
 * ------------
 * A list is a sequence of sections; each section is an optional sticky group
 * header followed by its rows. Rows are NOT absolutely positioned: skipped runs
 * are represented as `gap` blocks (plain spacer divs) so every rendered node
 * stays in normal flow. That is the property that keeps `position: sticky`
 * group headers working — a transform/absolute layout (what most virtualization
 * libraries emit) takes rows out of flow and sticky headers stop sticking.
 *
 * A section that does not intersect the window is not rendered at all; the
 * caller emits a single spacer of `height` in its place. That is also the
 * correct behaviour for its sticky header: a section entirely off-screen has no
 * header to pin.
 */

/**
 * @typedef {Object} SectionInput
 * @property {string} key
 * @property {number} headerHeight height of the sticky group header, 0 when the list is ungrouped
 * @property {number[]} rowHeights one entry per row; a collapsed group passes []
 */

/**
 * @typedef {Object} SectionLayout
 * @property {string} key
 * @property {number} index
 * @property {number} top absolute offset of the section within the scroller
 * @property {number} headerHeight
 * @property {number} rowsTop absolute offset of the first row (top + headerHeight)
 * @property {number[]} rowOffsets row offsets relative to `rowsTop`
 * @property {number[]} rowHeights
 * @property {number} rowsHeight
 * @property {number} height headerHeight + rowsHeight
 */

/**
 * @typedef {Object} ListLayout
 * @property {SectionLayout[]} sections
 * @property {number} totalHeight
 * @property {number} rowCount
 */

/**
 * @typedef {{ type: 'gap', height: number } | { type: 'row', index: number, top: number, height: number }} SectionBlock
 */

/**
 * @typedef {Object} SectionSlice
 * @property {string} key
 * @property {number} index
 * @property {boolean} rendered false when the whole section collapses to one spacer
 * @property {number} height
 * @property {SectionBlock[]} blocks
 * @property {number} firstRow index of the first rendered row, -1 when none
 * @property {number} lastRow index of the last rendered row, -1 when none
 */

/**
 * @typedef {Object} ListSlice
 * @property {SectionSlice[]} sections
 * @property {number} renderedRowCount
 * @property {number} rowCount
 * @property {number} totalHeight
 */

/**
 * @param {SectionInput[]} sections
 * @returns {ListLayout}
 */
export function buildListLayout(sections) {
  /** @type {SectionLayout[]} */
  const out = [];
  let top = 0;
  let rowCount = 0;
  for (let index = 0; index < sections.length; index += 1) {
    const section = sections[index];
    const headerHeight = Math.max(0, section.headerHeight || 0);
    const heights = section.rowHeights || [];
    /** @type {number[]} */
    const rowOffsets = new Array(heights.length);
    let cursor = 0;
    for (let i = 0; i < heights.length; i += 1) {
      rowOffsets[i] = cursor;
      cursor += Math.max(0, heights[i]);
    }
    out.push({
      key: section.key,
      index,
      top,
      headerHeight,
      rowsTop: top + headerHeight,
      rowOffsets,
      rowHeights: heights,
      rowsHeight: cursor,
      height: headerHeight + cursor,
    });
    top += headerHeight + cursor;
    rowCount += heights.length;
  }
  return { sections: out, totalHeight: top, rowCount };
}

/**
 * Largest index whose offset is <= value, or -1.
 * @param {number[]} offsets
 * @param {number} value
 */
function lastIndexAtOrBefore(offsets, value) {
  let lo = 0;
  let hi = offsets.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid] <= value) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * Largest index whose offset is strictly < value, or -1.
 * @param {number[]} offsets
 * @param {number} value
 */
function lastIndexStrictlyBefore(offsets, value) {
  let lo = 0;
  let hi = offsets.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid] < value) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

/**
 * @param {SectionLayout} section
 * @param {number[]} indices ascending, de-duplicated, in range
 * @returns {SectionBlock[]}
 */
function blocksFor(section, indices) {
  /** @type {SectionBlock[]} */
  const blocks = [];
  let cursor = 0;
  for (const i of indices) {
    const offset = section.rowOffsets[i];
    if (offset > cursor) blocks.push({ type: 'gap', height: offset - cursor });
    const height = Math.max(0, section.rowHeights[i]);
    blocks.push({ type: 'row', index: i, top: offset, height });
    cursor = offset + height;
  }
  if (section.rowsHeight > cursor) blocks.push({ type: 'gap', height: section.rowsHeight - cursor });
  return blocks;
}

/**
 * Decide what to render for a given scroll position.
 *
 * `pinned` forces rows into the DOM regardless of where the window is. It is
 * how a focused row survives being scrolled away: the row keeps its real
 * layout position (gaps account for everything skipped around it), so it is
 * simply off-screen rather than unmounted, and focus is never destroyed.
 *
 * @param {ListLayout} layout
 * @param {Object} [options]
 * @param {number} [options.scrollTop]
 * @param {number} [options.viewportHeight]
 * @param {number} [options.overscan] extra pixels rendered above and below the viewport
 * @param {Array<[number, number]>} [options.pinned] `[sectionIndex, rowIndex]` pairs
 * @param {boolean} [options.renderAll] bypass windowing entirely
 * @param {boolean} [options.renderNone] spacers only — the probe render used
 *   before the scroller's height is known, so a long list never builds every
 *   row once just to throw it away
 * @returns {ListSlice}
 */
export function sliceListLayout(layout, options = {}) {
  const {
    scrollTop = 0,
    viewportHeight = 0,
    overscan = 240,
    pinned = [],
    renderAll = false,
    renderNone = false,
  } = options;

  if (renderNone) {
    return {
      sections: layout.sections.map((section) => ({
        key: section.key,
        index: section.index,
        rendered: false,
        height: section.height,
        blocks: [],
        firstRow: -1,
        lastRow: -1,
      })),
      renderedRowCount: 0,
      rowCount: layout.rowCount,
      totalHeight: layout.totalHeight,
    };
  }

  /** @type {Map<number, Set<number>>} */
  const pinnedBySection = new Map();
  for (const pair of pinned) {
    if (!pair) continue;
    const [sectionIndex, rowIndex] = pair;
    const section = layout.sections[sectionIndex];
    if (!section || rowIndex < 0 || rowIndex >= section.rowHeights.length) continue;
    let set = pinnedBySection.get(sectionIndex);
    if (!set) {
      set = new Set();
      pinnedBySection.set(sectionIndex, set);
    }
    set.add(rowIndex);
  }

  const windowTop = scrollTop - overscan;
  const windowBottom = scrollTop + viewportHeight + overscan;

  /** @type {SectionSlice[]} */
  const sections = [];
  let renderedRowCount = 0;

  for (const section of layout.sections) {
    const forced = pinnedBySection.get(section.index);
    const intersects = renderAll
      || (section.top < windowBottom && section.top + section.height > windowTop);

    if (!intersects && !forced) {
      sections.push({
        key: section.key,
        index: section.index,
        rendered: false,
        height: section.height,
        blocks: [],
        firstRow: -1,
        lastRow: -1,
      });
      continue;
    }

    /** @type {Set<number>} */
    const indices = new Set(forced || []);
    if (renderAll) {
      for (let i = 0; i < section.rowHeights.length; i += 1) indices.add(i);
    } else if (intersects && section.rowHeights.length) {
      const relTop = windowTop - section.rowsTop;
      const relBottom = windowBottom - section.rowsTop;
      if (relBottom > 0 && relTop < section.rowsHeight) {
        const first = Math.max(0, lastIndexAtOrBefore(section.rowOffsets, relTop));
        const last = lastIndexStrictlyBefore(section.rowOffsets, relBottom);
        for (let i = first; i <= last; i += 1) indices.add(i);
      }
    }

    const ordered = [...indices].sort((a, b) => a - b);
    renderedRowCount += ordered.length;
    sections.push({
      key: section.key,
      index: section.index,
      rendered: true,
      height: section.height,
      blocks: blocksFor(section, ordered),
      firstRow: ordered.length ? ordered[0] : -1,
      lastRow: ordered.length ? ordered[ordered.length - 1] : -1,
    });
  }

  return {
    sections,
    renderedRowCount,
    rowCount: layout.rowCount,
    totalHeight: layout.totalHeight,
  };
}

/**
 * Absolute offset of a row within the scroller, or null when out of range.
 * @param {ListLayout} layout
 * @param {number} sectionIndex
 * @param {number} rowIndex
 */
export function rowOffsetTop(layout, sectionIndex, rowIndex) {
  const section = layout.sections[sectionIndex];
  if (!section || rowIndex < 0 || rowIndex >= section.rowOffsets.length) return null;
  return section.rowsTop + section.rowOffsets[rowIndex];
}

/**
 * Scroll offset that reveals a row, or null when it is already fully visible.
 *
 * `stickyHeaderHeight` is subtracted from the top of the viewport because the
 * group header is pinned there and would otherwise cover the row we just
 * "revealed".
 *
 * @param {ListLayout} layout
 * @param {number} sectionIndex
 * @param {number} rowIndex
 * @param {Object} options
 * @param {number} options.scrollTop
 * @param {number} options.viewportHeight
 * @param {number} [options.stickyHeaderHeight]
 * @returns {number | null}
 */
export function scrollTopToReveal(layout, sectionIndex, rowIndex, options) {
  const { scrollTop, viewportHeight, stickyHeaderHeight = 0 } = options;
  if (!(viewportHeight > 0)) return null;
  const section = layout.sections[sectionIndex];
  const top = rowOffsetTop(layout, sectionIndex, rowIndex);
  if (top == null || !section) return null;
  const height = Math.max(0, section.rowHeights[rowIndex]);
  const bottom = top + height;
  const maxScroll = Math.max(0, layout.totalHeight - viewportHeight);

  /** @param {number} value */
  const clamp = (value) => Math.max(0, Math.min(maxScroll, Math.round(value)));

  if (top - stickyHeaderHeight < scrollTop) {
    const next = clamp(top - stickyHeaderHeight);
    return next === scrollTop ? null : next;
  }
  if (bottom > scrollTop + viewportHeight) {
    const next = clamp(bottom - viewportHeight);
    return next === scrollTop ? null : next;
  }
  return null;
}
