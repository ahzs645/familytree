import { describe, expect, it } from 'vitest';
import { FamilyModel } from '../src/data/family';
import { layoutTree, type TreeLayout, type TreeOptions } from '../src/features/tree/layout';
import { family, person, sampleRecords } from './fixtures';
import type { TreeRecord } from '../src/data/records';

const options = (over: Partial<TreeOptions> = {}): TreeOptions => ({
  mode: 'hourglass', orientation: 'vertical', rtl: false, ancestorDepth: 4, descendantDepth: 4,
  expanded: new Set(), collapsed: new Set(), ...over,
});

const node = (layout: TreeLayout, id: string) => layout.nodes.find((entry) => entry.personId === id)!;

function overlaps(layout: TreeLayout) {
  const { width, height } = layout.card;
  const hits: string[] = [];
  layout.nodes.forEach((a, i) => layout.nodes.slice(i + 1).forEach((b) => {
    if (Math.abs(a.x - b.x) < width && Math.abs(a.y - b.y) < height) hits.push(`${a.key} / ${b.key}`);
  }));
  return hits;
}

/** A big made-up family: `sons` children per man for `depth` generations. */
function bigFamily(depth: number, sons: number): TreeRecord[] {
  const records: TreeRecord[] = [person('r', 'Root', 0)];
  let level = ['r'];
  for (let g = 0; g < depth; g += 1) {
    level = level.flatMap((id, index) => {
      const children = Array.from({ length: (index % 3) + sons - 1 }, (_, i) => `${id}.${i}`);
      records.push(...children.map((child) => person(child, child, 0)), person(`${id}w`, 'Wife', 1), ...family(`f${id}`, id, `${id}w`, children));
      return children;
    });
  }
  return records;
}

describe('tree layout', () => {
  const model = new FamilyModel(sampleRecords());

  it('puts ancestors above and descendants below the root', () => {
    const layout = layoutTree(model, 'salim', options());
    expect(new Set(layout.nodes.map((entry) => entry.personId))).toEqual(
      new Set(['salim', 'layla', 'mona', 'adam', 'huda', 'omar', 'ziad', 'noor', 'yusuf']),
    );
    expect(node(layout, 'adam').y).toBeLessThan(node(layout, 'salim').y);
    expect(node(layout, 'omar').y).toBeGreaterThan(node(layout, 'salim').y);
    expect(node(layout, 'omar').generation).toBe(1);
    expect(node(layout, 'adam').generation).toBe(-1);
    expect(overlaps(layout)).toEqual([]);
    expect(layout.bands.map((band) => band.generation)).toEqual([-1, 0, 1, 2]);
  });

  it('limits itself to the chosen mode', () => {
    const up = layoutTree(model, 'yusuf', options({ mode: 'ancestors' }));
    expect(up.nodes.every((entry) => entry.generation <= 0)).toBe(true);
    const down = layoutTree(model, 'adam', options({ mode: 'descendants' }));
    expect(down.nodes.every((entry) => entry.generation >= 0)).toBe(true);
    expect(node(down, 'yusuf').generation).toBe(3);
  });

  it('mirrors for right-to-left reading', () => {
    const ltr = layoutTree(model, 'salim', options());
    const rtl = layoutTree(model, 'salim', options({ rtl: true }));
    expect(node(ltr, 'omar').x).toBeLessThan(node(ltr, 'noor').x);
    expect(node(rtl, 'omar').x).toBeGreaterThan(node(rtl, 'noor').x);
    expect(rtl.width).toBeCloseTo(ltr.width);
    const side = layoutTree(model, 'salim', options({ rtl: true, orientation: 'sideways' }));
    expect(node(side, 'omar').x).toBeLessThan(node(side, 'salim').x);
    expect(node(side, 'adam').x).toBeGreaterThan(node(side, 'salim').x);
  });

  it('collapses and expands branches, saying how many are hidden', () => {
    const closed = layoutTree(model, 'salim', options({ collapsed: new Set(['down:omar']) }));
    expect(node(closed, 'yusuf')).toBeUndefined();
    expect(node(closed, 'omar').down).toEqual({ count: 1, open: false });
    const shallow = layoutTree(model, 'adam', options({ mode: 'descendants', descendantDepth: 1 }));
    expect(node(shallow, 'omar')).toBeUndefined();
    const opened = layoutTree(model, 'adam', options({ mode: 'descendants', descendantDepth: 1, expanded: new Set(['down:salim']) }));
    expect(node(opened, 'omar')).toBeDefined();
  });

  it('never overlaps cards in a large tree, in any orientation', () => {
    const big = new FamilyModel(bigFamily(4, 4));
    for (const orientation of ['vertical', 'sideways'] as const) {
      const layout = layoutTree(big, 'r', options({ orientation, descendantDepth: 9 }));
      expect(layout.nodes.length).toBeGreaterThan(300);
      expect(overlaps(layout)).toEqual([]);
      for (const entry of layout.nodes) {
        expect(entry.x).toBeGreaterThanOrEqual(0);
        expect(entry.x + layout.card.width).toBeLessThanOrEqual(layout.width);
      }
    }
  });

  it('draws the children of a marriage between cousins once', () => {
    const records = [
      person('g', 'G', 0), person('a', 'A', 0), person('b', 'B', 0), person('x', 'X', 0), person('y', 'Y', 1), person('z', 'Z', 0),
      ...family('f1', 'g', null, ['a', 'b']), ...family('f2', 'a', null, ['x']), ...family('f3', 'b', null, ['y']), ...family('f4', 'x', 'y', ['z']),
    ];
    const layout = layoutTree(new FamilyModel(records), 'g', options({ mode: 'descendants' }));
    expect(layout.nodes.filter((entry) => entry.personId === 'z')).toHaveLength(1);
    expect(layout.nodes.some((entry) => entry.personId === 'y' && entry.repeated)).toBe(true);
    const pedigree = layoutTree(new FamilyModel(records), 'z', options({ mode: 'ancestors' }));
    expect(pedigree.nodes.filter((entry) => entry.personId === 'g')).toHaveLength(2);
    expect(new Set(pedigree.nodes.map((entry) => entry.key)).size).toBe(pedigree.nodes.length);
  });

  it('survives a loop in bad data', () => {
    const records = [person('a', 'A', 0), person('b', 'B', 0), ...family('f1', 'a', null, ['b']), ...family('f2', 'b', null, ['a'])];
    const loop = new FamilyModel(records);
    for (const mode of ['ancestors', 'descendants', 'hourglass'] as const) {
      expect(layoutTree(loop, 'a', options({ mode, ancestorDepth: 50, descendantDepth: 50 })).nodes.length).toBeLessThan(6);
    }
  });
});
