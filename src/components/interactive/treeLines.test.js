import { describe, expect, it } from 'vitest';
import { couplesTogether } from './canvasTreeLayout.js';
import { cardBounds, familyLines } from './treeLines.js';

const card = (x, y) => ({ x, y, width: 100, height: 40 });

describe('familyLines', () => {
  it('joins neighbours between their cards and drops to the children', () => {
    const nodes = new Map([['a', card(0, 0)], ['b', card(120, 0)], ['c', card(60, 100)]]);
    const [line] = familyLines([{ id: 'f', parents: ['a', 'b'], children: ['c'] }], nodes);
    expect(line.d).toContain('M100 20H120');
    expect(line.d).toContain('V100');
  });

  it('goes underneath someone who stands between a couple', () => {
    const nodes = new Map([['a', card(0, 0)], ['x', card(120, 0)], ['b', card(240, 0)]]);
    const [line] = familyLines([{ id: 'f', parents: ['a', 'b'], children: [] }], nodes);
    expect(line.d).toBe('M50 40V48H290V40');
  });

  it('draws nothing for a single parent whose children are not shown', () => {
    expect(familyLines([{ id: 'f', parents: ['a'], children: ['gone'] }], new Map([['a', card(0, 0)]]))).toEqual([]);
  });
});

it('puts partners next to each other without losing anyone', () => {
  const row = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  expect(couplesTogether(row, [{ parents: ['a', 'c'] }, { parents: ['c', 'd'] }]).map((node) => node.id)).toEqual(['a', 'c', 'd', 'b']);
});

it('measures a set of cards', () => {
  expect(cardBounds([card(0, 0), card(120, 50)], 10)).toEqual({ minX: -10, minY: -10, maxX: 230, maxY: 100 });
});
