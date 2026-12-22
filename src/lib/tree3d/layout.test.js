import { describe, expect, it } from 'vitest';
import { birthYears, layoutTree } from './layout.js';
import { FAMILIES, bigGraph, makeGraph } from './testing/families.js';

const DIRECTIONS = ['topToBottom', 'bottomToTop', 'leftToRight', 'rightToLeft'];
const E = 1e-6;

/** The box of a person's name and details, below the figure. */
const textBox = (p) => ({ minX: p.x - p.labelWidth / 2, maxX: p.x + p.labelWidth / 2, minY: p.y - p.down + 0.02, maxY: p.y - 0.41 * p.m });
const slot = (p) => ({ minX: p.x - p.width / 2, maxX: p.x + p.width / 2, minY: p.y - p.down, maxY: p.y + p.up });
const overlap = (a, b) => a.minX < b.maxX - E && b.minX < a.maxX - E && a.minY < b.maxY - E && b.minY < a.maxY - E;
const pieces = (layout) => layout.lines.filter((line) => line.kind !== 'link').flatMap((line) => line.points.slice(1).map((b, i) => {
  const a = line.points[i];
  return { line, minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x) + 2 * E, minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) + 2 * E };
}));

function check(layout) {
  const { people } = layout;
  for (let i = 0; i < people.length; i += 1) {
    for (let j = i + 1; j < people.length; j += 1) {
      if (overlap(slot(people[i]), slot(people[j]))) throw new Error(`${people[i].id} and ${people[j].id} overlap`);
    }
  }
  const boxes = layout.bands.flatMap((band) => band.segments);
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => { if (overlap(a, b)) throw new Error('two bands overlap'); }));
  for (const band of layout.bands) {
    for (const part of band.segments) {
      for (const id of part.people) {
        const s = slot(people.find((p) => p.id === id));
        if (s.minX < part.minX - E || s.maxX > part.maxX + E || s.minY < part.minY - E || s.maxY > part.maxY + E) throw new Error(`${id} is outside the band`);
      }
    }
  }
  const lines = pieces(layout);
  for (const piece of lines) {
    for (const p of people) if (overlap(piece, textBox(p))) throw new Error(`a ${piece.line.kind} of ${piece.line.family} crosses the name of ${p.id}`);
    for (const { title, generation } of layout.bands) {
      if (title && overlap(piece, { minX: title.x, maxX: title.x + title.width, minY: title.y, maxY: title.y + title.height })) throw new Error(`a ${piece.line.kind} of ${piece.line.family} crosses the title of ${generation}`);
    }
  }
  for (const { title, minX, maxX } of layout.bands) {
    if (!title) continue;
    if (title.x < minX - E || title.x + title.width > maxX + E) throw new Error('a title is wider than its band');
    const box = { minX: title.x, maxX: title.x + title.width, minY: title.y, maxY: title.y + title.height };
    for (const p of people) if (overlap(box, slot(p)) && !title.strip) throw new Error(`a title covers ${p.id}`);
    for (const p of people) if (overlap(box, textBox(p))) throw new Error(`a title covers the name of ${p.id}`);
  }
}

describe('layoutTree', () => {
  for (const [name, graph] of Object.entries(FAMILIES)) {
    for (const direction of DIRECTIONS) {
      it(`${name}, ${direction}: nothing overlaps and no line crosses a name or a title`, () => {
        for (const rtl of [false, true]) {
          for (const titles of ['side', 'strip']) {
            for (const more of [{}, { siblingScale: 1, ancestorSiblingScale: 1, detailRows: 3, markRow: true, labelScale: 1.4 }, { partnerSpacing: 0.6, branchSpacing: 0.6, rowSpacing: 0.6, alignment: 'leadingUniform', centerFocus: false }]) {
              check(layoutTree(graph, graph.rootId, { direction, rtl, titles, siblingGenerations: 6, ...more }));
            }
          }
        }
      });
    }
  }

  it('places everybody once', () => {
    for (const graph of Object.values(FAMILIES)) {
      const layout = layoutTree(graph, graph.rootId, { siblingGenerations: 6 });
      expect(layout.people.map((p) => p.id).sort()).toEqual(graph.nodes.map((n) => n.id).sort());
    }
  });

  it('stands neighbours as close as the reference does: 1.35 units at full size', () => {
    const layout = layoutTree(makeGraph('kid', [['dad', '+mum', ['kid']]]), 'kid');
    const at = Object.fromEntries(layout.people.map((p) => [p.id, p]));
    expect(at.mum.x - at.dad.x).toBeCloseTo(1.35, 2);
    expect((at.mum.x + at.dad.x) / 2).toBeCloseTo(at.kid.x, 5);
    expect(at.dad.x).toBeLessThan(at.mum.x);
  });

  it('puts the older generation above, and turns with the direction', () => {
    const graph = FAMILIES.couple.nodes && makeGraph('kid', [['dad', '+mum', ['kid']]]);
    const place = (direction, rtl) => Object.fromEntries(layoutTree(graph, 'kid', { direction, rtl }).people.map((p) => [p.id, p]));
    expect(place('topToBottom').dad.y).toBeGreaterThan(0);
    expect(place('bottomToTop').dad.y).toBeLessThan(0);
    expect(place('leftToRight').dad.x).toBeLessThan(0);
    expect(place('rightToLeft').dad.x).toBeGreaterThan(0);
    const mirrored = place('topToBottom', true);
    expect(mirrored.dad.x).toBeGreaterThan(mirrored.mum.x);
  });

  it('runs the bar between partners at body height, never through their names', () => {
    const layout = layoutTree(FAMILIES.halfSiblings, 'ben', { siblingGenerations: 6 });
    for (const line of layout.lines.filter((l) => l.kind === 'couple')) {
      const row = layout.people.filter((p) => line.people.includes(p.id));
      for (const p of row) expect(line.points[0].y).toBeGreaterThan(p.y - 0.05);
    }
  });

  it('joins every child to its family', () => {
    for (const graph of Object.values(FAMILIES)) {
      const layout = layoutTree(graph, graph.rootId, { siblingGenerations: 6 });
      for (const family of graph.families) {
        if (!family.parents.length) continue;
        for (const child of family.children) {
          expect(layout.lines.some((l) => l.kind === 'link' && l.family === family.id && l.child === child)).toBe(true);
        }
      }
    }
  });

  it('gives each household its own band and childless brothers and sisters a shared one', () => {
    const layout = layoutTree(FAMILIES.manyChildren, 'ben');
    const kids = layout.bands.find((band) => band.generation === 1);
    // kid0 and kid4 have partners; the others stand in runs between them.
    expect(kids.segments.map((s) => s.people.length)).toEqual([2, 3, 2, 6]);
    const joined = layoutTree(FAMILIES.manyChildren, 'ben', { segmentBands: false });
    expect(joined.bands.find((band) => band.generation === 1).segments).toHaveLength(1);
  });

  it('makes far generations smaller but keeps their names readable', () => {
    const layout = layoutTree(FAMILIES.deep, 'p0', { ancestorScaleStart: 3 });
    const size = (row) => layout.people.find((p) => p.generation === row && !p.id.startsWith('sib'));
    expect(size(-2).m).toBe(1);
    expect(size(-3).m).toBeCloseTo(1 / 2);
    expect(size(-4).m).toBeCloseTo(1 / 3, 1);
    expect(size(-6).ls).toBeGreaterThanOrEqual(0.8);
    expect(size(0).focus).toBe(true);
    expect(size(0).m).toBe(1);
  });

  it('leaves out brothers and sisters beyond the generations asked for', () => {
    const ids = (siblingGenerations) => layoutTree(FAMILIES.halfSiblings, 'ben', { siblingGenerations }).people.map((p) => p.id);
    expect(ids(0)).toContain('sis');
    expect(ids(0)).not.toContain('uncle');
    expect(ids(1)).toContain('uncle');
  });

  it('orders children by birth or by name', () => {
    const graph = makeGraph('dad', [['dad', '+mum', ['zed', 'amy', 'lou']]], { zed: { birthDate: '1950' }, amy: { birthDate: '1960' }, lou: { birthDate: '12 MAR 1940' } });
    const kids = (childSorting) => layoutTree(graph, 'dad', { childSorting }).people.filter((p) => p.generation === 1).sort((a, b) => a.x - b.x).map((p) => p.id);
    expect(kids('byBirthAsc')).toEqual(['lou', 'zed', 'amy']);
    expect(kids('byBirthDesc')).toEqual(['amy', 'zed', 'lou']);
    expect(kids('byName')).toEqual(['amy', 'lou', 'zed']);
    expect(birthYears(layoutTree(graph, 'dad').people)).toEqual({ from: 1940, to: 1960 });
  });

  it('keeps room for the signs of further relatives, clear of the title under the people', () => {
    const wanted = Object.assign(structuredClone(FAMILIES.manyChildren));
    for (const node of wanted.nodes) node.more = { parents: 0, families: 1 };
    for (const titles of ['side', 'strip']) {
      const layout = layoutTree(wanted, 'ben', { titles });
      for (const p of layout.people) {
        const band = layout.bands.find((one) => one.generation === p.generation);
        const sign = { minX: p.x - 0.1, maxX: p.x + 0.1, minY: p.y - p.down - 0.23, maxY: p.y - p.down - 0.03 };
        expect(sign.minY).toBeGreaterThanOrEqual(band.minY);
        const { title } = band;
        expect(overlap(sign, { minX: title.x, maxX: title.x + title.width, minY: title.y, maxY: title.y + title.height })).toBe(false);
      }
    }
  });

  it('drops the line to the children between the two partners, also with the outer ones', () => {
    const layout = layoutTree(FAMILIES.severalPartners, 'ben');
    const at = Object.fromEntries(layout.people.map((p) => [p.id, p]));
    for (const family of FAMILIES.severalPartners.families) {
      const [a, b] = family.parents.map((id) => at[id].x).sort((x, y) => x - y);
      const trunk = layout.lines.find((line) => line.kind === 'trunk' && line.family === family.id);
      expect(trunk.points[0].x).toBeGreaterThan(a);
      expect(trunk.points[0].x).toBeLessThan(b);
    }
  });

  it('answers with nothing for a person who is not in the tree', () => {
    expect(layoutTree({ nodes: [], families: [] }, 'x').people).toEqual([]);
    expect(layoutTree(null, 'x').people).toEqual([]);
  });

  it('lays out a large tree quickly and without overlaps', () => {
    const graph = bigGraph(830);
    expect(graph.nodes.length).toBeGreaterThan(800);
    const start = performance.now();
    const layout = layoutTree(graph, 'r', { siblingGenerations: 6 });
    expect(performance.now() - start).toBeLessThan(1500);
    check(layout);
  });
});
