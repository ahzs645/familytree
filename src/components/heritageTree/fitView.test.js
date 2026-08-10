import { describe, expect, it } from 'vitest';
import {
  HERITAGE_FIT_MAX_SCALE,
  HERITAGE_FIT_MIN_SCALE,
  computeHeritageFitView,
  heritageContentBounds,
} from './fitView.js';

const CW = 192;

function node(x, y, h = 90) {
  return { x, y, h };
}

describe('heritageContentBounds', () => {
  it('covers every card box', () => {
    const bounds = heritageContentBounds([node(80, 80), node(600, 400)], CW);
    expect(bounds).toEqual({ x: 80, y: 80, width: 600 + CW - 80, height: 400 + 90 - 80 });
  });

  it('is null for an empty tree', () => {
    expect(heritageContentBounds([], CW)).toBeNull();
    expect(heritageContentBounds(null, CW)).toBeNull();
  });
});

describe('computeHeritageFitView', () => {
  const pane = { width: 1200, height: 760 };

  it('brings content wider than the pane fully inside it', () => {
    // The measured regression: 1,505px of tree in a 1,200px pane, drawn from
    // the top-left corner outwards, so the right-hand cards were cut off.
    const bounds = { x: 80, y: 80, width: 1505, height: 620 };
    const view = computeHeritageFitView(bounds, pane);
    const left = view.tx + bounds.x * view.scale;
    const right = left + bounds.width * view.scale;
    const top = view.ty + bounds.y * view.scale;
    const bottom = top + bounds.height * view.scale;
    expect(view.scale).toBeLessThan(1);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(pane.width);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeLessThanOrEqual(pane.height);
  });

  it('centres the tree instead of parking it in a corner', () => {
    const bounds = { x: 80, y: 80, width: 600, height: 300 };
    const view = computeHeritageFitView(bounds, pane);
    const left = view.tx + bounds.x * view.scale;
    const right = left + bounds.width * view.scale;
    const top = view.ty + bounds.y * view.scale;
    const bottom = top + bounds.height * view.scale;
    expect(left).toBeCloseTo(pane.width - right, 5);
    expect(top).toBeCloseTo(pane.height - bottom, 5);
  });

  it('keeps the framed tree clear of the floating legend', () => {
    const bounds = { x: 0, y: 0, width: 2000, height: 1200 };
    const legend = 180;
    const view = computeHeritageFitView(bounds, pane, { insets: { bottom: legend } });
    const bottom = view.ty + (bounds.y + bounds.height) * view.scale;
    expect(bottom).toBeLessThanOrEqual(pane.height - legend);
  });

  it('never enlarges a small tree past 1:1', () => {
    const bounds = { x: 0, y: 0, width: 200, height: 120 };
    expect(computeHeritageFitView(bounds, pane).scale).toBe(HERITAGE_FIT_MAX_SCALE);
  });

  it('floors a very large tree at the legibility bound', () => {
    const bounds = { x: 0, y: 0, width: 40000, height: 9000 };
    expect(computeHeritageFitView(bounds, pane).scale).toBe(HERITAGE_FIT_MIN_SCALE);
  });

  it('refuses to fit against an unmeasured pane', () => {
    const bounds = { x: 0, y: 0, width: 600, height: 300 };
    expect(computeHeritageFitView(bounds, { width: 0, height: 0 })).toBeNull();
    expect(computeHeritageFitView(null, { width: 1200, height: 760 })).toBeNull();
  });

  it('still leaves usable room when the insets are larger than the pane', () => {
    const bounds = { x: 0, y: 0, width: 600, height: 300 };
    const view = computeHeritageFitView(bounds, { width: 390, height: 420 }, { insets: { bottom: 900 } });
    expect(view.scale).toBeGreaterThan(0);
    expect(Number.isFinite(view.tx)).toBe(true);
    expect(Number.isFinite(view.ty)).toBe(true);
  });
});
