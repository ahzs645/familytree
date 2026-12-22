/**
 * Find kinship paths between two persons over the Family graph.
 * Each step is either "parent" (up), "child" (down), or "spouse" (sideways).
 */
import { getAppDataClient } from './data/AppDataClient.js';
import { isPublicRecord } from './privacy.js';
import { personSummary } from '../models/index.js';
import { evidenceStateForRecord, loadResearchCompleteness } from './researchCompleteness.js';
import { getCurrentLocalization } from './i18n.js';
import { isPrimaryChildRelation } from './childRelationshipTypes.js';
import { refToRecordName } from './recordRef.js';
import { familyReader } from './data/familyReader.js';
import { buildKinshipGraph, childLinkNature, createKinshipCalculator, kinshipName, siblingKindFromParents } from './kinship/index.js';

export async function findRelationshipPath(startRecordName, endRecordName) {
  const result = await findRelationshipPaths(startRecordName, endRecordName, { maxPaths: 1 });
  return result.paths[0] || null;
}

export async function findRelationshipPaths(startRecordName, endRecordName, options = {}) {
  const {
    bloodlineOnly = false,
    includeSpouses = !bloodlineOnly,
    maxDepth = 12,
    maxPaths = 12,
    maxQueue = 5000,
    excludeNonBiological = false,
    localization = getCurrentLocalization(),
  } = options;
  const db = familyReader(getAppDataClient().records);
  const [start, end, analysis] = await Promise.all([
    db.get(startRecordName),
    db.get(endRecordName),
    typeof db.query === 'function' ? loadResearchCompleteness() : Promise.resolve(null),
  ]);
  if (!isPublicRecord(start) || !isPublicRecord(end)) return { paths: [], selectedPathId: null };
  if (startRecordName === endRecordName) {
    const path = hydratePath([{ recordName: startRecordName, edgeFromPrev: 'self' }], new Map([[startRecordName, start]]), analysis, localization);
    return { paths: [path], selectedPathId: path.id };
  }

  const recordCache = new Map([
    [startRecordName, start],
    [endRecordName, end],
  ]);
  const neighborOptions = { includeSpouses, excludeNonBiological };
  const neighborCache = new Map();
  const neighborsOf = (recordName) => {
    if (!neighborCache.has(recordName)) neighborCache.set(recordName, getNeighbors(db, recordName, neighborOptions));
    return neighborCache.get(recordName);
  };
  const found = [];
  const seenPathIds = new Set();
  const collect = async (path) => {
    await markSiblingKind(db, path);
    const hydrated = hydratePath(path, recordCache, analysis, localization);
    if (seenPathIds.has(hydrated.id)) return;
    seenPathIds.add(hydrated.id);
    found.push(hydrated);
  };

  const queue = [[{ recordName: startRecordName, edgeFromPrev: null }]];
  let cursor = 0;
  while (cursor < queue.length && found.length < maxPaths && cursor < maxQueue) {
    const path = queue[cursor++];
    const current = path[path.length - 1]?.recordName;
    if (!current || path.length - 1 >= maxDepth) continue;

    const visitedInPath = new Set(path.map((step) => step.recordName));
    for (const next of await neighborsOf(current)) {
      const { neighbor, record } = next;
      if (!neighbor || visitedInPath.has(neighbor)) continue;
      if (await isDetour(path, next, neighborsOf, includeSpouses)) continue;
      if (record) recordCache.set(neighbor, record);
      const nextPath = [...path, pathStep(next)];
      if (neighbor === endRecordName) {
        await collect(nextPath);
        if (found.length >= maxPaths) break;
        continue;
      }
      if (nextPath.length - 1 < maxDepth && queue.length < maxQueue) queue.push(nextPath);
    }
  }
  if (!found.length && queue.length >= maxQueue) {
    // Every route was being kept until the queue filled up. For people this
    // far apart settle for one: the shortest, visiting each person once.
    const path = await shortestPath(startRecordName, endRecordName, { neighborsOf, recordCache, maxDepth, includeSpouses });
    if (path) await collect(path);
  }

  const paths = found.sort(comparePaths);
  return { paths, selectedPathId: paths[0]?.id || null };
}

export async function buildRelationshipMatrix(personIds = [], options = {}) {
  const {
    maxPeople = 10,
    maxDepth = 8,
    bloodlineOnly = false,
    localization = getCurrentLocalization(),
  } = options;
  const ids = [...new Set((personIds || []).filter(Boolean))].slice(0, maxPeople);
  const db = familyReader(getAppDataClient().records);
  const people = new Map();
  for (const id of ids) {
    const record = await db.get(id);
    if (isPublicRecord(record)) people.set(id, personSummary(record));
  }
  const visibleIds = ids.filter((id) => people.has(id));
  const rows = visibleIds.map((id) => ({ id, person: people.get(id), cells: [] }));
  for (const row of rows) {
    for (const columnId of visibleIds) {
      if (row.id === columnId) {
        row.cells.push({ from: row.id, to: columnId, label: 'Self', distance: 0, pathId: null, path: null });
        continue;
      }
      const result = await findRelationshipPaths(row.id, columnId, {
        maxPaths: 1,
        maxDepth,
        bloodlineOnly,
        localization,
      });
      const path = result.paths[0] || null;
      row.cells.push({
        from: row.id,
        to: columnId,
        label: path?.label || 'No path',
        distance: path ? Math.max(0, path.steps.length - 1) : null,
        pathId: path?.id || null,
        path,
      });
    }
  }
  return {
    people: visibleIds.map((id) => ({ id, person: people.get(id) })),
    rows,
    truncated: (personIds || []).length > visibleIds.length,
  };
}

/**
 * How closely two people are related by blood, in both usual measures:
 * `kinshipCoefficient` is φ (1/4 for full siblings) and
 * `relationshipCoefficient` is Wright's r (1/2 for full siblings).
 *
 * `contributions` lists the separate lines of descent behind the figure, each
 * meeting at one common ancestor; their `kinship` values add up to φ. Adoptive,
 * step and foster links do not count.
 */
export async function computeKinshipCoefficient(recordA, recordB, options = {}) {
  const {
    maxGenerations = 12,
    includePrivate = false,
  } = options;
  if (!recordA || !recordB) return null;
  const db = familyReader(getAppDataClient().records);
  const [personA, personB, familiesResult, relationsResult, personsResult] = await Promise.all([
    db.get(recordA),
    db.get(recordB),
    db.query('Family', { limit: 100000 }),
    db.query('ChildRelation', { limit: 100000 }),
    db.query('Person', { limit: 100000 }),
  ]);
  if (!personA || !personB) return null;
  if (!includePrivate && (!isPublicRecord(personA) || !isPublicRecord(personB))) return null;
  const persons = personsResult.records || [];
  const personsById = new Map(persons.map((person) => [person.recordName, person]));
  const graph = buildKinshipGraph(
    { persons, families: familiesResult.records || [], childRelations: relationsResult.records || [] },
    includePrivate ? { isVisible: Boolean } : {},
  );
  const calculator = createKinshipCalculator(graph.parents);
  const { entries, truncated } = calculator.contributions(recordA, recordB, { maxGenerations });
  return {
    personA: personSummary(personA),
    personB: personSummary(personB),
    relationshipCoefficient: calculator.relationship(recordA, recordB),
    kinshipCoefficient: calculator.kinship(recordA, recordB),
    contributions: entries.map((entry) => ({ ...entry, ancestor: personSummary(personsById.get(entry.ancestorId)) })),
    truncated,
  };
}

/**
 * Single-source BFS that labels every reachable relative of a root person.
 * Returns [{ id, steps, person }] with the shortest path to each relative,
 * so callers can `relationshipLabel(steps)` to build a kinship roster.
 */
export async function collectRelatives(rootId, { maxDepth = 12, includeSpouses = true } = {}) {
  const db = familyReader(getAppDataClient().records);
  const root = rootId ? await db.get(rootId) : null;
  if (!root || !isPublicRecord(root)) return [];
  const rootStep = { recordName: rootId, edgeFromPrev: null, person: personSummary(root) };
  const best = new Map();
  const visited = new Set([rootId]);
  let queue = [{ id: rootId, steps: [rootStep] }];
  while (queue.length) {
    const next = [];
    for (const { id, steps } of queue) {
      if (steps.length - 1 >= maxDepth) continue;
      const neighbors = await getNeighbors(db, id, { includeSpouses });
      for (const n of neighbors) {
        if (visited.has(n.neighbor)) continue;
        visited.add(n.neighbor);
        const nextSteps = [...steps, { ...pathStep(n), person: personSummary(n.record) }];
        await markSiblingKind(db, nextSteps);
        best.set(n.neighbor, nextSteps);
        next.push({ id: n.neighbor, steps: nextSteps });
      }
    }
    queue = next;
  }
  return [...best.entries()].map(([id, steps]) => ({ id, steps, person: steps[steps.length - 1].person }));
}

async function getNeighbors(db, recordName, options = {}) {
  const { includeSpouses = true, excludeNonBiological = false } = options;
  const out = [];
  const seen = new Set();
  const push = (record, edge, evidenceRecordName, nature = 'blood') => {
    if (!isPublicRecord(record) || seen.has(record.recordName)) return;
    seen.add(record.recordName);
    out.push({ neighbor: record.recordName, edge, record, evidenceRecordName, nature });
  };

  // Parents (up)
  const parents = await db.personsParents(recordName);
  for (const fam of parents) {
    if (!isPublicRecord(fam.family)) continue;
    if (excludeNonBiological && !isBiologicalChildLink(fam)) continue;
    push(fam.man, 'parent', fam.family?.recordName, childLinkNature(fam.childRelation, 'father'));
    push(fam.woman, 'parent', fam.family?.recordName, childLinkNature(fam.childRelation, 'mother'));
  }
  // Children + spouses (down + sideways)
  const families = await db.childrenInformation(recordName);
  for (const fam of families) {
    if (!isPublicRecord(fam.family)) continue;
    if (includeSpouses) push(fam.partner, 'spouse', fam.family?.recordName);
    const relationByChild = new Map((fam.childRelations || []).map(({ child, relation }) => [child?.recordName, relation]));
    const role = refToRecordName(fam.family?.fields?.woman?.value) === recordName ? 'mother' : 'father';
    for (const child of fam.children) {
      const relation = relationByChild.get(child.recordName);
      if (excludeNonBiological && !isPrimaryChildRelation(relation)) continue;
      push(child, 'child', fam.family?.recordName, childLinkNature(relation, role));
    }
  }
  return out;
}

// Treat a parent relation as biological unless it explicitly marks itself as
// adopted/step/foster. Real-world ChildRelation records frequently omit the
// type for simple biological cases, so absence ≈ biological.
function isBiologicalChildLink(fam) {
  return isPrimaryChildRelation(fam?.childRelation || fam?.relation || fam);
}

function pathStep({ neighbor, edge, evidenceRecordName, nature }) {
  const step = { recordName: neighbor, edgeFromPrev: edge, evidenceRecordName };
  if (nature && nature !== 'blood') step.nature = nature;
  return step;
}

/**
 * Is this step a roundabout way to someone the person before already links to?
 * My father's wife is my mother when I am listed as her child, my wife's son is
 * my son, and my son's mother is my wife. Following those as paths of their own
 * renamed a mother «زوجة الأب». And without marriages in play, going down to a
 * child and up again reaches a co-parent, who is not a blood relative at all.
 */
async function isDetour(path, next, neighborsOf, includeSpouses) {
  if (path.length < 2) return false;
  const lastEdge = path[path.length - 1].edgeFromPrev;
  const downAndUp = lastEdge === 'child' && next.edge === 'parent';
  if (downAndUp && !includeSpouses) return true;
  const throughSpouse = (lastEdge === 'spouse' && next.edge === 'child')
    || (lastEdge === 'parent' && next.edge === 'spouse');
  if (!downAndUp && !throughSpouse) return false;
  const before = await neighborsOf(path[path.length - 2].recordName);
  return before.some((entry) => entry.neighbor === next.neighbor);
}

async function shortestPath(startId, endId, { neighborsOf, recordCache, maxDepth, includeSpouses }) {
  const visited = new Set([startId]);
  let frontier = [[{ recordName: startId, edgeFromPrev: null }]];
  for (let depth = 0; depth < maxDepth && frontier.length; depth += 1) {
    const nextFrontier = [];
    for (const path of frontier) {
      for (const next of await neighborsOf(path[path.length - 1].recordName)) {
        if (visited.has(next.neighbor)) continue;
        if (await isDetour(path, next, neighborsOf, includeSpouses)) continue;
        visited.add(next.neighbor);
        if (next.record) recordCache.set(next.neighbor, next.record);
        const nextPath = [...path, pathStep(next)];
        if (next.neighbor === endId) return nextPath;
        nextFrontier.push(nextPath);
      }
    }
    frontier = nextFrontier;
  }
  return null;
}

/** Tell full from half siblings when both people's parents are recorded. */
async function markSiblingKind(db, path) {
  if (path.length !== 3 || path[1].edgeFromPrev !== 'parent' || path[2].edgeFromPrev !== 'child') return;
  const [own, theirs] = await Promise.all([path[0], path[2]].map((step) => bloodParents(db, step.recordName)));
  const kind = siblingKindFromParents(own, theirs);
  if (kind) path[2].siblingKind = kind;
}

async function bloodParents(db, recordName) {
  const parents = { father: null, mother: null };
  for (const fam of await db.personsParents(recordName)) {
    if (!isPublicRecord(fam.family)) continue;
    for (const [role, person] of [['father', fam.man], ['mother', fam.woman]]) {
      if (parents[role] || !isPublicRecord(person) || childLinkNature(fam.childRelation, role) !== 'blood') continue;
      parents[role] = person.recordName;
    }
  }
  return parents;
}

function hydratePath(steps, recordCache, analysis, localization = getCurrentLocalization()) {
  const hydratedSteps = steps.map((step) => {
    const record = recordCache.get(step.recordName);
    return {
      ...step,
      person: record ? personSummary(record) : null,
      evidence: step.evidenceRecordName ? evidenceStateForRecord(step.evidenceRecordName, analysis) : null,
    };
  });
  const edgeCounts = countEdges(hydratedSteps);
  const id = hydratedSteps.map((step) => `${step.edgeFromPrev || 'start'}:${step.recordName}`).join('|');
  return {
    id,
    steps: hydratedSteps,
    label: relationshipLabel(hydratedSteps, localization),
    edgeCounts,
    bloodlineOnly: edgeCounts.spouse === 0,
  };
}

function countEdges(steps) {
  const counts = { parent: 0, child: 0, spouse: 0 };
  for (const step of steps || []) {
    if (step.edgeFromPrev in counts) counts[step.edgeFromPrev]++;
  }
  return counts;
}

function comparePaths(a, b) {
  const lengthDiff = a.steps.length - b.steps.length;
  if (lengthDiff) return lengthDiff;
  const spouseDiff = (a.edgeCounts?.spouse || 0) - (b.edgeCounts?.spouse || 0);
  if (spouseDiff) return spouseDiff;
  return String(a.id).localeCompare(String(b.id));
}

/**
 * What the last person on the path is to the first, in the reader's language.
 * The wording lives in ./kinship/.
 */
export function relationshipLabel(steps, localization = getCurrentLocalization()) {
  return kinshipName(steps, localization);
}
