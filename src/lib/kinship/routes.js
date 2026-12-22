/**
 * Every closest way two people are related.
 *
 * In a tree where cousins marry, one relationship is rarely the whole answer:
 * a wife may also be a cousin, and a cousin may be one through both parents.
 * `routesTo` returns the closest link of each sort — any link, blood, milk —
 * and every distinct name among routes that are equally close.
 */
import { DEFAULT_LOCALIZATION } from '../i18n.js';
import { linksOf, pathSteps } from './graph.js';
import { joinKinshipNames, kinshipName } from './names.js';

const MAX_DEPTH = 14;
const MAX_BLOOD_DEPTH = 24;
/** How far a blood tie is still worth adding next to a tie by marriage. */
const MAX_SECONDARY_BLOOD = 10;
const MAX_MILK_DEPTH = 7;
const MAX_ROUTES = 32;

/**
 * @typedef {{ kind: 'blood'|'other'|'milk', distance: number, steps: any[] }} KinshipRoute
 */

/**
 * Prepare to describe many people relative to one. The searches from the
 * reference person run once; each `routesTo` call then only walks back.
 *
 * @param {import('./graph.js').KinshipGraph} graph
 * @param {string} egoId
 */
export function createKinshipFinder(graph, egoId) {
  if (!egoId || !graph.people.has(egoId)) return { egoId, routesTo: () => [] };
  const reached = shortestPathLinks(graph, egoId);
  const egoAncestors = ancestorPaths(graph, egoId);
  const milkRoutes = graph.hasMilk ? findMilkPaths(graph, egoId) : new Map();

  /**
   * `allBlood` keeps the blood tie however distant; by default a far one is
   * left out when the two are already close by marriage.
   *
   * @param {string} targetId
   * @returns {KinshipRoute[]} closest first; empty when nothing links them
   */
  const routesTo = (targetId, { allBlood = false } = {}) => {
    if (targetId === egoId || !graph.people.has(targetId)) return [];
    const blood = bloodPaths(egoAncestors, ancestorPaths(graph, targetId));
    const any = pathsBack(reached, targetId);
    const routes = [];
    const add = (kind, paths) => {
      for (const links of paths) routes.push({ kind, distance: links.length, steps: pathSteps(graph, egoId, links) });
    };
    const anyDistance = any[0]?.length ?? Infinity;
    const bloodDistance = blood[0]?.length ?? Infinity;
    if (allBlood || bloodDistance <= anyDistance || bloodDistance <= MAX_SECONDARY_BLOOD) add('blood', blood);
    if (anyDistance < bloodDistance) add('other', simplest(any));
    add('milk', milkRoutes.get(targetId) || []);
    return routes.sort((a, b) => a.distance - b.distance);
  };
  return { egoId, routesTo };
}

/** @returns {KinshipRoute[]} */
export function findKinshipRoutes(graph, fromId, toId) {
  return createKinshipFinder(graph, fromId).routesTo(toId);
}

/** The distinct names among a set of routes, closest first. */
export function routeNames(routes, localization = DEFAULT_LOCALIZATION) {
  return [...new Set(routes.map((route) => kinshipName(route.steps, localization)).filter(Boolean))];
}

/** One line naming everything the second person is to the first, or ''. */
export function describeKinship(graph, fromId, toId, localization = DEFAULT_LOCALIZATION) {
  return joinKinshipNames(routeNames(findKinshipRoutes(graph, fromId, toId), localization), localization);
}

/** Of equally short routes, prefer the ones that cross fewest marriages. */
function simplest(paths) {
  const marriages = (links) => links.filter((entry) => entry.edge === 'spouse').length;
  const fewest = Math.min(...paths.map(marriages));
  return paths.filter((links) => marriages(links) === fewest);
}

/** Breadth-first over family and marriage links, keeping every equal parent. */
function shortestPathLinks(graph, rootId) {
  const reached = new Map([[rootId, { depth: 0, via: [] }]]);
  let frontier = [rootId];
  for (let depth = 1; depth <= MAX_DEPTH && frontier.length; depth += 1) {
    const next = [];
    for (const from of frontier) {
      for (const entry of linksOf(graph, from)) {
        if (entry.edge === 'milkParent' || entry.edge === 'milkChild') continue;
        const known = reached.get(entry.to);
        if (!known) {
          reached.set(entry.to, { depth, via: [{ from, link: entry }] });
          next.push(entry.to);
        } else if (known.depth === depth) known.via.push({ from, link: entry });
      }
    }
    frontier = next;
  }
  return reached;
}

function pathsBack(reached, targetId) {
  const paths = [];
  const walk = (id, tail) => {
    const node = reached.get(id);
    if (!node || paths.length >= MAX_ROUTES) return;
    if (!node.via.length) { paths.push(tail); return; }
    for (const { from, link } of node.via) walk(from, [link, ...tail]);
  };
  if (reached.has(targetId)) walk(targetId, []);
  return paths;
}

/**
 * Shortest distance to each blood ancestor, with the child each was reached
 * from. Distances only ever grow, so a loop in the data ends the walk.
 */
function ancestorPaths(graph, rootId) {
  const reached = new Map([[rootId, { depth: 0, via: [] }]]);
  let frontier = [rootId];
  for (let depth = 1; depth <= MAX_BLOOD_DEPTH && frontier.length; depth += 1) {
    const next = [];
    for (const child of frontier) {
      for (const entry of linksOf(graph, child)) {
        if (entry.edge !== 'parent' || entry.nature !== 'blood') continue;
        const known = reached.get(entry.to);
        if (!known) {
          reached.set(entry.to, { depth, via: [{ from: child, link: entry }] });
          next.push(entry.to);
        } else if (known.depth === depth) known.via.push({ from: child, link: entry });
      }
    }
    frontier = next;
  }
  return reached;
}

function bloodPaths(egoAncestors, targetAncestors) {
  let best = Infinity;
  let shared = [];
  for (const [id, node] of targetAncestors) {
    const own = egoAncestors.get(id);
    if (!own) continue;
    const distance = own.depth + node.depth;
    if (distance < best) { best = distance; shared = [id]; } else if (distance === best) shared.push(id);
  }
  const paths = [];
  for (const ancestorId of shared) {
    const ups = pathsBack(egoAncestors, ancestorId);
    const downs = pathsBack(targetAncestors, ancestorId).map((links) => reversed(targetAncestors, ancestorId, links));
    for (const up of ups) {
      for (const down of downs) {
        if (paths.length < MAX_ROUTES) paths.push([...up, ...down]);
      }
    }
  }
  return paths;
}

/** The climb from a descendant, retold as the descent to them. */
function reversed(targetAncestors, ancestorId, links) {
  let rootId = ancestorId;
  for (const [id, node] of targetAncestors) if (node.depth === 0) { rootId = id; break; }
  const ids = [rootId, ...links.map((entry) => entry.to)];
  return links
    .map((entry, index) => ({ ...entry, to: ids[index], edge: 'child' }))
    .reverse();
}

/**
 * Milk kinship reaches the nursed child and that child's descendants, and on
 * the other side the whole blood family of the nursing mother and milk father.
 * It does not reach the nursed child's own brothers or parents. So a milk
 * route climbs, crosses, and only then descends, like a blood route with one
 * link made of milk (or two, for children nursed by the same woman).
 */
function findMilkPaths(graph, rootId) {
  const found = new Map();
  const seen = new Map([[`${rootId}|up|0`, 0]]);
  let frontier = [{ id: rootId, phase: 'up', milk: 0, links: [], ids: [rootId] }];
  for (let depth = 1; depth <= MAX_MILK_DEPTH && frontier.length; depth += 1) {
    const next = [];
    for (const state of frontier) {
      for (const entry of linksOf(graph, state.id)) {
        if (entry.edge === 'spouse' || entry.nature !== 'blood' || state.ids.includes(entry.to)) continue;
        const climbing = entry.edge === 'parent' || entry.edge === 'milkParent';
        if (climbing && state.phase === 'down') continue;
        const isMilk = entry.edge === 'milkParent' || entry.edge === 'milkChild';
        const milk = state.milk + (isMilk ? 1 : 0);
        if (milk > 2) continue;
        const phase = climbing ? 'up' : 'down';
        const key = `${entry.to}|${phase}|${milk}`;
        if ((seen.get(key) ?? depth) < depth) continue;
        seen.set(key, depth);
        const links = [...state.links, entry];
        next.push({ id: entry.to, phase, milk, links, ids: [...state.ids, entry.to] });
        if (!milk) continue;
        const known = found.get(entry.to);
        if (!known) found.set(entry.to, [links]);
        else if (known[0].length === links.length && known.length < MAX_ROUTES) known.push(links);
      }
    }
    frontier = next;
  }
  return found;
}
