import { describe, expect, it } from 'vitest';
import { buildListLayout, rowOffsetTop, scrollTopToReveal, sliceListLayout } from './listWindow.js';

const HEADER = 28;
const ROW = 40;

/** Three groups — 5, 10 and 3 rows — with sticky headers, all rows 40px. */
function fixture() {
  return buildListLayout([
    { key: 'A', headerHeight: HEADER, rowHeights: Array(5).fill(ROW) },
    { key: 'B', headerHeight: HEADER, rowHeights: Array(10).fill(ROW) },
    { key: 'C', headerHeight: HEADER, rowHeights: Array(3).fill(ROW) },
  ]);
}

/** Row indices actually rendered, per section. */
function rendered(slice) {
  return slice.sections.map((section) => (
    section.rendered ? section.blocks.filter((b) => b.type === 'row').map((b) => b.index) : null
  ));
}

/** Total height of everything a section emits — spacers plus rows. */
function emittedHeight(sectionSlice, headerHeight) {
  if (!sectionSlice.rendered) return sectionSlice.height;
  return sectionSlice.blocks.reduce((sum, b) => sum + b.height, headerHeight);
}

describe('buildListLayout', () => {
  it('stacks sections and counts rows', () => {
    const layout = fixture();
    expect(layout.rowCount).toBe(18);
    expect(layout.totalHeight).toBe(3 * HEADER + 18 * ROW);
    expect(layout.sections.map((s) => s.top)).toEqual([0, HEADER + 5 * ROW, 2 * HEADER + 15 * ROW]);
    expect(layout.sections[1].rowsTop).toBe(HEADER + 5 * ROW + HEADER);
  });

  it('handles variable row heights', () => {
    const layout = buildListLayout([{ key: 'A', headerHeight: 0, rowHeights: [36, 52, 44, 36] }]);
    expect(layout.sections[0].rowOffsets).toEqual([0, 36, 88, 132]);
    expect(layout.totalHeight).toBe(168);
  });

  it('gives a collapsed group its header and nothing else', () => {
    const layout = buildListLayout([
      { key: 'A', headerHeight: HEADER, rowHeights: [] },
      { key: 'B', headerHeight: HEADER, rowHeights: [ROW, ROW] },
    ]);
    expect(layout.sections[0].height).toBe(HEADER);
    expect(layout.sections[1].top).toBe(HEADER);
  });
});

describe('sliceListLayout', () => {
  it('renders only the sections and rows the viewport touches', () => {
    const slice = sliceListLayout(fixture(), { scrollTop: 0, viewportHeight: 100, overscan: 0 });
    // Section A occupies 0..228; the viewport ends at 100, so B and C are gone.
    expect(rendered(slice)).toEqual([[0, 1], null, null]);
    expect(slice.renderedRowCount).toBe(2);
    expect(slice.rowCount).toBe(18);
  });

  it('renders a mid-list slice from the middle group only', () => {
    const slice = sliceListLayout(fixture(), { scrollTop: 300, viewportHeight: 100, overscan: 0 });
    expect(rendered(slice)).toEqual([null, [1, 2, 3], null]);
    // The header of the group under the scroll position is rendered, which is
    // what keeps the sticky header on screen.
    expect(slice.sections[1].rendered).toBe(true);
  });

  it('pads skipped runs so every row keeps its real offset', () => {
    const layout = fixture();
    const slice = sliceListLayout(layout, { scrollTop: 300, viewportHeight: 100, overscan: 0 });
    const b = slice.sections[1];
    expect(b.blocks).toEqual([
      { type: 'gap', height: 40 },
      { type: 'row', index: 1, top: 40, height: 40 },
      { type: 'row', index: 2, top: 80, height: 40 },
      { type: 'row', index: 3, top: 120, height: 40 },
      { type: 'gap', height: 240 },
    ]);
    // Every section still occupies exactly the space it would unwindowed, so
    // the scrollbar and the sticky headers do not move.
    for (const section of slice.sections) {
      expect(emittedHeight(section, section.rendered ? HEADER : 0)).toBe(section.height);
    }
    expect(slice.totalHeight).toBe(layout.totalHeight);
  });

  it('grows the slice by the overscan on both sides', () => {
    const tight = sliceListLayout(fixture(), { scrollTop: 300, viewportHeight: 100, overscan: 0 });
    const loose = sliceListLayout(fixture(), { scrollTop: 300, viewportHeight: 100, overscan: 80 });
    expect(tight.renderedRowCount).toBeLessThan(loose.renderedRowCount);
    expect(rendered(loose)[1]).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('keeps a pinned row in the DOM at its real position when it is far off screen', () => {
    // A focused row must survive being scrolled away, or focus is destroyed.
    const slice = sliceListLayout(fixture(), {
      scrollTop: 300,
      viewportHeight: 100,
      overscan: 0,
      pinned: [[0, 4]],
    });
    expect(slice.sections[0].rendered).toBe(true);
    expect(rendered(slice)[0]).toEqual([4]);
    expect(slice.sections[0].blocks).toEqual([
      { type: 'gap', height: 160 },
      { type: 'row', index: 4, top: 160, height: 40 },
    ]);
  });

  it('merges a pinned row that is adjacent to the window without duplicating it', () => {
    const slice = sliceListLayout(fixture(), {
      scrollTop: 300,
      viewportHeight: 100,
      overscan: 0,
      pinned: [[1, 2], [1, 6]],
    });
    expect(rendered(slice)[1]).toEqual([1, 2, 3, 6]);
  });

  it('ignores pinned coordinates that no longer exist', () => {
    const slice = sliceListLayout(fixture(), {
      scrollTop: 0,
      viewportHeight: 100,
      overscan: 0,
      pinned: [[9, 0], [1, 99], [0, -1]],
    });
    expect(rendered(slice)).toEqual([[0, 1], null, null]);
  });

  it('renders everything when windowing is bypassed', () => {
    const slice = sliceListLayout(fixture(), { renderAll: true });
    expect(slice.renderedRowCount).toBe(18);
    expect(slice.sections.every((s) => s.rendered)).toBe(true);
    expect(slice.sections[0].blocks.every((b) => b.type === 'row')).toBe(true);
  });

  it('renders spacers only while probing, keeping the full scroll height', () => {
    const layout = fixture();
    const slice = sliceListLayout(layout, { renderNone: true });
    expect(slice.renderedRowCount).toBe(0);
    expect(slice.sections.map((s) => s.height)).toEqual(layout.sections.map((s) => s.height));
    expect(slice.totalHeight).toBe(layout.totalHeight);
  });

  it('renders a header-only section when just the header is in view', () => {
    // Scroll so the window covers only section B's header band.
    const layout = fixture();
    const bTop = layout.sections[1].top;
    const slice = sliceListLayout(layout, { scrollTop: bTop, viewportHeight: 20, overscan: 0 });
    expect(slice.sections[1].rendered).toBe(true);
    expect(rendered(slice)[1]).toEqual([]);
    expect(slice.sections[1].blocks).toEqual([{ type: 'gap', height: 400 }]);
  });

  it('picks the right rows when heights differ per row', () => {
    const layout = buildListLayout([{ key: 'A', headerHeight: 0, rowHeights: [36, 100, 36, 36, 200, 36] }]);
    // Spans: 0..36, 36..136, 136..172, 172..208, 208..408, 408..444.
    // Window 150..250 touches rows 2, 3 and 4 — the tall row 1 ends before it.
    const slice = sliceListLayout(layout, { scrollTop: 150, viewportHeight: 100, overscan: 0 });
    expect(rendered(slice)).toEqual([[2, 3, 4]]);
    // Widening by one pixel at the top pulls the tall row back in.
    expect(rendered(sliceListLayout(layout, { scrollTop: 135, viewportHeight: 100, overscan: 0 })))
      .toEqual([[1, 2, 3, 4]]);
  });

  it('handles an empty list', () => {
    const slice = sliceListLayout(buildListLayout([]), { scrollTop: 0, viewportHeight: 500 });
    expect(slice.sections).toEqual([]);
    expect(slice.rowCount).toBe(0);
  });
});

describe('scrollTopToReveal', () => {
  it('returns null when the row is already visible', () => {
    expect(scrollTopToReveal(fixture(), 0, 1, { scrollTop: 0, viewportHeight: 400 })).toBe(null);
  });

  it('scrolls up far enough to clear the sticky header', () => {
    const layout = fixture();
    const top = rowOffsetTop(layout, 1, 0);
    expect(top).toBe(HEADER + 5 * ROW + HEADER);
    expect(scrollTopToReveal(layout, 1, 0, { scrollTop: 400, viewportHeight: 200, stickyHeaderHeight: HEADER }))
      .toBe(top - HEADER);
  });

  it('scrolls down just enough to bring the row fully into view', () => {
    const layout = fixture();
    // Last row of C: offset 2*28 + 15*40 + 28 + 2*40 = 764, height 40.
    expect(rowOffsetTop(layout, 2, 2)).toBe(764);
    expect(scrollTopToReveal(layout, 2, 2, { scrollTop: 0, viewportHeight: 200 })).toBe(604);
  });

  it('never scrolls past the end of the content', () => {
    const layout = fixture();
    const next = scrollTopToReveal(layout, 2, 2, { scrollTop: 0, viewportHeight: 100 });
    expect(next).toBeLessThanOrEqual(layout.totalHeight - 100);
  });

  it('does nothing without a measured viewport', () => {
    expect(scrollTopToReveal(fixture(), 2, 2, { scrollTop: 0, viewportHeight: 0 })).toBe(null);
  });

  it('returns null for a row that is not there', () => {
    expect(scrollTopToReveal(fixture(), 5, 0, { scrollTop: 0, viewportHeight: 100 })).toBe(null);
  });
});
