import { describe, expect, it } from 'vitest';
import {
  CHART_FIT_MAX_SCALE,
  CHART_FIT_MIN_SCALE,
  computeFitScale,
  computeFitView,
  computeFocusView,
  fitSignature,
} from './fitView.js';

const PANE = { width: 1200, height: 800 };
const PHONE = { width: 390, height: 700 };

describe('computeFocusView', () => {
  const huge = { x: 0, y: 0, width: 9000, height: 6000 };
  const box = (x, y) => ({ x, y, width: 160, height: 50 });

  it('leaves a chart that fits readably to the ordinary fit', () => {
    expect(computeFocusView({ x: 0, y: 0, width: 1500, height: 800 }, box(0, 0), PANE)).toBeNull();
  });

  it('starts a huge chart on the person it is about', () => {
    const view = computeFocusView(huge, box(4000, 3000), PANE);
    expect(view.x + 4080 * view.k).toBeCloseTo(PANE.width / 2);
    expect(view.y + 3025 * view.k).toBeCloseTo(PANE.height / 2);
  });

  it('does not waste half the pane on someone at the edge', () => {
    const view = computeFocusView(huge, box(0, 0), PANE);
    expect(view.x).toBeCloseTo(48);
    expect(view.y).toBeCloseTo(32);
  });
});

describe('computeFitScale', () => {
  it('never enlarges sparse content past 1:1', () => {
    // The one-generation fan: a ~180px proband disc. Fitting it to the pane
    // used to scale it 4x — a 700px circle with the name set at ~48px.
    const disc = { width: 180, height: 180 };
    expect(computeFitScale(disc, PANE)).toBe(CHART_FIT_MAX_SCALE);
    expect(computeFitScale(disc, PHONE)).toBe(CHART_FIT_MAX_SCALE);
  });

  it('keeps that disc inside a 390px phone viewport', () => {
    const disc = { x: 0, y: 0, width: 180, height: 180 };
    const view = computeFitView(disc, PHONE);
    expect(disc.width * view.k).toBeLessThanOrEqual(PHONE.width);
    expect(view.x).toBeGreaterThanOrEqual(0);
    expect(view.x + disc.width * view.k).toBeLessThanOrEqual(PHONE.width);
  });

  it('shrinks oversized content to fit, with a margin', () => {
    const wide = { width: 2400, height: 800 };
    const k = computeFitScale(wide, PANE);
    expect(k).toBeCloseTo(0.46, 5);
    expect(wide.width * k).toBeLessThan(PANE.width);
  });

  it('floors a huge tree at the legibility bound instead of a speck', () => {
    const huge = { width: 40000, height: 6000 };
    expect(computeFitScale(huge, PANE)).toBe(CHART_FIT_MIN_SCALE);
  });

  it('returns null when the pane or the content is not measurable yet', () => {
    expect(computeFitScale({ width: 180, height: 180 }, { width: 0, height: 0 })).toBeNull();
    expect(computeFitScale({ width: 0, height: 0 }, PANE)).toBeNull();
    expect(computeFitScale(null, PANE)).toBeNull();
  });

  it('honours caller-supplied bounds', () => {
    const disc = { width: 180, height: 180 };
    expect(computeFitScale(disc, PANE, { maxScale: 2 })).toBeCloseTo(2, 5);
    expect(computeFitScale({ width: 40000, height: 6000 }, PANE, { minScale: 0.1 })).toBeCloseTo(0.1, 5);
  });
});

describe('computeFitView', () => {
  it('centres the content box in the pane', () => {
    const bbox = { x: 100, y: 40, width: 600, height: 400 };
    const view = computeFitView(bbox, PANE);
    const left = view.x + bbox.x * view.k;
    const right = left + bbox.width * view.k;
    const top = view.y + bbox.y * view.k;
    const bottom = top + bbox.height * view.k;
    expect(left).toBeCloseTo(PANE.width - right, 5);
    expect(top).toBeCloseTo(PANE.height - bottom, 5);
  });

  it('centres content drawn far from the origin', () => {
    // The fan lays a single proband out at the centre of a 5-generation
    // canvas, so its bbox starts ~470px from the origin.
    const bbox = { x: 470, y: 470, width: 180, height: 180 };
    const view = computeFitView(bbox, PHONE);
    const left = view.x + bbox.x * view.k;
    expect(left).toBeCloseTo((PHONE.width - bbox.width * view.k) / 2, 5);
  });

  it('is null when nothing is measurable', () => {
    expect(computeFitView({ x: 0, y: 0, width: 0, height: 0 }, PANE)).toBeNull();
  });
});

describe('fitSignature', () => {
  it('ignores sub-pixel jitter but tracks content and pane changes', () => {
    const a = fitSignature({ x: 0, y: 0, width: 180.2, height: 180.4 }, PANE);
    const b = fitSignature({ x: 0, y: 0, width: 180.1, height: 180.3 }, PANE);
    expect(a).toBe(b);
    expect(fitSignature({ x: 0, y: 0, width: 900, height: 180 }, PANE)).not.toBe(a);
    expect(fitSignature({ x: 0, y: 0, width: 180, height: 180 }, PHONE)).not.toBe(a);
  });
});
