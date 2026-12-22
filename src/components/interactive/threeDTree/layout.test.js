import { describe, expect, it } from 'vitest';
import { Gender } from '../../../models/index.js';
import { GEN_STEP, ROOT_CARD } from './constants.js';
import { bandSplitGap, buildInteractiveLayout } from './layout.js';

function person(recordName, fullName = recordName, extra = {}) {
  return {
    birthDate: '',
    deathDate: '',
    fullName,
    gender: Gender.UnknownGender,
    recordName,
    ...extra,
  };
}

function nodeById(layout) {
  return new Map(layout.nodes.map((node) => [node.id, node]));
}

describe('buildInteractiveLayout', () => {
  it('merges ancestor and descendant trees around one featured root', () => {
    const root = person('root', 'Root Person', { birthDate: '1900' });
    const ancestorTree = {
      person: root,
      father: {
        person: person('father', 'Father Person', { birthDate: '1870' }),
        father: { person: person('grandfather', 'Grandfather Person', { birthDate: '1840' }) },
        mother: { person: person('grandmother', 'Grandmother Person', { birthDate: '1845' }) },
      },
      mother: { person: person('mother', 'Mother Person', { birthDate: '1872' }) },
    };
    const descendantTree = {
      person: root,
      unions: [{
        partner: person('partner', 'Partner Person'),
        children: [
          { person: person('child-a', 'Child A') },
          { person: person('child-b', 'Child B') },
        ],
      }],
    };

    const layout = buildInteractiveLayout(ancestorTree, descendantTree, 'root');
    const nodes = nodeById(layout);

    expect(layout.nodes.filter((node) => node.id === 'root')).toHaveLength(1);
    expect(nodes.get('root')).toMatchObject({ featured: true, generation: 0, role: 'root' });
    expect(nodes.get('father')).toMatchObject({ generation: -1, y: GEN_STEP });
    expect(nodes.get('mother')).toMatchObject({ generation: -1, y: GEN_STEP });
    expect(nodes.get('grandfather')).toMatchObject({ generation: -2, y: GEN_STEP * 2 });
    expect(nodes.get('child-a')).toMatchObject({ generation: 1, y: -GEN_STEP });
    expect(nodes.get('child-b')).toMatchObject({ generation: 1, y: -GEN_STEP });
    expect(nodes.get('partner')).toMatchObject({ generation: 0, role: 'partner' });
    expect(layout.links).toEqual(expect.arrayContaining([
      expect.objectContaining({ from: 'father', to: 'root', type: 'ancestor' }),
      expect.objectContaining({ from: 'root', to: 'partner', type: 'partner' }),
      expect.objectContaining({ from: 'root', to: 'child-a', type: 'descendant' }),
    ]));
    expect(layout.bands.map((band) => band.generation).sort((a, b) => a - b)).toEqual([-2, -1, 0, 1]);
    expect(layout.bounds.minX).toBeLessThan(layout.bounds.maxX);
    expect(layout.viewBounds.minY).toBeLessThan(layout.viewBounds.maxY);
  });

  it('limits the classic tree to nearby generations and visible links', () => {
    const ancestorTree = {
      person: person('root'),
      father: {
        person: person('father'),
        father: {
          person: person('grandfather'),
          father: { person: person('great-grandfather') },
        },
      },
    };

    const layout = buildInteractiveLayout(ancestorTree, null, 'root');

    expect(layout.nodes.map((node) => node.id)).toEqual(expect.arrayContaining(['root', 'father', 'grandfather']));
    expect(layout.nodes.map((node) => node.id)).not.toContain('great-grandfather');
    expect(layout.links).toEqual(expect.arrayContaining([
      expect.objectContaining({ from: 'father', to: 'root' }),
      expect.objectContaining({ from: 'grandfather', to: 'father' }),
    ]));
    expect(layout.links.some((link) => link.from === 'great-grandfather' || link.to === 'great-grandfather')).toBe(false);
  });

  it('builds compact family-graph blocks with routed family links', () => {
    const familyGraph = {
      rootId: 'root',
      rootFamilyId: 'root-family',
      nodes: [
        graphNode('root', ['root']),
        graphNode('sibling', ['collateral']),
        graphNode('father', ['ancestor-parent']),
        graphNode('mother', ['ancestor-parent']),
      ],
      families: [
        { id: 'root-family', parents: ['father', 'mother'], children: ['root', 'sibling'] },
      ],
    };

    const layout = buildInteractiveLayout(null, null, 'root', familyGraph);
    const nodes = nodeById(layout);

    expect(nodes.get('root')).toMatchObject({
      familyBlockId: 'root-family',
      featured: true,
      generation: 0,
      x: 78,
    });
    expect(nodes.get('sibling')).toMatchObject({
      familyBlockId: 'root-family',
      generation: 0,
      x: -132,
    });
    expect(nodes.get('father')).toMatchObject({ generation: -1 });
    expect(nodes.get('mother')).toMatchObject({ generation: -1 });
    // One assembly per family with per-segment scoped nodeIds (couple bar /
    // trunk / sibling bus / per-child drops). The assembly collectively
    // connects the couple to every child, and all segments are emphasised.
    const familyLinks = layout.links.filter((link) => link.type === 'family');
    expect(familyLinks.length).toBeGreaterThan(0);
    expect(familyLinks.every((link) => link.emphasis === true)).toBe(true);
    expect(familyLinks.every((link) => (link.points?.length || 0) >= 2)).toBe(true);
    const connectedIds = new Set(familyLinks.flatMap((link) => link.nodeIds || []));
    for (const id of ['father', 'mother', 'root', 'sibling']) {
      expect([...connectedIds]).toContain(id);
    }
    // The couple's trunk references both parents together.
    expect(familyLinks.some((link) => {
      const ids = link.nodeIds || [];
      return ids.includes('father') && ids.includes('mother');
    })).toBe(true);
    // Native crossbar placement (decompiled FamilyConnectionObject): the bus
    // sits at the MIDPOINT of the free gutter between the parents' child-facing
    // slot edge and the nearest child's parent-facing edge — above the root
    // medallion's top edge (featured attach radius 96), below the parents row.
    const rootLink = familyLinks.find((link) => (link.nodeIds || []).includes('root'));
    expect(rootLink).toBeTruthy();
    const busY = Math.max(...rootLink.points.map((point) => point.y));
    expect(busY).toBeGreaterThan(nodes.get('root').y + 96);
    expect(busY).toBeLessThan(nodes.get('root').y + 210);
    // The trunk (owned by both parents) is a STRAIGHT vertical segment — the
    // native trunk never doglegs; it runs from the couple bar's gap center
    // down to the crossbar lane.
    const trunk = familyLinks.find((link) => {
      const ids = link.nodeIds || [];
      const points = link.points || [];
      return ids.includes('father') && ids.includes('mother')
        && points.length >= 2
        && points.every((point) => Math.abs(point.x - points[0].x) < 0.5)
        && Math.max(...points.map((p) => p.y)) - Math.min(...points.map((p) => p.y)) > 1;
    });
    expect(trunk).toBeTruthy();
    // Trunk spans from the couple bar (at the parents' center line) down to
    // the gutter-midpoint bus level.
    expect(Math.max(...trunk.points.map((point) => point.y))).toBeGreaterThan(nodes.get('root').y + 150);
    expect(Math.min(...trunk.points.map((point) => point.y))).toBeGreaterThan(nodes.get('root').y + 96);
    expect(Math.min(...trunk.points.map((point) => point.y))).toBeLessThan(nodes.get('root').y + 210);
    expect(layout.bands.find((band) => band.generation === 0)).toMatchObject({
      count: 2,
    });
  });

  it('places the focused person’s partner and children (no parents recorded)', () => {
    // Regression: with no parent family there was no branch to build, and the
    // family-graph path had no descendant pass at all — so a person with a
    // partner and three children rendered as one lonely node.
    const familyGraph = {
      rootId: 'root',
      rootFamilyId: null,
      nodes: [
        graphNode('root', ['root']),
        graphNode('partner', ['partner-family']),
        graphNode('child-a', ['descendant']),
        graphNode('child-b', ['descendant']),
        graphNode('child-c', ['descendant']),
      ],
      families: [
        { id: 'union', parents: ['root', 'partner'], children: ['child-a', 'child-b', 'child-c'] },
      ],
    };

    const layout = buildInteractiveLayout(null, null, 'root', familyGraph);
    const nodes = nodeById(layout);

    expect([...nodes.keys()].sort()).toEqual(['child-a', 'child-b', 'child-c', 'partner', 'root']);
    expect(nodes.get('root')).toMatchObject({ featured: true, generation: 0 });
    expect(nodes.get('partner')).toMatchObject({ generation: 0 });
    expect(nodes.get('partner').x).not.toBe(nodes.get('root').x);
    for (const id of ['child-a', 'child-b', 'child-c']) {
      expect(nodes.get(id).generation).toBe(1);
    }
    // The children sit on their own row, spread around the couple.
    const childXs = ['child-a', 'child-b', 'child-c'].map((id) => nodes.get(id).x);
    expect(new Set(childXs).size).toBe(3);
    // The connector pass picks the family up now that both ends are visible.
    const familyLinks = layout.links.filter((link) => link.familyId === 'union');
    expect(familyLinks.length).toBeGreaterThan(0);
    const connected = new Set(familyLinks.flatMap((link) => link.nodeIds || []));
    for (const id of ['root', 'partner', 'child-a', 'child-b', 'child-c']) {
      expect([...connected]).toContain(id);
    }
    // And the framing covers both rows, not just the root.
    expect(layout.viewBounds.maxY - layout.viewBounds.minY).toBeGreaterThan(0);
    expect(layout.bands.map((band) => band.generation).sort((a, b) => a - b)).toEqual([0, 1]);
  });

  it('keeps ancestors and the root’s own family in the same layout', () => {
    const familyGraph = {
      rootId: 'root',
      rootFamilyId: 'root-family',
      nodes: [
        graphNode('root', ['root']),
        graphNode('father', ['ancestor-parent']),
        graphNode('mother', ['ancestor-parent']),
        graphNode('partner', ['partner-family']),
        graphNode('child', ['descendant']),
      ],
      families: [
        { id: 'root-family', parents: ['father', 'mother'], children: ['root'] },
        { id: 'union', parents: ['root', 'partner'], children: ['child'] },
      ],
    };

    const layout = buildInteractiveLayout(null, null, 'root', familyGraph);
    const nodes = nodeById(layout);

    expect(nodes.get('father').generation).toBe(-1);
    expect(nodes.get('partner').generation).toBe(0);
    expect(nodes.get('child').generation).toBe(1);
    // The partner is a full-size figure beside the root, not a minified sibling.
    expect(nodes.get('partner').scale).toBe(1);
    expect(layout.bands.map((band) => band.generation).sort((a, b) => a - b)).toEqual([-1, 0, 1]);
  });

  const largeFamily = (childIds) => ({
    rootId: 'root',
    rootFamilyId: 'root-family',
    nodes: [
      graphNode('root', ['root']),
      graphNode('father', ['ancestor-parent']),
      graphNode('mother', ['ancestor-parent']),
      ...childIds.map((id) => graphNode(id, ['collateral'])),
    ],
    families: [{ id: 'root-family', parents: ['father', 'mother'], children: ['root', ...childIds] }],
  });

  it('draws every sibling of the focused person, not just one', () => {
    const siblings = ['s1', 's2', 's3', 's4', 's5'];
    const layout = buildInteractiveLayout(null, null, 'root', largeFamily(siblings));
    const nodes = nodeById(layout);
    expect(siblings.every((id) => nodes.has(id))).toBe(true);
    const xs = siblings.map((id) => nodes.get(id).x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i += 1) expect(xs[i] - xs[i - 1]).toBeGreaterThan(90);
  });

  it('draws as many generations up and down as the options ask for', () => {
    const chain = ['g2', 'g1', 'root', 'c1', 'c2', 'c3'];
    const familyGraph = {
      rootId: 'root',
      rootFamilyId: 'f1',
      nodes: chain.map((id) => graphNode(id, id === 'root' ? ['root'] : [])),
      families: chain.slice(1).map((id, index) => ({ id: `f${index}`, parents: [chain[index]], children: [id] })),
    };
    const generations = (options) => buildInteractiveLayout(null, null, 'root', familyGraph, options)
      .bands.map((band) => band.generation).sort((a, b) => a - b);
    expect(generations({ ancestorGenerations: 1, descendantGenerations: 1 })).toEqual([-1, 0, 1]);
    expect(generations({ ancestorGenerations: 2, descendantGenerations: 3 })).toEqual([-2, -1, 0, 1, 2, 3]);
  });

  it('keeps the families of two children apart', () => {
    const familyGraph = {
      rootId: 'root',
      rootFamilyId: null,
      nodes: ['root', 'a', 'b', 'a1', 'a2', 'a3', 'b1', 'b2'].map((id) => graphNode(id, id === 'root' ? ['root'] : ['descendant'])),
      families: [
        { id: 'own', parents: ['root'], children: ['a', 'b'] },
        { id: 'fa', parents: ['a'], children: ['a1', 'a2', 'a3'] },
        { id: 'fb', parents: ['b'], children: ['b1', 'b2'] },
      ],
    };
    const nodes = nodeById(buildInteractiveLayout(null, null, 'root', familyGraph, { descendantGenerations: 2 }));
    const x = (id) => nodes.get(id).x;
    const [left, right] = x('a') < x('b') ? [['a1', 'a2', 'a3'], ['b1', 'b2']] : [['b1', 'b2'], ['a1', 'a2', 'a3']];
    expect(Math.max(...left.map(x))).toBeLessThan(Math.min(...right.map(x)));
    expect(x('a')).toBeCloseTo((Math.min(x('a1'), x('a3')) + Math.max(x('a1'), x('a3'))) / 2);
  });

  it('applies sibling minification to collateral figures only', () => {
    const familyGraph = {
      rootId: 'root',
      rootFamilyId: 'root-family',
      nodes: [
        graphNode('root', ['root']),
        graphNode('sibling', ['collateral']),
        graphNode('father', ['ancestor-parent']),
        graphNode('mother', ['ancestor-parent']),
        graphNode('uncle', ['collateral']),
        graphNode('grandfather', ['ancestor-parent']),
        graphNode('grandmother', ['ancestor-parent']),
      ],
      families: [
        { id: 'root-family', parents: ['father', 'mother'], children: ['root', 'sibling'] },
        { id: 'paternal-family', parents: ['grandfather', 'grandmother'], children: ['father', 'uncle'] },
      ],
    };

    const base = buildInteractiveLayout(null, null, 'root', familyGraph);
    const minified = buildInteractiveLayout(null, null, 'root', familyGraph, {
      siblingMinification: 0.5,
      otherSiblingMinification: 0.5,
    });
    const baseNodes = nodeById(base);
    const minNodes = nodeById(minified);

    // The focused person's sibling (gen 0) and the collateral uncle (gen -1)
    // both shrink below their default collateral scale...
    expect(minNodes.get('sibling').scale).toBeLessThan(baseNodes.get('sibling').scale);
    expect(minNodes.get('uncle').scale).toBeLessThan(baseNodes.get('uncle').scale);
    // ...while the direct lineage and the featured root are untouched.
    expect(minNodes.get('father').scale).toBe(baseNodes.get('father').scale);
    expect(minNodes.get('root').scale).toBe(baseNodes.get('root').scale);
  });

  it('keeps band labels placeable in horizontal orientations (vertical axis bands)', () => {
    const familyGraph = {
      rootId: 'root',
      rootFamilyId: 'root-family',
      nodes: [
        graphNode('root', ['root']),
        graphNode('father', ['ancestor-parent']),
        graphNode('mother', ['ancestor-parent']),
      ],
      families: [
        { id: 'root-family', parents: ['father', 'mother'], children: ['root'] },
      ],
    };
    const layout = buildInteractiveLayout(null, null, 'root', familyGraph, { generationDirection: 'leftToRight' });
    for (const band of layout.bands) {
      expect(band.axis).toBe('vertical');
      // Along-band extent survives the swap in segment.height.
      for (const segment of band.segments) {
        expect(segment.height).toBeGreaterThan(0);
      }
    }
  });

  it('uses finite split gaps for near-ancestor family band clustering', () => {
    expect(bandSplitGap(0)).toBe(Infinity);
    expect(bandSplitGap(-1)).toBe(980);
    expect(bandSplitGap(-2)).toBe(760);
  });
});

function graphNode(recordName, roles = []) {
  return {
    person: person(recordName),
    roles,
    status: {},
  };
}
