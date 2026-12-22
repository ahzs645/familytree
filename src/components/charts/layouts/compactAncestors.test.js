import { describe, expect, it } from 'vitest';
import { leavesOutParent, placeAncestors, visibleSlots } from './compactAncestors.js';
import { mirrorLayout } from './pathUtils.js';

const person = (recordName, father = null, mother = null) => ({ person: { recordName }, father, mother });

describe('ancestors without the empty places', () => {
  it('stops where nobody is recorded, and marks the missing half of a couple', () => {
    const tree = person('child', person('father', person('grandfather'), null), null);
    const { items, depth } = placeAncestors(tree, 6, () => 10);
    // A full lattice of 6 generations has 63 places.
    expect(items.map((item) => [item.gen, item.person?.recordName || null])).toEqual([
      [0, 'child'], [1, 'father'], [2, 'grandfather'], [2, null], [1, null],
    ]);
    expect(depth).toBe(3);
  });

  it('puts a child between the parents and never overlaps two boxes of a generation', () => {
    const tree = person('child', person('f', person('ff'), person('fm')), person('m'));
    const { items, size } = placeAncestors(tree, 4, () => 10);
    const by = Object.fromEntries(items.map((item) => [item.person.recordName, item.centre]));
    expect(by.f).toBe((by.ff + by.fm) / 2);
    expect(by.child).toBe((by.f + by.m) / 2);
    expect(by.fm - by.ff).toBeGreaterThanOrEqual(10);
    expect(size).toBe(30);
  });

  it('draws no empty box for a parent left out by choice', () => {
    const tree = person('child', person('father', person('grandfather')));
    const { items } = placeAncestors(tree, 4, () => 10, 'paternal');
    expect(items.map((item) => item.person?.recordName)).toEqual(['child', 'father', 'grandfather']);
    expect(new Set(items.map((item) => item.centre)).size).toBe(1);
    expect(leavesOutParent('paternal-from-start', 0, 'mother')).toBe(false);
    expect(leavesOutParent('paternal-from-start', 1, 'mother')).toBe(true);
    expect(leavesOutParent('maternal', 0, 'father')).toBe(true);
    expect(leavesOutParent('both', 3, 'father')).toBe(false);
  });

  it('keeps recorded people and the other half of their couple in a full lattice', () => {
    const nodes = [
      { gen: 0, slot: 0, person: {} }, { gen: 1, slot: 0, person: {} }, { gen: 1, slot: 1 }, { gen: 2, slot: 2 }, { gen: 2, slot: 3 },
    ];
    expect(visibleSlots(nodes)).toEqual(nodes.slice(0, 3));
  });
});

describe('charts that grow from the right', () => {
  it('turns boxes and lines around together', () => {
    const mirrored = mirrorLayout({
      nodes: [{ x: 0, y: 5 }, { x: 200, y: 5 }],
      links: [{ from: { x: 100, y: 1 }, toFather: { x: 200, y: 2 }, toMother: { x: 200, y: 3 } }],
    }, { nodeWidth: 100 });
    expect(mirrored.nodes.map((node) => node.x)).toEqual([200, 0]);
    expect(mirrored.links[0]).toEqual({ from: { x: 200, y: 1 }, toFather: { x: 100, y: 2 }, toMother: { x: 100, y: 3 } });
  });
});
