import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTree3D } from '@core/tree3d/index.js';
import { FamilyModel } from '../src/data/family';
import { signOf, stageGraph } from '../src/features/tree/graph';
import { layoutTree } from '../src/features/tree/layout';
import { sampleRecords } from './fixtures';

const model = new FamilyModel(sampleRecords());
const NONE = new Set<string>();
const rootId = model.defaultPersonId()!;
const layoutOf = (up: number, down: number) => layoutTree(model, rootId, {
  mode: 'hourglass', orientation: 'vertical', rtl: false, ancestorDepth: up, descendantDepth: down, expanded: NONE, collapsed: NONE,
});

describe('the 3D stage of the tree', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('shows the people of the flat layout, each once, in families without strangers', () => {
    const layout = layoutOf(4, 4);
    const graph = stageGraph(model, layout, rootId);
    const ids = graph.nodes.map((node) => node.id);
    expect(new Set(ids)).toEqual(new Set(layout.nodes.map((node) => node.personId)));
    expect(ids.length).toBe(new Set(ids).size);
    for (const family of graph.families) for (const id of [...family.parents, ...family.children]) expect(ids).toContain(id);
    expect(graph.families.length).toBeGreaterThan(1);
  });

  it('adds brothers and sisters where there is room, beside parents who are shown', () => {
    const child = model.people.find((person) => {
      const [family] = model.parentFamilies(person.id);
      return family && family.partners.length > 0 && family.children.length > 1;
    })!;
    const siblings = model.parentFamilies(child.id)[0]!.children;
    const shown = (up: number) => stageGraph(model, layoutTree(model, child.id, {
      mode: 'ancestors', orientation: 'vertical', rtl: false, ancestorDepth: up, descendantDepth: 0, expanded: NONE, collapsed: NONE,
    }), child.id, true).nodes.map((node) => node.id);
    expect(shown(1)).toEqual(expect.arrayContaining(siblings));
    expect(shown(0)).toEqual([child.id]);
  });

  it('gives hidden relatives a sign that leads back to the card', () => {
    const layout = layoutOf(0, 0);
    const graph = stageGraph(model, layout, rootId);
    const root = graph.nodes.find((node) => node.id === rootId)!;
    const node = layout.nodes.find((entry) => entry.role === 'root')!;
    expect(root.more).toEqual({ parents: node.up ? 1 : 0, families: node.down ? 1 : 0 });
    expect(root.more.parents + root.more.families).toBeGreaterThan(0);
    const side = root.more.parents ? 'older' as const : 'younger' as const;
    expect(signOf(layout, rootId, side)).toMatchObject({ node: { personId: rootId }, side: side === 'older' ? 'up' : 'down' });
    expect(signOf(layout, 'nobody', 'older')).toBeNull();
  });

  it('is drawn by the shared core, with names as places for native text', () => {
    const frames: ((time: number) => void)[] = [];
    let labels: { key: string; kind: string; rows: { text: string }[] }[] = [];
    const tree = createTree3D({
      renderer: { render() {} }, requestFrame: (run: (time: number) => void) => frames.push(run), cancelFrame() {}, now: () => 0,
      on: { labels: (list: typeof labels) => { labels = list; } },
    } as never);
    tree.resize(1200, 900, 2);
    tree.update({ graph: stageGraph(model, layoutOf(4, 4), rootId), focusId: rootId, describe: ({ id }: { id: string }) => ({ name: model.person(id)!.name }) } as never);
    frames.splice(0).forEach((run) => run(0));
    const people = labels.filter((label) => label.kind === 'person').map((label) => label.key);
    expect(people).toContain(rootId);
    expect(labels.find((label) => label.key === rootId)!.rows.map((row) => row.text).join(' ')).toContain(model.person(rootId)!.name.split(' ')[0]!);
    tree.dispose();
  });
});
