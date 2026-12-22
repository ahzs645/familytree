/**
 * Places a family tree on a plane. Pure geometry: no React, no pixels of any
 * particular screen, so it can be tested and reused on every platform.
 *
 * Work happens on two abstract axes. "Breadth" runs along a generation, "depth"
 * from one generation to the next; the orientation and the reading direction
 * only decide how those map to x and y at the end. Subtrees are packed by
 * their outlines (one extent per generation), so a wide branch slides over a
 * shallow neighbour instead of pushing the whole tree apart.
 */
import type { Family, FamilyModel } from '@/data/family';

export type TreeMode = 'hourglass' | 'ancestors' | 'descendants';
export type TreeOrientation = 'vertical' | 'sideways';

export interface TreeOptions {
  mode: TreeMode;
  orientation: TreeOrientation;
  rtl: boolean;
  ancestorDepth: number;
  descendantDepth: number;
  /** "up:<person>" and "down:<person>" keys that override the depth limits. */
  expanded: ReadonlySet<string>;
  collapsed: ReadonlySet<string>;
}

export interface Toggle {
  /** Relatives one step further in that direction. */
  count: number;
  open: boolean;
}

export interface TreeNode {
  key: string;
  personId: string;
  role: 'root' | 'person' | 'partner';
  /** 0 for the root, negative for ancestors, positive for descendants. */
  generation: number;
  x: number;
  y: number;
  up?: Toggle;
  down?: Toggle;
  /** Already drawn elsewhere, for example after a marriage between cousins. */
  repeated: boolean;
}

/**
 * One piece of connector: a box of which some edges are drawn, with at most one
 * rounded corner. Plain boxes stay sharp at every zoom and cost no bitmap.
 */
export interface TreeLink {
  key: string;
  generation: number;
  x: number;
  y: number;
  width: number;
  height: number;
  edges: readonly ('top' | 'bottom' | 'left' | 'right')[];
  corner?: 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';
  /** Adoptive, foster or step link. */
  faint: boolean;
}

export interface TreeBand {
  generation: number;
  /** Along the depth axis: y when vertical, x when sideways. */
  start: number;
  size: number;
}

export interface TreeLayout {
  nodes: TreeNode[];
  links: TreeLink[];
  bands: TreeBand[];
  width: number;
  height: number;
  card: { width: number; height: number };
  root: { x: number; y: number };
  orientation: TreeOrientation;
}

export const LINE = 2;
const PADDING = 80;

const METRICS = {
  vertical: { width: 104, height: 108, sibling: 12, partner: 12, branch: 32, generation: 56 },
  sideways: { width: 172, height: 52, sibling: 10, partner: 6, branch: 20, generation: 52 },
} as const;

interface Placed {
  key: string;
  personId: string;
  role: TreeNode['role'];
  generation: number;
  at: number;
  up?: Toggle;
  down?: Toggle;
  repeated: boolean;
}

interface Join {
  key: string;
  /** Generation of the parents' row and of the children's row. */
  from: number;
  to: number;
  /** Breadth of the point the line leaves from, and of the child it reaches. */
  anchor: number;
  child: number;
  /** Leaves from the line between two partners rather than from a card edge. */
  couple: boolean;
  faint: boolean;
}

interface Couple {
  key: string;
  generation: number;
  a: number;
  b: number;
}

/** A packed branch. Everything inside is relative to its own origin card. */
interface Branch {
  cards: Placed[];
  joins: Join[];
  couples: Couple[];
  low: number[];
  high: number[];
}

function moved(branch: Branch, by: number): Branch {
  if (!by) return branch;
  return {
    cards: branch.cards.map((card) => ({ ...card, at: card.at + by })),
    joins: branch.joins.map((join) => ({ ...join, anchor: join.anchor + by, child: join.child + by })),
    couples: branch.couples.map((couple) => ({ ...couple, a: couple.a + by, b: couple.b + by })),
    low: branch.low.map((value) => value + by),
    high: branch.high.map((value) => value + by),
  };
}

/** The smallest shift that keeps `next` clear of everything already packed. */
function clearance(high: number[], next: Branch, gap: number): number {
  let shift = -Infinity;
  const shared = Math.min(high.length, next.low.length);
  for (let i = 0; i < shared; i += 1) shift = Math.max(shift, high[i]! - next.low[i]! + gap);
  return shift === -Infinity ? 0 : shift;
}

export function layoutTree(model: FamilyModel, rootId: string, options: TreeOptions): TreeLayout {
  const { mode, orientation, rtl } = options;
  const vertical = orientation === 'vertical';
  const metric = METRICS[orientation];
  const breadth = vertical ? metric.width : metric.height;
  const depth = vertical ? metric.height : metric.width;
  const step = depth + metric.generation;
  const half = breadth / 2;

  const isOpen = (key: string, level: number, limit: number) => (
    options.expanded.has(key) || (level < limit && !options.collapsed.has(key))
  );

  // -- Descendants --

  const drawnFamilies = new Set<string>();

  function down(id: string, generation: number, path: string): Branch {
    const key = `${path}/${id}`;
    const families = model.ownFamilies(id);
    const childCount = new Set(families.flatMap((family) => family.children)).size;
    const open = childCount > 0 && isOpen(`down:${id}`, generation, options.descendantDepth);

    const self: Placed = { key, personId: id, role: generation === 0 ? 'root' : 'person', generation, at: 0, repeated: false };
    if (childCount) self.down = { count: childCount, open };
    const branch: Branch = { cards: [self], joins: [], couples: [], low: [-half], high: [half] };

    let edge = 0;
    const groups: { family: Family; anchor: number; couple: boolean }[] = [];
    for (const family of families) {
      const partner = model.partnerIn(family, id);
      if (!partner) {
        groups.push({ family, anchor: 0, couple: false });
        continue;
      }
      const previous = edge;
      edge += breadth + metric.partner;
      branch.cards.push({
        key: `${key}+${family.id}`, personId: partner.id, role: 'partner', generation, at: edge, repeated: false,
      });
      branch.couples.push({ key: `${key}=${family.id}`, generation, a: previous, b: edge });
      groups.push({ family, anchor: (previous + edge) / 2, couple: true });
    }
    branch.high[0] = edge + half;
    if (!open) return branch;

    // Pack the children of every marriage in one row, in order.
    const row: { branch: Branch; at: number; group: (typeof groups)[number]; childId: string }[] = [];
    const high: number[] = [];
    for (const group of groups) {
      if (drawnFamilies.has(group.family.id)) {
        self.repeated = true;
        continue;
      }
      drawnFamilies.add(group.family.id);
      group.family.children.forEach((childId, index) => {
        const child = down(childId, generation + 1, key);
        const gap = index === 0 && row.length ? metric.branch : metric.sibling;
        const at = row.length ? clearance(high, child, gap) : 0;
        child.high.forEach((value, level) => {
          high[level] = Math.max(high[level] ?? -Infinity, value + at);
        });
        row.push({ branch: child, at, group, childId });
      });
    }
    if (!row.length) {
      if (self.down) self.down = undefined;
      return branch;
    }

    const used = groups.filter((group) => row.some((entry) => entry.group === group));
    const middle = used.reduce((sum, group) => sum + group.anchor, 0) / used.length;
    const shift = middle - (row[0]!.at + row[row.length - 1]!.at) / 2;
    for (const { branch: child, at, group, childId } of row) {
      const placed = moved(child, at + shift);
      branch.cards.push(...placed.cards);
      branch.couples.push(...placed.couples);
      branch.joins.push(...placed.joins, {
        key: `${key}>${group.family.id}>${childId}`,
        from: generation,
        to: generation + 1,
        anchor: group.anchor,
        child: at + shift,
        couple: group.couple,
        faint: group.family.otherChildren.has(childId),
      });
      placed.low.forEach((value, level) => {
        branch.low[level + 1] = Math.min(branch.low[level + 1] ?? Infinity, value);
      });
      placed.high.forEach((value, level) => {
        branch.high[level + 1] = Math.max(branch.high[level + 1] ?? -Infinity, value);
      });
    }
    return branch;
  }

  // -- Ancestors --

  const climbed = new Set<string>();

  function up(id: string, generation: number, path: string, trail: ReadonlySet<string>): Branch {
    const key = `${path}^${id}`;
    const [family] = model.parentFamilies(id);
    const parents = (family?.partners ?? []).filter((parent) => !trail.has(parent));
    const repeated = climbed.has(id);
    const level = -generation;
    const wanted = isOpen(`up:${id}`, level, options.ancestorDepth);
    const open = parents.length > 0 && wanted && (!repeated || options.expanded.has(`up:${id}`));
    climbed.add(id);

    const self: Placed = { key, personId: id, role: generation === 0 ? 'root' : 'person', generation, at: 0, repeated };
    if (parents.length) self.up = { count: parents.length, open };
    const branch: Branch = { cards: [self], joins: [], couples: [], low: [-half], high: [half] };
    if (!open || !family) return branch;

    const nextTrail = new Set(trail).add(id);
    const above = parents.map((parent) => up(parent, generation - 1, key, nextTrail));
    const gap = metric.partner;
    const offsets = [0];
    if (above[1]) offsets.push(clearance(above[0]!.high, above[1], gap));
    const centre = (offsets[0]! + offsets[offsets.length - 1]!) / 2;

    above.forEach((parent, index) => {
      const placed = moved(parent, offsets[index]! - centre);
      branch.cards.push(...placed.cards);
      branch.couples.push(...placed.couples);
      branch.joins.push(...placed.joins);
      placed.low.forEach((value, i) => {
        branch.low[i + 1] = Math.min(branch.low[i + 1] ?? Infinity, value);
      });
      placed.high.forEach((value, i) => {
        branch.high[i + 1] = Math.max(branch.high[i + 1] ?? -Infinity, value);
      });
    });
    if (above.length > 1) {
      branch.couples.push({ key: `${key}=${family.id}`, generation: generation - 1, a: offsets[0]! - centre, b: offsets[1]! - centre });
    }
    branch.joins.push({
      key: `${key}<${family.id}`,
      from: generation - 1,
      to: generation,
      anchor: 0,
      child: 0,
      couple: above.length > 1,
      faint: family.otherChildren.has(id),
    });
    return branch;
  }

  // -- Put the halves together --

  const parts: Branch[] = [];
  if (mode !== 'ancestors') parts.push(down(rootId, 0, ''));
  if (mode !== 'descendants') {
    const ancestors = up(rootId, 0, '', new Set());
    if (mode === 'hourglass') {
      const [rootCard, ...rest] = ancestors.cards;
      parts[0]!.cards[0]!.up = rootCard!.up;
      ancestors.cards = rest;
    }
    parts.push(ancestors);
  }
  const cards = parts.flatMap((part) => part.cards);
  const joins = parts.flatMap((part) => part.joins);
  const couples = parts.flatMap((part) => part.couples);

  // -- Map breadth and depth to x and y --

  // A pedigree on its side starts at the reading edge and grows away from it.
  const outward = mode === 'ancestors' && !vertical ? -1 : 1;
  const depthSign = vertical ? 1 : outward * (rtl ? -1 : 1);
  const breadthSign = vertical && rtl ? -1 : 1;
  const depthAt = (generation: number) => generation * step * depthSign;

  const generations = cards.map((card) => card.generation);
  const depths = [Math.min(...generations), Math.max(...generations)].map(depthAt);
  const minBreadth = Math.min(...cards.map((card) => card.at * breadthSign)) - half;
  const maxBreadth = Math.max(...cards.map((card) => card.at * breadthSign)) + half;
  const minDepth = Math.min(...depths) - depth / 2;
  const maxDepth = Math.max(...depths) + depth / 2;

  const b = (value: number) => value * breadthSign - minBreadth + PADDING;
  const d = (value: number) => value - minDepth + PADDING;
  const point = (at: number, along: number) => (vertical ? { x: b(at), y: d(along) } : { x: d(along), y: b(at) });

  const nodes = cards.map(({ at, ...card }): TreeNode => {
    const centre = point(at, depthAt(card.generation));
    return { ...card, x: centre.x - metric.width / 2, y: centre.y - metric.height / 2 };
  });

  const links: TreeLink[] = [];
  const straight = (key: string, generation: number, faint: boolean, from: { x: number; y: number }, to: { x: number; y: number }) => {
    const alongX = Math.abs(from.x - to.x) >= Math.abs(from.y - to.y);
    links.push({
      key,
      generation,
      faint,
      x: Math.min(from.x, to.x) - LINE / 2,
      y: Math.min(from.y, to.y) - LINE / 2,
      width: alongX ? Math.abs(from.x - to.x) + LINE : LINE,
      height: alongX ? LINE : Math.abs(from.y - to.y) + LINE,
      edges: alongX ? ['top'] : ['left'],
    });
  };

  for (const couple of couples) {
    const row = depthAt(couple.generation);
    straight(couple.key, couple.generation, false, point(couple.a, row), point(couple.b, row));
  }

  const trunks = new Set<string>();
  for (const join of joins) {
    const parentRow = depthAt(join.from);
    const childRow = depthAt(join.to);
    const toward = Math.sign(childRow - parentRow) || 1;
    const parentEdge = parentRow + (join.couple ? 0 : (toward * depth) / 2);
    const childEdge = childRow - (toward * depth) / 2;
    const bend = childEdge - (toward * metric.generation) / 2;

    if (Math.abs(join.anchor - join.child) < 1) {
      straight(join.key, join.to, join.faint, point(join.anchor, parentEdge), point(join.child, childEdge));
      continue;
    }
    const trunk = `${join.from}:${join.anchor}`;
    if (!trunks.has(trunk)) {
      trunks.add(trunk);
      straight(`${join.key}|`, join.to, false, point(join.anchor, parentEdge), point(join.anchor, bend));
    }
    // From the bend sideways to the child's column, then on to the child.
    const turn = point(join.anchor, bend);
    const end = point(join.child, childEdge);
    const left = Math.min(turn.x, end.x);
    const top = Math.min(turn.y, end.y);
    const endRight = end.x > turn.x;
    const endBelow = end.y > turn.y;
    const box = {
      key: join.key,
      generation: join.to,
      faint: join.faint,
      x: left - LINE / 2,
      y: top - LINE / 2,
      width: Math.abs(turn.x - end.x) + LINE,
      height: Math.abs(turn.y - end.y) + LINE,
    };
    if (vertical) {
      links.push({ ...box, edges: ['top', endRight ? 'right' : 'left'], corner: endRight ? 'topRight' : 'topLeft' });
    } else {
      links.push({
        ...box,
        edges: [endRight ? 'left' : 'right', endBelow ? 'bottom' : 'top'],
        corner: endBelow ? (endRight ? 'bottomLeft' : 'bottomRight') : (endRight ? 'topLeft' : 'topRight'),
      });
    }
  }

  const bands: TreeBand[] = [...new Set(generations)].sort((m, n) => m - n).map((generation) => ({
    generation,
    start: d(depthAt(generation)) - step / 2,
    size: step,
  }));

  const breadthSize = maxBreadth - minBreadth + PADDING * 2;
  const depthSize = maxDepth - minDepth + PADDING * 2;
  return {
    nodes,
    links,
    bands,
    width: vertical ? breadthSize : depthSize,
    height: vertical ? depthSize : breadthSize,
    card: { width: metric.width, height: metric.height },
    root: point(0, 0),
    orientation,
  };
}

/** The colour step of a generation: 0 for the root, then outwards both ways. */
export const bandIndex = (generation: number) => Math.abs(generation) % 6;
