/**
 * Where everybody stands: a family graph in, positions, connecting lines and
 * generation bands out, all in units (see units.js). No drawing here.
 *
 *   graph    { rootId, nodes: [{ id, person, roles, more, … }],
 *              families: [{ id, parents: [id…], children: [id…] }] }
 *   options  see LAYOUT_DEFAULTS
 *
 * The method: the focus person's own household is placed first with everybody
 * below it, then brothers and sisters beside it, then the parents above, each
 * with their own household, and so on upwards. Every piece knows how far it
 * reaches on each generation, and a new piece is pushed outwards only as far as
 * it must be to stay clear on all of them.
 *
 * Internally positions are (u, v): u runs along a generation, v towards the
 * older ones. `toBoard` turns that into the chosen direction at the very end.
 */
import { compareGenealogyDates, gregorianDateText } from '../genealogyDate.js';
import { PIN, pinsOf } from './pins.js';
import { routeFamilies } from './routes.js';
import { BAND, FIGURE_HALF, FOCUS, MIN_FIGURE_SCALE, MIN_LABEL_SCALE, TEXT, TITLE } from './units.js';

export const LAYOUT_DEFAULTS = {
  direction: 'topToBottom',
  /** Mirrors the board, so that the first person is on the right. */
  rtl: false,
  siblingGenerations: 1,
  /** Generation at which people get smaller: 1/2, 1/3, … (0 = never). */
  ancestorScaleStart: 3,
  descendantScaleStart: 2,
  /** Size of brothers and sisters beside the line of descent. */
  siblingScale: 0.6,
  ancestorSiblingScale: 0.6,
  personWidth: 1,
  partnerSpacing: 1,
  branchSpacing: 1,
  rowSpacing: 1.1,
  childSorting: 'byBirthAsc',
  alignment: 'centered',
  /** Brothers and sisters on both sides of the focus person, or all on one. */
  centerFocus: true,
  segmentBands: true,
  /** 'side' keeps a column free for the generation's name, 'strip' a line under the people. */
  titles: 'side',
  /** Leave room for the signs of relatives who are not drawn; `expandedIds` are opened ones. */
  furtherPeople: true,
  expandedIds: null,
  /** Lines of text under each name, and whether a row of small marks follows. */
  detailRows: 1,
  markRow: false,
  labels: true,
  labelScale: 1,
};

const isMale = (node) => node?.person?.gender === 0;
const isFemale = (node) => node?.person?.gender === 1;

export function layoutTree(graph, rootId = graph?.rootId, choices = {}) {
  const o = { ...LAYOUT_DEFAULTS, ...choices };
  const source = new Map();
  for (const node of graph?.nodes || []) {
    const id = node.id || node.person?.recordName;
    if (id) source.set(id, { ...node, id });
  }
  if (!source.has(rootId)) return emptyLayout(o);

  const families = (graph.families || []).map((family) => ({
    id: family.id,
    parents: (family.parents || []).filter((id) => source.has(id)),
    children: (family.children || []).filter((id) => source.has(id)),
    data: family,
  }));
  const familiesOf = groupBy(families, (family) => family.parents);
  const parentFamilies = groupBy(families, (family) => family.children);

  const lineage = new Set();
  (function climb(id) {
    if (lineage.has(id)) return;
    lineage.add(id);
    for (const family of parentFamilies.get(id) || []) family.parents.forEach(climb);
  }(rootId));

  const people = new Map();
  const usedFamilies = new Set();
  const waiting = [];
  const birthOrder = sorter(o.childSorting, source);
  const direction = DIRECTIONS[o.direction] || DIRECTIONS.topToBottom;

  // --- one person -----------------------------------------------------------
  const rowScale = (row) => {
    const start = row < 0 ? o.ancestorScaleStart : o.descendantScaleStart;
    const distance = Math.abs(row);
    return start > 0 && distance >= start ? 1 / (distance - start + 2) : 1;
  };

  const add = (id, row, { sibling = false, group, blood }) => {
    const node = source.get(id);
    const focus = id === rootId;
    const shrink = sibling ? (row === 0 ? o.siblingScale : o.ancestorSiblingScale) : 1;
    const m = focus ? 1 : Math.max(MIN_FIGURE_SCALE, rowScale(row) * shrink);
    const ls = Math.max(MIN_LABEL_SCALE, m) * o.labelScale;
    const side = 0.025 + 0.15 * m ** 1.5 * o.partnerSpacing;
    const label = o.labels ? 1.29 * ls : 0;
    let width = Math.max(m * o.personWidth + side * 2, label + 0.06);
    const rows = o.labels ? 2 * TEXT.nameLine + o.detailRows * TEXT.detailLine : 0;
    const textHeight = (rows + (o.markRow ? TEXT.iconRow : 0)) * ls;
    let up = 0.5 * m;
    let down = (o.labels || o.markRow ? TEXT.top * m : 0.3 * m) + textHeight + 0.02;
    if (focus) {
      const plate = Math.max(FOCUS.radius, (0.55 + down) / 2 + 0.06, width / 2);
      const middle = Math.min(FOCUS.shift, 0.58 - plate);
      width = Math.max(width, plate * 2 + 0.04);
      up = plate + middle;
      down = plate - middle;
      node.plate = { radius: plate, shift: middle };
    }
    const person = {
      ...node, id, generation: row, focus, blood, group, m, ls, width, up, down,
      labelWidth: focus ? Math.min(width - 0.34, 1.6 * ls) : width - 0.06,
      half: FIGURE_HALF * m * o.personWidth,
      u: 0,
      ...direction.extents({ width, up, down, half: FIGURE_HALF * m * o.personWidth, reach: 0.06 * m }),
    };
    people.set(id, person);
    return person;
  };

  // --- a household: somebody, their partners and everybody below ------------
  const visibleUnions = (id, except) => (familiesOf.get(id) || [])
    .filter((family) => family !== except && !usedFamilies.has(family) && !(lineageFamily(family) && family !== except));
  // A family that leads down to an ancestor (or to the focus person) belongs to
  // the climb; it is never opened from above.
  const lineageFamily = (family) => family.children.some((id) => lineage.has(id));

  const chain = (id, row, info, outward, except = null) => {
    const left = [];
    const right = [];
    const unions = [];
    const push = (family, inner, side) => {
      usedFamilies.add(family);
      const partnerId = family.parents.find((parent) => parent !== inner);
      const partner = partnerId && !people.has(partnerId) && !lineage.has(partnerId)
        ? add(partnerId, row, { ...info, sibling: info.sibling, blood: false })
        : null;
      const list = side < 0 ? left : right;
      if (partner) {
        list.push(partner.id);
        if (parentFamilies.has(partner.id)) waiting.push({ id: partner.id, row, side });
      }
      const union = { family, anchor: inner, partner: partner?.id || null, side };
      unions.push(union);
      if (partner) for (const other of visibleUnions(partner.id, family)) push(other, partner.id, side);
      return union;
    };
    const self = source.get(id);
    const first = outward || (isFemale(self) ? -1 : 1);
    visibleUnions(id, except).forEach((family, index) => {
      if (usedFamilies.has(family)) return;
      push(family, id, outward || (index % 2 ? -first : first));
    });
    return { order: [...left.reverse(), id, ...right], unions };
  };

  const rowBlock = (order, row) => {
    const block = new Block();
    let at = 0;
    order.forEach((id, index) => {
      const person = people.get(id);
      if (index) at += people.get(order[index - 1]).after + person.before;
      block.place(id, at, row, person);
    });
    return block;
  };

  const unionTrunk = (order, block, union) => {
    if (!union.partner) return block.at.get(union.anchor);
    const index = order.indexOf(union.partner);
    const inner = order[index - union.side];
    return middleOf(people, block, inner, union.partner);
  };

  const household = (id, row, info, outward = 0) => {
    add(id, row, info);
    const { order, unions } = chain(id, row, info, outward);
    const block = rowBlock(order, row);
    const groups = unions
      .map((union) => ({ trunk: unionTrunk(order, block, union), children: childrenOf(union.family) }))
      .filter((group) => group.children.length)
      .sort((a, b) => a.trunk - b.trunk);
    if (!groups.length) return block;

    const below = new Block();
    const middles = [];
    for (const group of groups) {
      const kids = new Block();
      const ids = group.children.filter((child) => !people.has(child));
      for (const child of ids) {
        if (people.has(child)) continue;
        const part = household(child, row + 1, {
          group: hasHousehold(child) ? `own:${child}` : `children:${group.children[0]}`, blood: info.blood, sibling: false,
        });
        kids.append(part, 1, gapAt);
      }
      if (!kids.at.size) continue;
      const placed = ids.filter((child) => kids.at.has(child));
      const middle = (kids.at.get(placed[0]) + kids.at.get(placed.at(-1))) / 2;
      const shift = below.append(kids, 1, gapAt);
      middles.push({ middle: middle + shift, trunk: group.trunk });
    }
    if (!middles.length) return block;
    const shift = middles.reduce((sum, { middle, trunk }) => sum + trunk - middle, 0) / middles.length;
    block.merge(below, shift);
    return block;
  };

  const childrenOf = (family) => family.children
    .filter((id) => !people.has(id) && !lineage.has(id))
    .sort(birthOrder);

  /** Somebody with a partner or children to draw gets a band of their own. */
  const hasHousehold = (id) => (familiesOf.get(id) || []).some((family) => (
    !usedFamilies.has(family) && [...family.parents, ...family.children].some((other) => other !== id && !people.has(other))
  ));

  const gapAt = (a, b) => {
    if (a.group === b.group) return 0;
    const scale = Math.max(0.6, rowScale(a.generation));
    return 2 * BAND.padSide * scale + Math.max(0.05, BAND.gap + (o.branchSpacing - 1) * 0.6 * scale);
  };

  // --- brothers and sisters beside, parents above ----------------------------
  const climb = (block, id, row, outward) => {
    const family = (parentFamilies.get(id) || []).find((candidate) => !usedFamilies.has(candidate));
    if (!family) return;
    usedFamilies.add(family);
    const group = `row:${family.id}`;
    const blood = people.get(id).blood;
    const parents = family.parents.filter((parent) => !people.has(parent))
      .sort((a, b) => parentSide(source.get(a)) - parentSide(source.get(b)));
    const fans = parents.map((parent, index) => {
      const side = parents.length === 1 ? (isFemale(source.get(parent)) ? 1 : -1) : (index ? 1 : -1);
      add(parent, row - 1, { group, blood });
      const { order, unions } = chain(parent, row - 1, { group, blood }, side, family);
      return { id: parent, side, block: rowBlock(order, row - 1), unions };
    });

    const showSiblings = Math.abs(row) <= o.siblingGenerations;
    const own = people.get(id).group;
    const seat = (child) => household(child, row, { sibling: true, group: hasHousehold(child) ? `own:${child}` : own, blood });
    const beside = (children, side) => {
      for (const child of side < 0 ? [...children].reverse() : children) {
        if (!people.has(child)) block.append(seat(child), side, gapAt);
      }
    };
    if (showSiblings) {
      const full = childrenOf(family);
      let before = outward < 0 ? full : [];
      let after = outward > 0 ? full : [];
      if (!outward) {
        const all = [...full, id].sort(birthOrder);
        const at = o.centerFocus ? all.indexOf(id) : all.length - 1;
        before = all.slice(0, at);
        after = all.slice(at + 1);
      }
      beside(before, -1);
      beside(after, 1);
      for (const fan of fans) {
        for (const union of fan.unions) beside(childrenOf(union.family), outward || fan.side);
      }
    }

    fans.forEach((fan) => climb(fan.block, fan.id, row - 1, fans.length === 1 ? 0 : fan.side));
    raise(block, id, row, fans, outward);
  };

  /** Put the parents over `id`, far enough apart that nothing below is touched. */
  const raise = (block, id, row, fans, outward) => {
    if (!fans.length) return;
    const target = block.at.get(id);
    const above = new Block();
    if (fans.length === 1) {
      above.merge(fans[0].block, -fans[0].block.at.get(fans[0].id));
    } else {
      const [left, right] = fans;
      const pair = new Block();
      pair.merge(left.block, 0);
      let offset = pair.clearance(right.block, 1, gapAt);
      const a = people.get(left.id);
      const b = people.get(right.id);
      const spread = (extra) => {
        const place = offset + extra;
        const middle = (left.block.at.get(left.id) + a.after + place + right.block.at.get(right.id) - b.before) / 2;
        return { left: -middle, right: place - middle };
      };
      // People of the parents' households on this row or below (cousins) must
      // stand outside everybody already here.
      let extra = 0;
      for (let round = 0; round < 6; round += 1) {
        const { left: dl, right: dr } = spread(extra);
        const need = Math.max(
          left.block.overlap(block, dl + target, gapAt, -1, (at) => at >= row),
          right.block.overlap(block, dr + target, gapAt, 1, (at) => at >= row),
        );
        if (need <= 1e-6) break;
        extra += need * 2;
      }
      const at = spread(extra);
      above.merge(left.block, at.left);
      above.merge(right.block, at.right);
    }
    // Rows above that are already taken (the focus person's own ancestors when a
    // partner's parents are opened) push the new parents outwards; their line
    // then takes a turn.
    let shift = target;
    for (let round = 0; round < 6; round += 1) {
      const need = above.overlap(block, shift, gapAt, outward || 1, (at) => at < row, true);
      if (need <= 1e-6) break;
      shift += need * (outward || 1);
    }
    block.merge(above, shift);
  };

  const board = household(rootId, 0, { group: `row:${rootId}`, blood: true });
  climb(board, rootId, 0, 0);
  for (let index = 0; index < waiting.length; index += 1) {
    const { id, row, side } = waiting[index];
    if (board.at.has(id)) climb(board, id, row, side);
  }
  const origin = board.at.get(rootId);
  for (const [id, u] of board.at) people.get(id).u = u - origin;
  for (const id of people.keys()) if (!board.at.has(id)) people.delete(id);

  settle(people, gapAt);

  return finish({ people, families, rootId, o, direction });
}

// --- pieces ------------------------------------------------------------------

/** People with their places, and how far they reach on each generation. */
class Block {
  constructor() {
    this.at = new Map();
    this.rows = new Map();
  }

  place(id, u, row, person) {
    this.at.set(id, u);
    this.reach(row, { min: u - person.before, max: u + person.after, minBy: person, maxBy: person });
  }

  reach(row, extent) {
    const current = this.rows.get(row);
    if (!current) {
      this.rows.set(row, { ...extent });
      return;
    }
    if (extent.min < current.min) { current.min = extent.min; current.minBy = extent.minBy; }
    if (extent.max > current.max) { current.max = extent.max; current.maxBy = extent.maxBy; }
  }

  merge(other, shift) {
    for (const [id, u] of other.at) this.at.set(id, u + shift);
    for (const [row, extent] of other.rows) {
      this.reach(row, { ...extent, min: extent.min + shift, max: extent.max + shift });
    }
  }

  /** Shift that puts `other` just past this block, on the side given. */
  clearance(other, side, gapAt) {
    let shift = -Infinity;
    for (const [row, theirs] of other.rows) {
      const mine = this.rows.get(row);
      if (!mine) continue;
      shift = Math.max(shift, side > 0
        ? mine.max - theirs.min + gapAt(mine.maxBy, theirs.minBy)
        : theirs.max - mine.min + gapAt(mine.minBy, theirs.maxBy));
    }
    return Number.isFinite(shift) ? shift * side : 0;
  }

  append(other, side, gapAt) {
    const shift = this.rows.size ? this.clearance(other, side, gapAt) : 0;
    this.merge(other, shift);
    return shift;
  }

  /**
   * How much further this block, moved by `shift`, must go to clear `other` on
   * the generations `within` accepts. `either` is content with either side.
   */
  overlap(other, shift, gapAt, side, within, either = false) {
    let need = 0;
    for (const [row, mine] of this.rows) {
      const theirs = other.rows.get(row);
      if (!theirs || !within(row)) continue;
      const toRight = theirs.max + gapAt(theirs.maxBy, mine.minBy) - (mine.min + shift);
      const toLeft = mine.max + shift + gapAt(mine.maxBy, theirs.minBy) - theirs.min;
      if (either && (toRight <= 1e-6 || toLeft <= 1e-6)) continue;
      need = Math.max(need, side > 0 ? toRight : toLeft);
    }
    return need;
  }
}

function middleOf(people, block, a, b) {
  const [left, right] = block.at.get(a) < block.at.get(b) ? [a, b] : [b, a];
  return (block.at.get(left) + people.get(left).after + block.at.get(right) - people.get(right).before) / 2;
}

/** A last sweep along each row for the rare tree the packing above cannot seat. */
function settle(people, gapAt) {
  const rows = groupBy([...people.values()], (person) => [person.generation]);
  for (const row of rows.values()) {
    row.sort((a, b) => a.u - b.u);
    for (let index = 1; index < row.length; index += 1) {
      const a = row[index - 1];
      const b = row[index];
      b.u = Math.max(b.u, a.u + a.after + b.before + gapAt(a, b));
    }
  }
}

const parentSide = (node) => (isMale(node) ? 0 : isFemale(node) ? 2 : 1);

function groupBy(list, keysOf) {
  const map = new Map();
  for (const item of list) {
    for (const key of keysOf(item)) {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }
  }
  return map;
}

function sorter(mode, source) {
  const person = (id) => source.get(id)?.person || {};
  const byName = (a, b) => String(person(a).fullName || '').localeCompare(String(person(b).fullName || ''));
  if (mode === 'byName') return byName;
  const sign = mode === 'byBirthDesc' ? -1 : 1;
  // People without a date keep the order of the file, after everybody with one.
  return (a, b) => {
    const da = person(a).birthDate;
    const db = person(b).birthDate;
    if (!da || !db) return (da ? 0 : 1) - (db ? 0 : 1);
    return sign * compareGenealogyDates(da, db);
  };
}

// --- directions ----------------------------------------------------------------

/**
 * `extents` says how far a person reaches along (before, after) and across
 * (older, younger) a generation, and where lines may touch them.
 */
const DIRECTIONS = {
  topToBottom: {
    vertical: true,
    toBoard: (u, v) => [u, v],
    extents: ({ width, up, down, half, reach }) => ({
      before: width / 2, after: width / 2, older: up, younger: down,
      touch: { before: half, after: half, older: reach, younger: down },
    }),
  },
  bottomToTop: {
    vertical: true,
    toBoard: (u, v) => [u, -v],
    extents: ({ width, up, down, half, reach }) => ({
      before: width / 2, after: width / 2, older: down, younger: up,
      touch: { before: half, after: half, older: down, younger: reach },
    }),
  },
  leftToRight: {
    vertical: false,
    toBoard: (u, v) => [-v, -u],
    extents: ({ width, up, down, half, reach }) => ({
      before: up + 0.06, after: down + 0.06, older: width / 2, younger: width / 2,
      touch: { before: reach, after: down, older: half, younger: half },
    }),
  },
  rightToLeft: {
    vertical: false,
    toBoard: (u, v) => [v, -u],
    extents: ({ width, up, down, half, reach }) => ({
      before: up + 0.06, after: down + 0.06, older: width / 2, younger: width / 2,
      touch: { before: reach, after: down, older: half, younger: half },
    }),
  },
};

// --- rows, bands and lines -------------------------------------------------------

function finish({ people, families, rootId, o, direction }) {
  const list = [...people.values()];
  const generations = [...new Set(list.map((person) => person.generation))].sort((a, b) => a - b);
  const byRow = new Map(generations.map((row) => [row, list.filter((p) => p.generation === row).sort((a, b) => a.u - b.u)]));

  const uniform = o.alignment.endsWith('Uniform');
  const deepest = {
    older: Math.max(...list.map((p) => p.older)),
    younger: Math.max(...list.map((p) => p.younger)),
  };
  const titled = o.titles !== 'none';
  const strip = titled && o.titles === 'strip' && direction.vertical ? TITLE.strip : 0;
  const rows = new Map();
  for (const row of generations) {
    const members = byRow.get(row);
    const m = Math.max(...members.map((p) => p.m));
    for (const person of members) person.dv = alignmentShift(o.alignment, person, m, members, direction.vertical);
    // The signs for further relatives hang below the text on the lower side.
    const lower = o.direction === 'bottomToTop' ? 'older' : 'younger';
    const pad = (person, side) => (direction.vertical && side === lower && o.furtherPeople && pinsOf(person, o.expandedIds?.has(person.id))[side] ? PIN.room : side === 'older' ? BAND.padTop : BAND.padBottom);
    const extent = (side, shift) => Math.max(...members.map((p) => p[side] + shift * p.dv + pad(p, side)), uniform ? deepest[side] + (side === 'older' ? BAND.padTop : BAND.padBottom) : 0);
    rows.set(row, {
      generation: row,
      m,
      older: extent('older', 1) + (lower === 'older' ? strip : 0),
      younger: extent('younger', -1) + (lower === 'younger' ? strip : 0),
      v: 0,
    });
  }

  // Bands along each row, broken where one household ends and another begins.
  const segments = new Map();
  for (const row of generations) {
    const parts = [];
    for (const person of byRow.get(row)) {
      const last = parts.at(-1);
      if (last && (!o.segmentBands || last.group === person.group)) {
        last.max = Math.max(last.max, person.u + person.after);
        last.blood ||= person.blood;
        last.people.push(person.id);
      } else {
        parts.push({ group: person.group, min: person.u - person.before, max: person.u + person.after, blood: person.blood, people: [person.id] });
      }
    }
    const pad = BAND.padSide * Math.max(0.6, rows.get(row).m);
    for (const part of parts) { part.min -= pad; part.max += pad; }
    segments.set(row, parts);
  }

  // The generation's name has a place of its own at the start of its row.
  const titles = new Map();
  if (titled) {
    for (const row of generations) {
      const first = segments.get(row)[0];
      const size = Math.max(0.8, rows.get(row).m);
      const length = (direction.vertical ? TITLE.width : TITLE.height) * size;
      if (!strip) first.min -= length + (direction.vertical ? 0 : 0.06);
      titles.set(row, { size, width: (strip ? TITLE.stripWidth : TITLE.width) * size, height: (strip ? 0.24 : TITLE.height) * size, u: first.min + TITLE.inset });
    }
  }

  const lines = routeFamilies({ people, families, rows, byRow, titles, o, vertical: direction.vertical });

  const sign = o.rtl && direction.vertical ? -1 : 1;
  const mirror = o.rtl && !direction.vertical ? -1 : 1;
  const toBoard = (u, v) => {
    const [x, y] = direction.toBoard(u * sign, v * mirror);
    return { x, y };
  };
  const box = (u0, u1, v0, v1) => {
    const a = toBoard(u0, v0);
    const b = toBoard(u1, v1);
    return { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
  };

  for (const person of list) {
    const place = toBoard(person.u, rows.get(person.generation).v + person.dv);
    person.x = place.x;
    person.y = place.y;
  }
  const bands = generations.map((row) => {
    const at = rows.get(row);
    const parts = segments.get(row).map((part) => ({
      ...box(part.min, part.max, at.v - at.younger, at.v + at.older), blood: part.blood, people: part.people,
    }));
    return { generation: row, m: at.m, blood: parts.some((part) => part.blood), segments: parts, ...unionOf(parts), title: null };
  });
  const boardLines = lines.map((line) => ({
    ...line,
    points: line.points.map((point) => ({ ...toBoard(point.u, point.v), row: point.row })),
    ...(line.mark ? { mark: toBoard(line.mark.u, line.mark.v) } : null),
  }));
  if (titled) {
    for (const band of bands) band.title = titlePlace(band, titles.get(band.generation), { list, lines: boardLines, strip, o, direction });
  }
  const bounds = unionOf(bands);
  for (const line of boardLines) {
    for (const { x, y } of line.points) {
      bounds.minX = Math.min(bounds.minX, x - 0.1);
      bounds.maxX = Math.max(bounds.maxX, x + 0.1);
      bounds.minY = Math.min(bounds.minY, y - 0.1);
      bounds.maxY = Math.max(bounds.maxY, y + 0.1);
    }
  }
  const older = toBoard(0, 1);
  return { rootId, people: list, bands, lines: boardLines, bounds, older: { x: Math.round(older.x), y: Math.round(older.y) }, options: o };
}

function alignmentShift(alignment, person, m, members, vertical) {
  if (!vertical || person.focus) return 0;
  const slack = m - person.m;
  if (alignment === 'baseline') return -0.3 * slack;
  if (alignment.startsWith('leading')) return Math.max(...members.map((p) => p.older)) - person.older;
  return 0;
}

/**
 * Where the name of a generation may stand: its own place first, then every
 * other stretch of the band with nobody and no line in it, so that it can move
 * along when its own place is scrolled away.
 */
function titlePlace(band, title, { list, lines, strip, o, direction }) {
  const { width, height } = title;
  const first = band.segments.reduce((best, part) => (
    direction.vertical ? ((o.rtl ? part.maxX > best.maxX : part.minX < best.minX) ? part : best) : (part.maxY > best.maxY ? part : best)
  ));
  if (!direction.vertical) {
    const room = Math.min(width, first.maxX - first.minX - TITLE.inset * 2);
    const x = o.rtl ? first.maxX - TITLE.inset - room : first.minX + TITLE.inset;
    return { x, y: first.maxY - 0.12 - height, width: room, height, size: title.size, strip: false, slots: [] };
  }
  const y = band.minY + (strip ? 0.05 : 0.12);
  const blocked = [];
  const members = list.filter((person) => person.generation === band.generation);
  if (!strip) for (const person of members) blocked.push([person.x - person.width / 2, person.x + person.width / 2]);
  for (const line of lines) {
    for (let index = 1; index < line.points.length; index += 1) {
      const a = line.points[index - 1];
      const b = line.points[index];
      if (Math.min(a.y, b.y) > y + height || Math.max(a.y, b.y) < y) continue;
      blocked.push([Math.min(a.x, b.x) - 0.06, Math.max(a.x, b.x) + 0.06]);
    }
  }
  blocked.sort((a, b) => a[0] - b[0]);
  const slots = [];
  for (const part of band.segments) {
    let from = part.minX + TITLE.inset;
    const end = part.maxX - TITLE.inset;
    for (const [min, max] of blocked) {
      if (max <= from || min >= end) continue;
      if (min - from >= width * (strip ? 0.4 : 0.6)) slots.push({ min: from, max: min });
      from = Math.max(from, max);
    }
    if (end - from >= width * (strip ? 0.4 : 0.6)) slots.push({ min: from, max: end });
  }
  // The first place where it fits whole, else the widest.
  const nearer = (a, b) => (o.rtl ? a.max > b.max : a.min < b.min);
  const whole = slots.filter((slot) => slot.max - slot.min >= width - 1e-6);
  const own = whole.length
    ? whole.reduce((best, slot) => (nearer(slot, best) ? slot : best))
    : slots.reduce((best, slot) => (!best || slot.max - slot.min > best.max - best.min ? slot : best), null);
  if (!own) return null;
  const room = Math.min(width, own.max - own.min);
  return { x: o.rtl ? own.max - room : own.min, y, width: room, height, size: title.size, strip: Boolean(strip), slots };
}

function unionOf(boxes) {
  return {
    minX: Math.min(...boxes.map((b) => b.minX)),
    maxX: Math.max(...boxes.map((b) => b.maxX)),
    minY: Math.min(...boxes.map((b) => b.minY)),
    maxY: Math.max(...boxes.map((b) => b.maxY)),
  };
}

function emptyLayout(o) {
  return { rootId: null, people: [], bands: [], lines: [], older: { x: 0, y: 1 }, bounds: { minX: -1, maxX: 1, minY: -1, maxY: 1 }, options: o };
}

export function yearIn(text) {
  const match = gregorianDateText(text).match(/\d{3,4}/);
  return match ? Number(match[0]) : null;
}

/** The first and last year of birth among some people, or null. */
export function birthYears(people) {
  const years = people.map(({ person }) => yearIn(person?.birthDate)).filter((year) => year != null);
  return years.length ? { from: Math.min(...years), to: Math.max(...years) } : null;
}
