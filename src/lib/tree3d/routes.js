/**
 * The lines of the tree. Every family gets one bar between its partners, a
 * trunk from the middle of that bar, and a crossbar with one drop per child.
 *
 * Rules, in order: a line never passes over a name or over the name of a
 * generation; crossbars of different families that share a stretch get lanes of
 * their own; and lanes are ordered so that lines cross as rarely as possible.
 * This also sets the distance between the rows, because the lanes need room.
 */
import { BAND } from './units.js';

const SAME = 0.02;

export function routeFamilies({ people, families, rows, byRow, titles, o, vertical }) {
  const generations = [...rows.keys()].sort((a, b) => a - b);
  const plans = [];
  const bars = [];
  const passes = new Map();
  const arrivals = new Map();
  const unions = new Map();
  for (const { parents } of families) for (const id of parents) unions.set(id, (unions.get(id) || 0) + 1);

  const newBar = (plan, gap, from, to) => {
    const bar = { plan, gap, from, to, min: Math.min(...from, ...to), max: Math.max(...from, ...to), lane: 0 };
    bars.push(bar);
    return bar;
  };

  for (const family of families) {
    const parents = family.parents.map((id) => people.get(id)).filter(Boolean);
    const children = family.children.map((id) => people.get(id)).filter(Boolean);
    if (!parents.length || (parents.length === 1 && !children.length)) continue;
    const plan = { family, parents, children, couple: null, stubs: [], trunk: null, row: 0, routes: [] };

    const pair = parents.length > 1 && parents[0].generation === parents[1].generation
      ? coupleBar(parents, byRow.get(parents[0].generation), { passes, vertical, behind: o.direction === 'bottomToTop' ? -1 : 1, unions }) : null;
    if (parents.length === 1) {
      const [parent] = parents;
      plan.row = parent.generation;
      plan.trunk = { u: parent.u, from: parent.dv - parent.touch.younger, row: plan.row };
    } else if (pair) {
      plan.row = parents[0].generation;
      plan.couple = pair;
      plan.trunk = { u: pair.trunk, from: pair.dv, row: plan.row };
    } else {
      // Partners who stand apart (they were already placed as somebody else's
      // relatives) meet in the gap under the younger of the two.
      plan.row = Math.max(...parents.map((parent) => parent.generation));
      plan.stubs = parents.map((parent) => ({ parent, u: stubColumn(parent, parents, byRow) }));
    }
    plans.push(plan);

    // Which columns the crossbar joins, from above and below.
    const from = plan.trunk ? [plan.trunk.u] : [];
    const joins = [];
    for (const stub of plan.stubs) {
      if (stub.parent.generation === plan.row) {
        from.push(stub.u);
      } else {
        const column = clearColumn(between(generations, stub.parent.generation + 1, plan.row), stub.u, { byRow, titles, plans });
        joins.push({ stub, column });
        from.push(column);
      }
    }
    const next = plan.row + 1;
    const to = [];
    for (const child of children) {
      const count = arrivals.get(child.id) || 0;
      arrivals.set(child.id, count + 1);
      const u = child.u + (count ? 0.09 * Math.ceil(count / 2) * (count % 2 ? 1 : -1) : 0);
      const route = { child, u, column: null, second: null };
      if (child.generation === next) {
        to.push(u);
      } else {
        const [a, b] = child.generation > next ? [next, child.generation - 1] : [child.generation, plan.row];
        route.column = clearColumn(between(generations, a, b), u, { byRow, titles, plans });
        to.push(route.column);
      }
      plan.routes.push(route);
    }
    if (plan.stubs.length || children.length) plan.bar = newBar(plan, plan.row, from, to);
    for (const join of joins) {
      join.stub.column = join.column;
      join.stub.bar = newBar(plan, join.stub.parent.generation, [join.stub.u], [join.column]);
    }
    for (const route of plan.routes) {
      if (route.column != null) route.second = newBar(plan, route.child.generation - 1, [route.column], [route.u]);
    }
  }

  // --- lanes, then the distance between the rows ------------------------------
  const gaps = new Map();
  for (const bar of bars) {
    if (!gaps.has(bar.gap)) gaps.set(bar.gap, []);
    gaps.get(bar.gap).push(bar);
  }
  const gapSize = new Map();
  for (const [gap, list] of gaps) {
    let most = 0;
    for (const cluster of clusters(list.filter((bar) => bar.max - bar.min > SAME))) {
      const ordered = order(cluster);
      ordered.forEach((bar, index) => { bar.lane = (index + 1) / (ordered.length + 1); });
      most = Math.max(most, ordered.length);
    }
    for (const bar of list) if (!bar.lane) bar.lane = 0.5;
    gapSize.set(gap, Math.max(BAND.rowGap * o.rowSpacing, 0.3 + most * BAND.laneStep));
  }
  const sizeOf = (gap) => gapSize.get(gap) ?? BAND.rowGap * o.rowSpacing;
  for (let row = 1; rows.has(row); row += 1) {
    const above = rows.get(row - 1);
    rows.get(row).v = above.v - above.younger - sizeOf(row - 1) - rows.get(row).older;
  }
  for (let row = -1; rows.has(row); row -= 1) {
    const below = rows.get(row + 1);
    rows.get(row).v = below.v + below.older + sizeOf(row) + rows.get(row).younger;
  }

  // --- points -------------------------------------------------------------------
  const laneV = (bar) => {
    const above = rows.get(bar.gap);
    const top = above ? above.v - above.younger : rows.get(bar.gap + 1).v + rows.get(bar.gap + 1).older + sizeOf(bar.gap);
    return top - sizeOf(bar.gap) * bar.lane;
  };
  const lines = [];
  for (const plan of plans) {
    const { family, parents, bar, row } = plan;
    const ids = parents.map((parent) => parent.id);
    const youngest = plan.children.length ? Math.max(...plan.children.map((child) => child.generation)) : row + 1;
    const line = (kind, points, who, extra) => lines.push({
      kind, family: family.id, row, childRow: youngest, people: who,
      points: points.map(([u, v, at]) => ({ u, v, row: at })), ...extra,
    });
    const base = rows.get(row).v;

    if (plan.couple) {
      const { a, b, dv, around } = plan.couple;
      line('couple', around ? [
        [a.u, base + a.touch.older, row], [a.u, base + dv, row], [b.u, base + dv, row], [b.u, base + b.touch.older, row],
      ] : [[a.u + a.touch.after, base + dv, row], [b.u - b.touch.before, base + dv, row]], ids, { mark: { u: plan.couple.trunk, v: base + dv + 0.17 * (o.direction === 'bottomToTop' ? -1 : 1) } });
    }
    if (!bar) continue;
    const lane = laneV(bar);
    if (plan.trunk) line('trunk', [[plan.trunk.u, base + plan.trunk.from, row], [plan.trunk.u, lane, row]], ids);
    for (const stub of plan.stubs) {
      const { parent, u } = stub;
      const side = Math.sign(u - parent.u) || 1;
      const at = rows.get(parent.generation).v + parent.dv;
      const start = [parent.u + side * (side > 0 ? parent.touch.after : parent.touch.before), at, parent.generation];
      const end = stub.bar
        ? [[u, laneV(stub.bar), parent.generation], [stub.column, laneV(stub.bar), parent.generation], [stub.column, lane, row]]
        : [[u, lane, row]];
      line('stub', [start, [u, at, parent.generation], ...end], [parent.id]);
    }

    const trunk = plan.trunk ? plan.trunk.u : bar.from.reduce((sum, u) => sum + u, 0) / bar.from.length;
    const ends = plan.routes.map(({ child, u, column, second }) => {
      const foot = [u, rows.get(child.generation).v + child.dv + child.touch.older, child.generation];
      return {
        child,
        u: column ?? u,
        tail: second
          ? [[column, laneV(second), row], [u, laneV(second), child.generation], foot]
          : [foot],
      };
    });
    const first = Math.min(bar.min, trunk);
    const last = Math.max(bar.max, trunk);
    // The two outermost drops turn out of the crossbar; the others hang from it.
    const outer = new Set();
    for (const [edge, side] of [[first, -1], [last, 1]]) {
      if (Math.abs(edge - trunk) <= SAME) continue;
      const end = ends.find((candidate) => Math.abs(candidate.u - edge) <= SAME);
      if (end) {
        outer.add(end);
        line('bar', [[trunk, lane, row], [end.u, lane, row], ...end.tail], [...ids, end.child.id], { side });
      } else {
        line('bar', [[trunk, lane, row], [edge, lane, row]], ids, { side });
      }
    }
    for (const end of ends) {
      if (!outer.has(end)) line('drop', [[end.u, lane, row], ...end.tail], [...ids, end.child.id]);
      // The whole way from the couple to one child, to light it up.
      const head = plan.trunk ? [[plan.trunk.u, base + plan.trunk.from, row], [plan.trunk.u, lane, row]] : [[trunk, lane, row]];
      line('link', [...head, [end.u, lane, row], ...end.tail], [...ids, end.child.id], { child: end.child.id });
    }
  }
  return lines;
}

/**
 * The bar between two partners in one row. It runs at the height of their
 * bodies, above the names. Somebody standing between them (an earlier partner)
 * is passed behind, one lane further back each time. Where partners stand one
 * below the other, "behind" is beside the whole person, name and all.
 */
function coupleBar(parents, row, { passes, vertical, behind, unions }) {
  const [a, b] = parents[0].u < parents[1].u ? parents : [parents[1], parents[0]];
  const from = row.indexOf(a);
  const to = row.indexOf(b);
  const between = row.slice(from + 1, to);
  if (between.some((person) => person.group !== a.group && person.group !== b.group)) return null;
  let dv = Math.max(a.dv, b.dv);
  if (between.length) {
    const count = Math.max(...between.map((person) => passes.get(person.id) || 0)) + 1;
    for (const person of between) passes.set(person.id, count);
    dv = vertical ? dv + behind * 0.1 * count : Math.max(...[a, ...between, b].map((person) => person.older + person.dv)) + 0.05 * count;
  }
  // The trunk hangs beside the partner on the outside, where nobody's name is.
  const [left, right] = unions.get(a.id) <= unions.get(b.id) ? [a, row[from + 1]] : [row[to - 1], b];
  return { a, b, dv, around: between.length > 0 && !vertical, trunk: (left.u + left.after + right.u - right.before) / 2 };
}

/** A partner who stands apart sends a line down along the edge of their own place. */
function stubColumn(parent, parents, byRow) {
  const other = parents.find((candidate) => candidate !== parent);
  const side = Math.sign(other.u - parent.u) || 1;
  const row = byRow.get(parent.generation);
  const next = row[row.indexOf(parent) + side];
  const edge = side > 0 ? parent.u + parent.after : parent.u - parent.before;
  if (!next) return edge + side * 0.05;
  const facing = side > 0 ? next.u - next.before : next.u + next.after;
  return edge + side * Math.min(0.05, Math.abs(facing - edge) * 0.3);
}

const between = (generations, from, to) => generations.filter((row) => row >= from && row <= to);

/** The column nearest to `u` that passes these rows without meeting anybody. */
function clearColumn(through, u, { byRow, titles, plans }) {
  const blocked = [];
  for (const row of through) {
    for (const person of byRow.get(row) || []) blocked.push([person.u - person.before, person.u + person.after]);
    const title = titles.get(row);
    if (title) blocked.push([title.u - 0.1, title.u + title.width]);
    for (const plan of plans) if (plan.row === row && plan.trunk) blocked.push([plan.trunk.u - 0.07, plan.trunk.u + 0.07]);
  }
  const free = (x) => blocked.every(([min, max]) => x <= min + 1e-6 || x >= max - 1e-6);
  const candidates = [u, ...blocked.flatMap(([min, max]) => [min, max])].filter(free);
  return candidates.reduce((best, x) => (Math.abs(x - u) < Math.abs(best - u) ? x : best), candidates[0] ?? u);
}

/** Bars of one gap that share a stretch and so cannot lie at the same height. */
function clusters(bars) {
  const sorted = [...bars].sort((a, b) => a.min - b.min);
  const found = [];
  let end = -Infinity;
  for (const bar of sorted) {
    if (bar.min < end + 0.12) found.at(-1).push(bar);
    else found.push([bar]);
    end = Math.max(end, bar.max);
  }
  return found;
}

const inside = (u, bar) => u > bar.min + SAME && u < bar.max - SAME;

/** Crossings, and lines lying on each other, when `a` runs above `b`. */
function cost(a, b) {
  let total = 0;
  for (const u of b.from) if (inside(u, a)) total += 1;
  for (const u of a.to) if (inside(u, b)) total += 1;
  for (const down of a.to) for (const up of b.from) if (Math.abs(down - up) < 0.06) total += 10;
  return total;
}

function order(cluster) {
  const list = [];
  for (const bar of [...cluster].sort((a, b) => (a.max - a.min) - (b.max - b.min))) {
    let best = 0;
    let bestCost = Infinity;
    for (let index = 0; index <= list.length; index += 1) {
      let total = 0;
      list.forEach((other, at) => { total += at < index ? cost(other, bar) : cost(bar, other); });
      if (total < bestCost) { best = index; bestCost = total; }
    }
    list.splice(best, 0, bar);
  }
  return list;
}
