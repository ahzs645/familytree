/**
 * Where everybody stands in the virtual tree: a family tree one walks around
 * in. Generations lie one above the other (or side by side), partners stand on
 * both sides of a ring, and brothers and sisters step forward and back in turn,
 * so that the tree has a depth to look into.
 *
 * The places along a generation come from the interactive tree's layout, which
 * knows about second marriages, half siblings and cousins who marry.
 *
 * One unit is about the width of a person; X is right, Y up, Z to the viewer.
 */
import { layoutTree } from '../layout.js';

/** Height of the middle of a person above the point they stand on. */
export const MIDDLE = 0.45;
const STEP = 0.8;
const BRANCH = 1;
/** A tree that reaches farther than this from its root bends backwards at the ends. */
const STRAIGHT = 14;

/** Families from the plain list of who is whose parent and who is partner of whom. */
export function familiesOf(connections) {
  const partners = new Set();
  const parents = new Map();
  const pair = (a, b) => [a, b].sort().join('\u0000');
  for (const { fromId, toId, kind } of connections) {
    if (kind === 'partner') partners.add(pair(fromId, toId));
    else {
      if (!parents.has(toId)) parents.set(toId, []);
      if (!parents.get(toId).includes(fromId)) parents.get(toId).push(fromId);
    }
  }
  const families = new Map();
  const family = (ids) => {
    const key = [...ids].sort().join('\u0000');
    if (!families.has(key)) families.set(key, { id: key, parents: ids, children: [] });
    return families.get(key);
  };
  for (const [child, list] of parents) {
    const left = [...list];
    while (left.length) {
      const one = left.shift();
      // More than two parents are two families, for instance birth and adoption.
      const known = left.findIndex((other) => partners.has(pair(one, other)));
      const other = left.length ? left.splice(known >= 0 ? known : 0, 1)[0] : null;
      family(other ? [one, other] : [one]).children.push(child);
    }
  }
  for (const { fromId, toId, kind } of connections) if (kind === 'partner') family([fromId, toId]);
  return [...families.values()];
}

export function layoutVirtualTree(nodes = [], connections = [], options = {}) {
  const horizontal = options.orientation === 'horizontal';
  const known = new Set(nodes.map((node) => node.id));
  const visible = connections.filter(({ fromId, toId }) => known.has(fromId) && known.has(toId));
  const families = familiesOf(visible);
  const root = nodes.find((node) => node.role === 'root') || nodes[0];
  const wide = Number.isFinite(options.hSpacing) ? options.hSpacing : 24;
  const high = Number.isFinite(options.vSpacing) ? options.vSpacing : 110;
  const rowGap = 1.2 + Math.max(0, high) / 100;

  const board = layoutTree({
    rootId: root?.id,
    nodes: nodes.map((node) => ({ id: node.id, person: { recordName: node.id, fullName: node.name, gender: node.gender }, roles: [node.role], more: {} })),
    families,
  }, root?.id, {
    siblingGenerations: 99, ancestorScaleStart: 0, descendantScaleStart: 0, siblingScale: 1, ancestorSiblingScale: 1,
    partnerSpacing: 2.4 + Math.max(0, wide) / 40, branchSpacing: 0.7 + Math.max(0, wide) / 40, labels: false, titles: 'none', childSorting: 'none', rtl: Boolean(options.rtl) && !horizontal,
  });
  const at = new Map(board.people.map((person) => [person.id, { u: person.x, generation: person.generation }]));
  // Whoever has no line to the root stands at the end of their generation.
  let end = Math.max(0, ...[...at.values()].map((place) => place.u)) + 2;
  for (const node of nodes) {
    if (at.has(node.id)) continue;
    const generation = Number.isFinite(node.generation) ? node.generation : node.depth || 0;
    const alone = ![...at.values()].some((place) => place.generation === generation);
    at.set(node.id, { u: alone ? at.get(root.id)?.u ?? 0 : (end += 1.35), generation });
  }

  const depth = depths(root?.id, families, at, nodes);
  const middle = at.get(root?.id)?.u ?? 0;
  const reach = Math.max(0, ...[...at.values()].map((place) => Math.abs(place.u - middle)));
  const radius = reach > STRAIGHT ? reach / 0.95 : 0;
  const bend = (u, d) => {
    if (!radius) return [u, d];
    const angle = (u - middle) / radius;
    return [Math.sin(angle) * (radius + d), Math.cos(angle) * (radius + d) - radius];
  };
  const mirror = options.rtl ? -1 : 1;
  const place = (u, generation, d) => {
    const [along, away] = bend(u, d);
    return horizontal ? { x: generation * (rowGap + 0.8) * mirror, y: -along, z: away } : { x: along, y: -generation * rowGap, z: away };
  };

  const positioned = nodes.map((node) => {
    const { u, generation } = at.get(node.id);
    return { ...node, generation, ...place(u, generation, depth.get(node.id) || 0) };
  });
  const byId = new Map(positioned.map((node) => [node.id, node]));

  const marks = new Map(board.lines.filter((line) => line.mark).map((line) => [line.family, line.mark.x]));
  const unions = families.map((family) => {
    const parents = family.parents.map((id) => byId.get(id));
    const [a, b] = parents;
    if (!b) return { ...family, ring: null };
    const ua = at.get(a.id);
    const ub = at.get(b.id);
    const level = ua.generation === ub.generation && marks.has(family.id);
    const ring = level
      ? place(marks.get(family.id), ua.generation, ((depth.get(a.id) || 0) + (depth.get(b.id) || 0)) / 2)
      : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
    return { ...family, ring: { ...ring, y: ring.y + MIDDLE } };
  });

  const bands = [...new Set(positioned.map((node) => node.generation))].sort((a, b) => a - b).map((generation) => {
    const people = positioned.filter((node) => node.generation === generation);
    return { generation, count: people.length, ...boundsOf(people, 0.7) };
  });
  return { nodes: positioned, byId, connections: visible, unions, bands, bounds: boundsOf(positioned, 0.6), orientation: horizontal ? 'horizontal' : 'vertical', rootId: root?.id || null };
}

/** How far forward each person stands: children in turn, the mother's side behind. */
function depths(rootId, families, at, nodes) {
  const depth = new Map();
  if (!rootId) return depth;
  const gender = new Map(nodes.map((node) => [node.id, node.gender]));
  const queue = [[rootId, 0]];
  depth.set(rootId, 0);
  const seat = (id, value) => {
    if (depth.has(id)) return;
    depth.set(id, value);
    queue.push([id, value]);
  };
  for (let index = 0; index < queue.length; index += 1) {
    const [id, here] = queue[index];
    for (const family of families) {
      if (family.parents.includes(id)) {
        family.parents.forEach((parent) => seat(parent, here));
        const children = [...family.children].sort((a, b) => at.get(a).u - at.get(b).u);
        children.forEach((child, turn) => seat(child, here + (children.length > 1 ? (turn % 2 ? -STEP : STEP) / 1.6 : 0)));
      }
      if (family.children.includes(id)) {
        const up = here + (gender.get(id) === 1 ? -BRANCH : BRANCH) * (at.get(id).generation === 0 ? 0 : 1);
        family.parents.forEach((parent) => seat(parent, up));
      }
    }
  }
  return depth;
}

function boundsOf(people, margin) {
  const range = (key) => {
    const values = people.map((person) => person[key]);
    return values.length ? [Math.min(...values), Math.max(...values)] : [0, 0];
  };
  const [minX, maxX] = range('x');
  const [minY, maxY] = range('y');
  const [minZ, maxZ] = range('z');
  return { minX: minX - margin, maxX: maxX + margin, minY, maxY: maxY + MIDDLE * 2, minZ: minZ - margin, maxZ: maxZ + margin };
}
