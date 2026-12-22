import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVirtualTree, layoutVirtualTree } from './index.js';
import { familiesOf } from './layout.js';
import { FAMILIES, bigGraph } from '../testing/families.js';

/** The flat list of people and links that the chart data builder makes. */
function listOf(graph) {
  return {
    nodes: graph.nodes.map((node) => ({ id: node.id, name: node.person.fullName, gender: node.person.gender, role: node.id === graph.rootId ? 'root' : 'descendant' })),
    connections: graph.families.flatMap((family) => [
      ...(family.parents.length === 2 ? [{ fromId: family.parents[0], toId: family.parents[1], kind: 'partner' }] : []),
      ...family.children.flatMap((child) => family.parents.map((parent) => ({ fromId: parent, toId: child, kind: 'parent-of' }))),
    ]),
  };
}

describe('layoutVirtualTree', () => {
  it('keeps ancestors and descendants on opposite sides of the root', () => {
    const layout = layoutVirtualTree([
      { id: 'root', name: 'Root', generation: 0, role: 'root' },
      { id: 'father', name: 'Father', generation: -1, role: 'ancestor' },
      { id: 'child', name: 'Child', generation: 1, role: 'descendant' },
    ], [
      { fromId: 'father', toId: 'root', kind: 'parent-of' },
      { fromId: 'root', toId: 'child', kind: 'parent-of' },
    ], { orientation: 'vertical', hSpacing: 20, vSpacing: 100 });
    expect(layout.byId.get('father').y).toBeGreaterThan(layout.byId.get('root').y);
    expect(layout.byId.get('child').y).toBeLessThan(layout.byId.get('root').y);
    expect(layout.connections).toHaveLength(2);
    expect(layout.bands.map((band) => band.generation)).toEqual([-1, 0, 1]);
  });

  it('uses the horizontal axis when requested, also for people without a link', () => {
    const layout = layoutVirtualTree([
      { id: 'root', name: 'Root', generation: 0, role: 'root' },
      { id: 'child', name: 'Child', generation: 1, role: 'descendant' },
    ], [], { orientation: 'horizontal', vSpacing: 120 });
    expect(layout.byId.get('child').x).toBeGreaterThan(layout.byId.get('root').x);
    expect(layout.orientation).toBe('horizontal');
  });

  it('gives nobody the place of somebody else, and puts each ring between its partners', () => {
    for (const graph of [...Object.values(FAMILIES), bigGraph(400)]) {
      const { nodes, connections } = listOf(graph);
      for (const orientation of ['vertical', 'horizontal']) {
        const layout = layoutVirtualTree(nodes, connections, { orientation });
        expect(layout.nodes).toHaveLength(nodes.length);
        layout.nodes.forEach((a, index) => layout.nodes.slice(index + 1).forEach((b) => {
          if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.95) throw new Error(`${a.id} stands on ${b.id}`);
        }));
        for (const { ring } of layout.unions) {
          if (!ring) continue;
          for (const node of layout.nodes) if (Math.hypot(node.x - ring.x, node.y + 0.45 - ring.y, node.z - ring.z) < 0.5) throw new Error(`a ring touches ${node.id}`);
        }
      }
    }
  });

  it('makes two families of birth and adoptive parents', () => {
    const link = (fromId, toId, kind = 'parent-of') => ({ fromId, toId, kind });
    const families = familiesOf([link('a', 'b', 'partner'), link('c', 'd', 'partner'), link('a', 'kid'), link('c', 'kid'), link('b', 'kid'), link('d', 'kid')]);
    expect(families.map((family) => [...family.parents].sort().join(''))).toEqual(['ab', 'cd']);
    expect(families.every((family) => family.children.includes('kid'))).toBe(true);
  });
});

describe('createVirtualTree without a page', () => {
  let frames;
  let clock;
  const run = () => { for (let i = 0; i < 200 && frames.length; i += 1) { clock += 16; for (const frame of frames.splice(0)) frame(clock); } };
  beforeEach(() => { frames = []; clock = 0; vi.useFakeTimers(); });
  afterEach(() => vi.useRealTimers());

  function make(extra = {}) {
    const on = { select: vi.fn(), labels: vi.fn() };
    const renderer = { shadowMap: {}, render: vi.fn() };
    const tree = createVirtualTree({ renderer, on, now: () => clock, requestFrame: (frame) => frames.push(frame), cancelFrame: () => { frames = []; }, ...extra });
    tree.resize(1200, 800, 2);
    return { tree, on, renderer };
  }

  it('shows the people, rests, and finds who is tapped', () => {
    const { tree, on, renderer } = make();
    tree.update(listOf(FAMILIES.halfSiblings));
    run();
    const drawn = renderer.render.mock.calls.length;
    run();
    expect(renderer.render.mock.calls.length).toBe(drawn);
    const label = tree.labels().find((one) => one.key === 'ben');
    tree.pointer({ type: 'down', x: label.x, y: label.y + 5, time: 0 });
    tree.pointer({ type: 'up', x: label.x, y: label.y + 5, time: 20 });
    expect(on.select).toHaveBeenCalledWith('ben');
  });

  it('never writes one name over another', () => {
    const { tree } = make();
    tree.update(listOf(bigGraph(300)));
    run();
    tree.fit();
    run();
    const boxes = tree.labels();
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
      const apart = Math.abs(a.x - b.x) >= (a.width + b.width) / 2 - 1e-6 || a.y + a.rows.length * 18 * a.scale <= b.y || b.y + b.rows.length * 18 * b.scale <= a.y;
      expect(apart).toBe(true);
    }));
  });

  it('can be built in every look and put away', () => {
    const paint = vi.fn(() => ({ width: 1, height: 1 }));
    const { tree } = make({ paint });
    tree.update(listOf(FAMILIES.cousinsMarry));
    for (const options of [
      { symbol: 'sphere', coloring: 'generation' }, { symbol: 'rounded', coloring: 'lastName', dark: true }, { symbol: 'circle', coloring: 'uniform', orientation: 'horizontal' },
      { symbol: 'photo', showBands: true, title: () => 'Generation', rtl: true, path: ['ben', 'dad', 'opa'] },
    ]) tree.update({ options });
    for (const view of ['iso', 'top', 'front', 'left', 'right']) { tree.lookFrom(view); run(); }
    expect(tree.camera().turn).toBeCloseTo(-62, 0);
    tree.dispose();
    expect(paint).toHaveBeenCalled();
  });
});
