import { getAppDataClient } from './data/AppDataClient.js';
import { familyReader } from './data/familyReader.js';
import { refToRecordName } from './recordRef.js';
import { refType } from './schema.js';
import { buildDeletionLogEntries } from './changeLog.js';

/**
 * Collect the recordNames of every ancestor of `personId` up to the given
 * generation depth. Used by the subtree wizard's "Add Ancestors" button.
 */
export function collectAncestorIds(personId, maxDepth = 5) {
  return collectRelativeIds(personId, maxDepth, async (db, id) => (
    (await db.personsParents(id)).flatMap((family) => [family.man, family.woman])
  ));
}

/**
 * Collect the recordNames of every descendant of `personId` up to the given
 * generation depth. Used by the subtree wizard's "Add Descendants" button.
 */
export function collectDescendantIds(personId, maxDepth = 5) {
  return collectRelativeIds(personId, maxDepth, async (db, id) => (
    (await db.childrenInformation(id)).flatMap((family) => family.children)
  ));
}

// One generation at a time, so that someone reached by a long and a short
// line (cousins who married) counts from the short one.
async function collectRelativeIds(personId, maxDepth, relativesOf) {
  const db = familyReader(getAppDataClient().records);
  const found = new Set([personId]);
  let generation = personId ? [personId] : [];
  for (let depth = 0; depth < maxDepth && generation.length; depth += 1) {
    const next = [];
    for (const id of generation) {
      for (const relative of await relativesOf(db, id)) {
        if (!relative?.recordName || found.has(relative.recordName)) continue;
        found.add(relative.recordName);
        next.push(relative.recordName);
      }
    }
    generation = next;
  }
  found.delete(personId);
  return [...found];
}

/** Records that belong to one person and go wherever that person goes. */
const PERSONAL_TYPES = ['PersonEvent', 'PersonFact', 'AdditionalName', 'Note'];
/** Links from anything to a source, a picture, a to-do or a label. */
const ATTACHMENT_TYPES = ['SourceRelation', 'MediaRelation', 'ToDoRelation', 'LabelRelation'];

async function recordsByType(db, types) {
  const lists = await Promise.all(types.map(async (type) => (await db.query(type, { limit: 100000 })).records));
  return lists.flat();
}

function attachmentTarget(record) {
  return refToRecordName(record.fields?.target?.value)
    || refToRecordName(record.fields?.baseObject?.value)
    || refToRecordName(record.fields?.targetPerson?.value);
}

function withoutMissingPartners(family, people) {
  const fields = { ...(family.fields || {}) };
  for (const role of ['man', 'woman']) {
    const partner = refToRecordName(fields[role]?.value);
    if (partner && !people.has(partner)) delete fields[role];
  }
  return { ...family, fields };
}

/**
 * A backup holding exactly `personIds`: the people, what is recorded about
 * them, the families that join them, and the places, sources and pictures all
 * of that refers to. Nobody else is added; a partner who was not chosen is
 * left out of the family.
 */
export async function exportPeopleBackup(personIds) {
  const client = getAppDataClient();
  const db = client.records;
  const people = new Set(personIds);
  const records = {};
  const queue = [];
  const add = (record) => {
    if (!record || records[record.recordName]) return;
    records[record.recordName] = record;
    queue.push(record);
  };

  for (const person of await db.getMany([...people])) add(person);
  for (const record of await recordsByType(db, PERSONAL_TYPES)) {
    if (people.has(refToRecordName(record.fields?.person?.value))) add(record);
  }
  const childLinks = (await recordsByType(db, ['ChildRelation']))
    .filter((link) => people.has(refToRecordName(link.fields?.child?.value)));
  const families = new Set();
  for (const family of await recordsByType(db, ['Family'])) {
    const partners = ['man', 'woman'].filter((role) => people.has(refToRecordName(family.fields?.[role]?.value)));
    const children = childLinks.filter((link) => refToRecordName(link.fields?.family?.value) === family.recordName);
    // Siblings stay siblings even when neither parent was chosen.
    if (partners.length === 0 && children.length < 2) continue;
    families.add(family.recordName);
    add(withoutMissingPartners(family, people));
    children.forEach(add);
  }
  for (const event of await recordsByType(db, ['FamilyEvent'])) {
    if (families.has(refToRecordName(event.fields?.family?.value))) add(event);
  }

  // What those records point at, and what is attached to them, until nothing new turns up.
  const attachments = await recordsByType(db, ATTACHMENT_TYPES);
  const skip = new Set(['Person', 'Family', 'ChildRelation', 'FamilyEvent', ...PERSONAL_TYPES]);
  while (queue.length) {
    const wanted = new Set();
    for (const record of queue.splice(0)) {
      for (const field of Object.values(record.fields || {})) {
        const type = refType(field);
        if (type && !skip.has(type)) wanted.add(refToRecordName(field.value));
      }
    }
    for (const record of await db.getMany([...wanted].filter((id) => id && !records[id]))) add(record);
    for (const link of attachments) if (records[attachmentTarget(link)]) add(link);
  }

  const assets = (await client.assets.listAll()).filter((asset) => records[asset.ownerRecordName]);
  return {
    format: 'cloudtreeweb-backup',
    version: 2,
    exportedAt: new Date().toISOString(),
    records,
    assets,
  };
}

/**
 * Delete exactly `personIds` and what is recorded about them. Families they
 * leave stay while someone else is still in them. Returns how many people went.
 */
export async function removePeople(personIds) {
  const db = getAppDataClient().records;
  const people = new Set((await db.getMany([...new Set(personIds)])).map((person) => person.recordName));
  const doomed = new Set(people);

  for (const record of await recordsByType(db, PERSONAL_TYPES)) {
    if (people.has(refToRecordName(record.fields?.person?.value))) doomed.add(record.recordName);
  }
  const familiesWithChildren = new Set();
  for (const link of await recordsByType(db, ['ChildRelation'])) {
    if (people.has(refToRecordName(link.fields?.child?.value))) doomed.add(link.recordName);
    else familiesWithChildren.add(refToRecordName(link.fields?.family?.value));
  }
  const changedFamilies = [];
  for (const family of await recordsByType(db, ['Family'])) {
    const partners = ['man', 'woman'].map((role) => refToRecordName(family.fields?.[role]?.value)).filter(Boolean);
    const staying = partners.filter((id) => !people.has(id));
    if (staying.length === partners.length) continue;
    if (staying.length === 0 && !familiesWithChildren.has(family.recordName)) {
      doomed.add(family.recordName);
    } else {
      const fields = { ...family.fields };
      for (const role of ['man', 'woman']) {
        if (people.has(refToRecordName(fields[role]?.value))) delete fields[role];
      }
      changedFamilies.push({ ...family, fields });
    }
  }
  for (const event of await recordsByType(db, ['FamilyEvent'])) {
    if (doomed.has(refToRecordName(event.fields?.family?.value))) doomed.add(event.recordName);
  }
  for (const link of await recordsByType(db, ATTACHMENT_TYPES)) {
    if (doomed.has(attachmentTarget(link))) doomed.add(link.recordName);
  }

  await db.transaction({
    saveRecords: [...changedFamilies, ...await deletionLogFor(db, doomed)],
    deleteRecordNames: [...doomed],
  });
  return people.size;
}

/**
 * Change-log entries for records about to be deleted. Written in the same
 * transaction as the delete so the log never disagrees with the data — and so
 * a package sent back to whoever shared the tree carries the deletions with it.
 */
async function deletionLogFor(db, recordNames) {
  const records = [];
  for (const recordName of recordNames) {
    const record = await db.get(recordName);
    if (record) records.push(record);
  }
  return buildDeletionLogEntries(records);
}

/**
 * Delete a SINGLE person without removing their descendants. Removes the person
 * record and its own sub-records (events, facts, names, notes), the child
 * relations linking them to their parents, any source/media/todo/label
 * relations targeting them, and detaches them from every family they parent
 * (clearing the man/woman field, deleting the family only if it becomes empty —
 * no remaining parent and no children). Returns the count of deleted records.
 */
export async function deletePerson(personRecordName) {
  const db = getAppDataClient().records;
  const person = await db.get(personRecordName);
  if (!person) return 0;

  const deleteNames = new Set([personRecordName]);
  const saveRecords = [];

  // 1. The person's own attached records.
  for (const type of ['PersonEvent', 'PersonFact', 'AdditionalName', 'Note']) {
    const { records } = await db.query(type, { referenceField: 'person', referenceValue: personRecordName, limit: 100000 });
    for (const record of records) deleteNames.add(record.recordName);
  }

  // 2. Child relations where this person is the CHILD (links to their parents).
  const asChild = await db.query('ChildRelation', { referenceField: 'child', referenceValue: personRecordName, limit: 100000 });
  for (const rel of asChild.records) deleteNames.add(rel.recordName);

  // 3. Relations elsewhere that target this person.
  for (const type of ['SourceRelation', 'MediaRelation', 'ToDoRelation', 'LabelRelation']) {
    const { records } = await db.query(type, { limit: 100000 });
    for (const record of records) {
      const target = refToRecordName(record.fields?.target?.value)
        || refToRecordName(record.fields?.baseObject?.value)
        || refToRecordName(record.fields?.targetPerson?.value)
        || refToRecordName(record.fields?.person?.value);
      if (target === personRecordName) deleteNames.add(record.recordName);
    }
  }

  // 4. Detach from every family this person parents; keep the family (and its
  //    children) if a co-parent or children remain, else delete the empty family.
  const familyIds = new Set();
  for (const field of ['man', 'woman']) {
    const { records } = await db.query('Family', { referenceField: field, referenceValue: personRecordName, limit: 100000 });
    for (const family of records) familyIds.add(family.recordName);
  }
  for (const familyId of familyIds) {
    const family = await db.get(familyId);
    if (!family) continue;
    const fields = { ...(family.fields || {}) };
    const manId = refToRecordName(fields.man?.value);
    const womanId = refToRecordName(fields.woman?.value);
    if (manId === personRecordName) delete fields.man;
    if (womanId === personRecordName) delete fields.woman;
    const otherParent = (manId === personRecordName ? womanId : manId);
    const childRels = await db.query('ChildRelation', { referenceField: 'family', referenceValue: familyId, limit: 100000 });
    const hasChildren = childRels.records.length > 0;
    if (!otherParent && !hasChildren) {
      deleteNames.add(familyId);
    } else {
      saveRecords.push({ ...family, fields });
    }
  }

  await db.transaction({
    saveRecords: [...saveRecords, ...await deletionLogFor(db, deleteNames)],
    deleteRecordNames: [...deleteNames],
  });
  return deleteNames.size;
}

/**
 * Delete a FAMILY (the marriage/relationship unit) without deleting any people.
 * Removes the family record, its own family events, the child relations linking
 * children to it (children persons are kept), and relations targeting the
 * family. Returns the count of deleted records.
 */
export async function deleteFamily(familyRecordName) {
  const db = getAppDataClient().records;
  const family = await db.get(familyRecordName);
  if (!family) return 0;

  const deleteNames = new Set([familyRecordName]);

  // The family's own events and the child links (the children persons survive).
  for (const type of ['FamilyEvent', 'FamilyFact']) {
    const { records } = await db.query(type, { referenceField: 'family', referenceValue: familyRecordName, limit: 100000 }).catch(() => ({ records: [] }));
    for (const record of records) deleteNames.add(record.recordName);
  }
  const childRels = await db.query('ChildRelation', { referenceField: 'family', referenceValue: familyRecordName, limit: 100000 });
  for (const rel of childRels.records) deleteNames.add(rel.recordName);

  // Relations elsewhere that target this family.
  for (const type of ['SourceRelation', 'MediaRelation', 'ToDoRelation', 'LabelRelation', 'Note']) {
    const { records } = await db.query(type, { limit: 100000 }).catch(() => ({ records: [] }));
    for (const record of records) {
      const target = refToRecordName(record.fields?.target?.value)
        || refToRecordName(record.fields?.baseObject?.value)
        || refToRecordName(record.fields?.family?.value);
      if (target === familyRecordName) deleteNames.add(record.recordName);
    }
  }

  await db.transaction({
    saveRecords: await deletionLogFor(db, deleteNames),
    deleteRecordNames: [...deleteNames],
  });
  return deleteNames.size;
}
