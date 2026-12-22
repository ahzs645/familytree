/**
 * An in-memory view of who is linked to whom, for the kinship engine.
 *
 * Built once from full-table record lists and then queried synchronously, so
 * labelling every person in a 1000-person tree does not issue a database query
 * per person. No database, React or DOM imports: the caller brings the records.
 */
import { MILK_KINSHIP_RECORD_TYPE, milkKinshipSummary } from '../milkKinship.js';
import { isPublicRecord } from '../privacy.js';
import { refToRecordName } from '../recordRef.js';
import { childLinkNature, siblingKindFromParents } from './steps.js';

/**
 * @typedef {'parent'|'child'|'spouse'|'milkParent'|'milkChild'} KinshipEdge
 * @typedef {{ to: string, edge: KinshipEdge, nature: string, familyId: string|null }} KinshipLink
 * @typedef {{ recordName: string, gender: any, birthDate: string }} KinshipPerson
 * @typedef {{
 *   people: Map<string, KinshipPerson>,
 *   links: Map<string, KinshipLink[]>,
 *   parents: Map<string, { father: string|null, mother: string|null }>,
 *   couples: Array<{ familyId: string, man: string, woman: string }>,
 *   hasMilk: boolean,
 * }} KinshipGraph
 */

const NO_LINKS = Object.freeze([]);
const NO_PARENTS = Object.freeze({ father: null, mother: null });

/** @returns {KinshipGraph} */
export function buildKinshipGraph(
  { persons = [], families = [], childRelations = [], milkKinships = [] } = {},
  { isVisible = isPublicRecord } = {},
) {
  const people = new Map();
  for (const record of persons) {
    if (record?.recordType !== 'Person' || !isVisible(record)) continue;
    people.set(record.recordName, {
      recordName: record.recordName,
      gender: record.fields?.gender?.value,
      birthDate: record.fields?.cached_birthDate?.value || record.fields?.birthDate?.value || '',
    });
  }

  const links = new Map();
  const seen = new Set();
  const link = (from, to, edge, nature, familyId) => {
    if (from === to) return;
    const key = `${from}|${to}|${edge}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (!links.has(from)) links.set(from, []);
    links.get(from).push({ to, edge, nature, familyId });
  };
  const person = (field) => {
    const id = refToRecordName(field?.value);
    return id && people.has(id) ? id : null;
  };

  const familyById = new Map();
  const couples = [];
  for (const record of families) {
    if (record?.recordType !== 'Family' || !isVisible(record)) continue;
    const family = { familyId: record.recordName, man: person(record.fields?.man), woman: person(record.fields?.woman) };
    familyById.set(record.recordName, family);
    if (!family.man || !family.woman || family.man === family.woman) continue;
    link(family.man, family.woman, 'spouse', 'blood', record.recordName);
    link(family.woman, family.man, 'spouse', 'blood', record.recordName);
    couples.push(family);
  }

  const parents = new Map();
  for (const relation of childRelations) {
    if (relation?.recordType !== 'ChildRelation') continue;
    const child = person(relation.fields?.child);
    const family = familyById.get(refToRecordName(relation.fields?.family?.value));
    if (!child || !family) continue;
    for (const [role, parent] of [['father', family.man], ['mother', family.woman]]) {
      if (!parent || parent === child) continue;
      const nature = childLinkNature(relation, role);
      link(child, parent, 'parent', nature, family.familyId);
      link(parent, child, 'child', nature, family.familyId);
      if (nature !== 'blood') continue;
      if (!parents.has(child)) parents.set(child, { father: null, mother: null });
      // One blood father and one blood mother: a second set is a duplicate
      // entry, and counting it would inflate every coefficient below.
      const known = parents.get(child);
      if (!known[role]) known[role] = parent;
    }
  }

  let hasMilk = false;
  for (const record of milkKinships) {
    if (record?.recordType !== MILK_KINSHIP_RECORD_TYPE || !isVisible(record)) continue;
    const summary = milkKinshipSummary(record);
    if (!summary.isActive || !people.has(summary.childId)) continue;
    for (const parent of [summary.nursingMotherId, summary.milkFatherId]) {
      if (!parent || !people.has(parent) || parent === summary.childId) continue;
      link(summary.childId, parent, 'milkParent', 'blood', null);
      link(parent, summary.childId, 'milkChild', 'blood', null);
      hasMilk = true;
    }
  }

  return { people, links, parents, couples, hasMilk };
}

export function linksOf(graph, id) {
  return graph.links.get(id) || NO_LINKS;
}

export function parentsOf(graph, id) {
  return graph.parents.get(id) || NO_PARENTS;
}

/** Turn person ids plus the links between them into nameable path steps. */
export function pathSteps(graph, startId, pathLinks) {
  const steps = [{ recordName: startId, edgeFromPrev: null, person: graph.people.get(startId) }];
  for (const entry of pathLinks) {
    steps.push({
      recordName: entry.to,
      edgeFromPrev: entry.edge,
      person: graph.people.get(entry.to),
      nature: entry.nature,
    });
  }
  if (steps.length === 3 && steps[1].edgeFromPrev === 'parent' && steps[2].edgeFromPrev === 'child') {
    const kind = siblingKindFromParents(parentsOf(graph, startId), parentsOf(graph, steps[2].recordName));
    if (kind) steps[2].siblingKind = kind;
  }
  return steps;
}
