import { describe, expect, it } from 'vitest';
import { buildChartPagePlan, safeFilename } from './chartExport.js';

describe('buildChartPagePlan', () => {
  const page = {
    width: 200,
    height: 160,
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    spreadPages: true,
  };

  it('creates row-major physical page tiles using margins and overlap', () => {
    const plan = buildChartPagePlan({ x: 0, y: 0, width: 400, height: 240 }, { ...page, overlap: 20 });
    expect(plan.dimensions).toMatchObject({ width: 200, height: 160 });
    expect(plan.margins).toEqual({ top: 10, right: 10, bottom: 10, left: 10 });
    expect(plan.tiles).toHaveLength(6);
    expect(plan.tiles.map((tile) => [tile.row, tile.col])).toEqual([
      [0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2],
    ]);
  });

  it('omits empty tiles and renumbers the remaining pages', () => {
    const plan = buildChartPagePlan(
      { x: 0, y: 0, width: 360, height: 140 },
      { ...page, omitEmptyPages: true },
      [{ x: 200, y: 20, width: 20, height: 20 }],
    );
    expect(plan.tiles).toHaveLength(1);
    expect(plan.tiles[0].pageNumber).toBe(1);
    expect(plan.tiles[0].col).toBe(1);
  });

  it('keeps empty tiles when omission is disabled', () => {
    const plan = buildChartPagePlan(
      { x: 0, y: 0, width: 360, height: 140 },
      { ...page, omitEmptyPages: false },
      [{ x: 200, y: 20, width: 20, height: 20 }],
    );
    expect(plan.tiles).toHaveLength(2);
  });
});

describe('a chart on one page', () => {
  const page = { width: 200, height: 160, margins: { top: 10, right: 10, bottom: 10, left: 10 } };

  it('is made smaller until it fits, and centred', () => {
    const { tiles } = buildChartPagePlan({ x: 0, y: 0, width: 360, height: 140 }, page);
    expect(tiles).toHaveLength(1);
    expect(tiles[0].scale).toBe(0.5);
    expect(tiles[0].chart).toEqual({ x: 0, y: -70, width: 360, height: 280 });
  });

  it('is never blown up', () => {
    const { tiles } = buildChartPagePlan({ x: 40, y: 40, width: 100, height: 100 }, page);
    expect(tiles[0].scale).toBe(1);
    expect(tiles[0].chart).toEqual({ x: 0, y: 20, width: 180, height: 140 });
  });

  it('goes over several sheets when its names would be too small to read', () => {
    const { tiles } = buildChartPagePlan({ x: 0, y: 0, width: 1800, height: 140 }, page);
    expect(tiles).toHaveLength(10);
  });
});

describe('safeFilename', () => {
  it('normalizes unsafe filename characters', () => {
    expect(safeFilename('Family / Chart', 'pdf')).toBe('Family_Chart.pdf');
    expect(safeFilename('شجرة / العائلة', 'pdf')).toBe('شجرة_العائلة.pdf');
  });
});
