/**
 * A reader for searches that walk from relative to relative.
 *
 * `personsParents` and `childrenInformation` each read every family from the
 * database, so a walk over a few hundred people read them all a few hundred
 * times and took many seconds. This reads people, families and child links
 * once and answers from memory. Make one per search: it does not see later
 * edits.
 */
import { refToRecordName } from '../recordRef.js';

export function familyReader(db) {
  if (typeof db?.query !== 'function') return db;
  let loading = null;
  const index = () => {
    loading ||= loadIndex(db);
    return loading;
  };
  return {
    ...db,
    get: async (recordName) => (await index()).records.get(recordName) || db.get(recordName),
    async personsParents(personId) {
      const { records, linksByChild } = await index();
      const parents = [];
      for (const childRelation of linksByChild.get(personId) || []) {
        const family = records.get(idIn(childRelation, 'family'));
        if (!family) continue;
        parents.push({
          family,
          man: records.get(idIn(family, 'man')) || null,
          woman: records.get(idIn(family, 'woman')) || null,
          childRelation,
        });
      }
      return parents;
    },
    async childrenInformation(personId) {
      const { records, familiesByPartner, linksByFamily } = await index();
      return (familiesByPartner.get(personId) || []).map((family) => {
        const man = idIn(family, 'man');
        const childRelations = (linksByFamily.get(family.recordName) || [])
          .map((relation) => ({ child: records.get(idIn(relation, 'child')), relation }))
          .filter((link) => link.child);
        return {
          family,
          partner: records.get(man === personId ? idIn(family, 'woman') : man) || null,
          children: childRelations.map((link) => link.child),
          childRelations,
        };
      });
    },
  };
}

async function loadIndex(db) {
  const [people, families, links] = await Promise.all(
    ['Person', 'Family', 'ChildRelation'].map(async (type) => (await db.query(type, { limit: 100000 })).records),
  );
  const records = new Map([...people, ...families].map((record) => [record.recordName, record]));
  const familiesByPartner = new Map();
  for (const family of families) {
    for (const partner of new Set([idIn(family, 'man'), idIn(family, 'woman')])) add(familiesByPartner, partner, family);
  }
  const linksByChild = new Map();
  const linksByFamily = new Map();
  for (const link of links) {
    add(linksByChild, idIn(link, 'child'), link);
    add(linksByFamily, idIn(link, 'family'), link);
  }
  return { records, familiesByPartner, linksByChild, linksByFamily };
}

function idIn(record, field) {
  return refToRecordName(record?.fields?.[field]?.value);
}

function add(map, key, value) {
  if (!key) return;
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}
