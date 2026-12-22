/**
 * GEDCOM 5.5 / 5.5.1 / 7.0 importer (subset). Parses INDI / FAM / SOUR / NOTE
 * records and the most common event tags into our IndexedDB record shape.
 *
 * Pipeline (each stage is its own module under lib/gedcom/):
 *   tokenize.js  — text → token stream → parsed tree
 *   constants.js — tag-name maps and HANDLED_TAGS sets
 *   analyze.js   — token stream → { counts, tags, issues, canImport }
 *
 * This file owns the normalize stage (parseGedcomParts: tree → records
 * + assets) plus the persist orchestrator (importGedcomText,
 * buildGedcomDataset). Public exports are re-exported from here so the
 * existing import surface keeps working.
 */
import { getAppDataClient } from './data/AppDataClient.js';
import { refValue } from './recordRef.js';
import { DATASET_SCHEMA_VERSION } from './datasetSchemaVersion.js';
import {
  applySourceRelationLineageFields,
  createLineageBatchRecord,
  createLineageEventRecord,
} from './sourceLineage.js';
import { Gender } from '../models/index.js';
import { coordinateRecordFor, coordinateRefField } from '../components/places/placeCoordinates.js';
import { fromGedcomDate } from './gedcom/dates.js';
import {
  MILK_FATHER,
  PEDIGREE_RELATIONS,
  REFERENCE_NUMBERS,
  associateTypeId,
  nameTypeId,
  typeIdFromLabel,
  typeToIdentifier,
} from './gedcom/exportTypes.js';
import { child, children, parseGedcomTree } from './gedcom/tokenize.js';
import {
  ATTRIBUTE_TAG_TO_FACT,
  CONTACT_TAG_TO_FACT,
  CUSTOM_EVENT_TAG_TO_NAME,
  EVENT_HANDLED_TAGS,
  EVENT_TAG_TO_NAME,
  FAMILY_HANDLED_TAGS,
  PERSON_HANDLED_TAGS,
  REPOSITORY_HANDLED_TAGS,
  SOURCE_HANDLED_TAGS,
} from './gedcom/constants.js';
import { analyzeGedcomText } from './gedcom/analyze.js';

export { tokenizeGedcomText } from './gedcom/tokenize.js';
export {
  analyzeGedcomText,
  canImportGedcomAnalysis,
  gedcomImportModeLabel,
} from './gedcom/analyze.js';

let _seq = 0;
function uuid(prefix) {
  _seq++;
  return `${prefix}-${Date.now().toString(36)}-${_seq.toString(36)}`;
}

export function parseGedcom(text, options = {}) {
  return parseGedcomParts(text, options).records;
}

function parseGedcomParts(text, { mediaFiles = [], resourceFiles = [] } = {}) {
  const tree = parseGedcomTree(text);
  const records = [];
  const assets = [];
  const placeForm = placeFormFromHead(tree);
  const personByXref = new Map();
  const familyByXref = new Map();
  const sourceByXref = new Map();
  const repositoryByXref = new Map();
  const mediaByXref = new Map();
  const noteByXref = new Map();
  const mediaById = new Map();
  const placeByKey = new Map();
  const resourceIndex = buildResourceIndex([...mediaFiles, ...resourceFiles]);

  const addMedia = (node, xref = null) => {
    const created = mediaRecordFromObje(node, resourceIndex);
    if (!created) return null;
    records.push(created.record);
    mediaById.set(created.record.recordName, created.record);
    if (created.asset) assets.push(created.asset);
    if (xref) mediaByXref.set(xref, created.record.recordName);
    return created.record.recordName;
  };

  const ensurePlace = (node) => {
    const placeText = String(node?.value || '').trim();
    if (!placeText) return null;
    const key = placeText.toLowerCase();
    let place = placeByKey.get(key);
    if (!place) {
      place = placeRecordFromGedcomPlace(uuid('place-imp'), placeText, placeForm);
      records.push(place);
      placeByKey.set(key, place);
    }
    const map = child(node, 'MAP');
    const coordinate = map && !place.fields.coordinate && coordinateRecordFor({
      placeId: place.recordName,
      latitude: coordinateValue(child(map, 'LATI')?.value),
      longitude: coordinateValue(child(map, 'LONG')?.value),
    });
    if (coordinate) {
      records.push(coordinate);
      place.fields.coordinate = coordinateRefField(coordinate.recordName);
    }
    return place.recordName;
  };

  const ensureInlineSource = (value) => {
    const title = String(value || '').trim();
    if (!title || /^@[^@]+@$/.test(title)) return null;
    const key = title.toLowerCase();
    for (const [xref, sourceId] of sourceByXref.entries()) {
      if (xref === `inline:${key}`) return sourceId;
    }
    const id = uuid('source-inline');
    records.push({
      recordName: id,
      recordType: 'Source',
      fields: {
        title: { value: title, type: 'STRING' },
        cached_title: { value: title, type: 'STRING' },
      },
    });
    sourceByXref.set(`inline:${key}`, id);
    return id;
  };

  // Shared notes may be declared after the records that point at them.
  for (const top of tree) {
    if ((top.tag === 'NOTE' || top.tag === 'SNOTE') && top.xref) noteByXref.set(top.xref, nodeText(top));
  }

  // First pass: stub records for every top-level entity
  for (const top of tree) {
    if (top.tag === 'INDI' && top.xref) {
      const id = uuid('person-imp');
      personByXref.set(top.xref, id);
      records.push(stubPerson(id, top));
    } else if (top.tag === 'FAM' && top.xref) {
      const id = uuid('family-imp');
      familyByXref.set(top.xref, id);
      records.push(stubFamily(id, top));
    } else if (top.tag === 'SOUR' && top.xref) {
      const id = uuid('source-imp');
      sourceByXref.set(top.xref, id);
      records.push(stubSource(id, top, noteByXref));
    } else if (top.tag === 'REPO' && top.xref) {
      const id = uuid('repo-imp');
      repositoryByXref.set(top.xref, id);
      records.push(stubRepository(id, top, noteByXref));
    } else if (top.tag === 'OBJE' && top.xref) {
      addMedia(top, top.xref);
    }
  }

  // Second pass: events + relationships
  const people = new Map(records.filter((r) => r.recordType === 'Person').map((r) => [r.recordName, r]));
  const pedigrees = pedigreesFrom(tree);
  const families = new Map(records.filter((r) => r.recordType === 'Family').map((r) => [r.recordName, r]));
  const sources = new Map(records.filter((r) => r.recordType === 'Source').map((r) => [r.recordName, r]));
  for (const top of tree) {
    if (top.tag === 'INDI') {
      const personId = personByXref.get(top.xref);
      if (!personId) continue;
      const person = people.get(personId);
      const context = { noteByXref, sourceByXref, ensureInlineSource };
      addMediaRelations(records, resolveObjeMediaIds(children(top, 'OBJE'), { addMedia, mediaByXref }), personId, 'Person', mediaById);
      addContactFacts(records, top, personId);
      addAddressFact(records, top, personId);
      addAttributeFacts(records, top, personId, context);
      addAliasNames(records, top, personId);
      addNames(records, top, personId, context);
      addAssociateRelations(records, top, personId, 'Person', personByXref, context);
      addSourceRelations(records, children(top, 'SOUR'), personId, 'Person', { sourceByXref, ensureInlineSource });
      // Events
      for (const ev of top.children) {
        const name = eventNameForNode(ev);
        if (!name) continue;
        const eventRec = {
          recordName: uuid('pe-imp'),
          recordType: 'PersonEvent',
          fields: {
            person: { value: refValue(personId, 'Person'), type: 'REFERENCE' },
            conclusionType: { value: name, type: 'STRING' },
          },
        };
        const date = dateFromNode(ev);
        if (date) eventRec.fields.date = { value: date, type: 'STRING' };
        addEventDetails(eventRec, ev, { ensurePlace, noteByXref });
        preserveExtensions(eventRec, ev, EVENT_HANDLED_TAGS);
        records.push(eventRec);
        addMediaRelations(records, resolveObjeMediaIds(children(ev, 'OBJE'), { addMedia, mediaByXref }), eventRec.recordName, 'PersonEvent', mediaById);
        addSourceRelations(records, children(ev, 'SOUR'), eventRec.recordName, 'PersonEvent', { sourceByXref, ensureInlineSource });
        // Cache shortcuts on the person record
        if (name === 'Birth' && date && !person.fields.cached_birthDate) person.fields.cached_birthDate = { value: date, type: 'STRING' };
        if (name === 'Death' && date && !person.fields.cached_deathDate) person.fields.cached_deathDate = { value: date, type: 'STRING' };
        // "1 DEAT Y", or a death with a place or cause but no date.
        if (name === 'Death' && !date) person.fields.isDeceased = { value: true, type: 'BOOLEAN' };
      }
      // Notes
      addNotes(records, top, personId, 'Person', noteByXref);
    } else if (top.tag === 'FAM') {
      const familyId = familyByXref.get(top.xref);
      if (!familyId) continue;
      const fam = families.get(familyId);
      const context = { noteByXref, sourceByXref, ensureInlineSource };
      addMediaRelations(records, resolveObjeMediaIds(children(top, 'OBJE'), { addMedia, mediaByXref }), familyId, 'Family', mediaById);
      addNotes(records, top, familyId, 'Family', noteByXref);
      addSourceRelations(records, children(top, 'SOUR'), familyId, 'Family', context);
      addAssociateRelations(records, top, familyId, 'Family', personByXref, context);
      const husb = child(top, 'HUSB')?.value;
      const wife = child(top, 'WIFE')?.value;
      const husbRecord = husb && personByXref.get(husb);
      const wifeRecord = wife && personByXref.get(wife);
      if (husbRecord) fam.fields.man = { value: refValue(husbRecord, 'Person'), type: 'REFERENCE' };
      if (wifeRecord) fam.fields.woman = { value: refValue(wifeRecord, 'Person'), type: 'REFERENCE' };

      for (const marr of familyEventNodes(top)) {
        const date = dateFromNode(marr);
        const eventName = eventNameForNode(marr, 'FamilyEvent');
        const isMarriage = /^Marriage(Civil|Religion)?$/.test(eventName);
        if (date && isMarriage && !fam.fields.cached_marriageDate) fam.fields.cached_marriageDate = { value: date, type: 'STRING' };
        // "1 MARR Y", or a marriage with a place but no date.
        if (!date && isMarriage) fam.fields.isMarried = { value: true, type: 'BOOLEAN' };
        const eventRec = {
          recordName: uuid('fe-imp'),
          recordType: 'FamilyEvent',
          fields: {
            family: { value: refValue(familyId, 'Family'), type: 'REFERENCE' },
            conclusionType: { value: eventName, type: 'STRING' },
            ...(date ? { date: { value: date, type: 'STRING' } } : {}),
          },
        };
        addEventDetails(eventRec, marr, { ensurePlace, noteByXref });
        const type = nodeText(child(marr, 'TYPE'));
        if (type && marr.tag !== 'EVEN' && !MARRIAGE_TYPES[type.toLowerCase()]) eventRec.fields.type = { value: type, type: 'STRING' };
        preserveExtensions(eventRec, marr, EVENT_HANDLED_TAGS);
        records.push(eventRec);
        addMediaRelations(records, resolveObjeMediaIds(children(marr, 'OBJE'), { addMedia, mediaByXref }), eventRec.recordName, 'FamilyEvent', mediaById);
        addSourceRelations(records, children(marr, 'SOUR'), eventRec.recordName, 'FamilyEvent', { sourceByXref, ensureInlineSource });
      }

      let order = 0;
      const listed = children(top, 'CHIL');
      // A child that names the family without being listed by it still belongs.
      const claimed = [...pedigrees.keys()]
        .filter((key) => key.startsWith(`${top.xref}|`))
        .map((key) => key.slice(top.xref.length + 1))
        .filter((xref) => !listed.some((node) => node.value === xref))
        .map((xref) => ({ value: xref, children: [] }));
      for (const c of [...listed, ...claimed]) {
        const childId = personByXref.get(c.value);
        if (!childId) continue;
        records.push({
          recordName: uuid('cr-imp'),
          recordType: 'ChildRelation',
          fields: {
            family: { value: refValue(familyId, 'Family'), type: 'REFERENCE' },
            child: { value: refValue(childId, 'Person'), type: 'REFERENCE' },
            order: { value: order++, type: 'NUMBER' },
            ...childRelationFields(c, pedigrees.get(`${top.xref}|${c.value}`)),
          },
        });
      }
    } else if (top.tag === 'SOUR') {
      const sourceId = sourceByXref.get(top.xref);
      if (!sourceId || !sources.has(sourceId)) continue;
      const source = sources.get(sourceId);
      const repoRef = child(top, 'REPO')?.value;
      const repoId = repositoryByXref.get(repoRef);
      if (repoId) source.fields.sourceRepository = { value: refValue(repoId, 'SourceRepository'), type: 'REFERENCE' };
      addMediaRelations(records, resolveObjeMediaIds(children(top, 'OBJE'), { addMedia, mediaByXref }), sourceId, 'Source', mediaById);
    }
  }

  return { records, assets };
}

function addAliasNames(records, personNode, personId) {
  for (const node of children(personNode, 'ALIA')) {
    const value = nodeText(node);
    if (!value || /^@[^@]+@$/.test(value)) continue;
    records.push({
      recordName: uuid('an-imp'),
      recordType: 'AdditionalName',
      fields: {
        person: { value: refValue(personId, 'Person'), type: 'REFERENCE' },
        conclusionType: { value: 'NameVariation', type: 'STRING' },
        name: { value, type: 'STRING' },
      },
    });
  }
}

/** Every NAME after the first, and a nickname given inside the first. */
function addNames(records, personNode, personId, context) {
  const [primary, ...others] = children(personNode, 'NAME');
  const add = (name, conclusionType, extra = {}) => {
    const record = {
      recordName: uuid('an-imp'),
      recordType: 'AdditionalName',
      fields: {
        person: { value: refValue(personId, 'Person'), type: 'REFERENCE' },
        conclusionType: { value: conclusionType, type: 'STRING' },
        name: { value: name, type: 'STRING' },
        ...extra,
      },
    };
    records.push(record);
    return record;
  };
  if (primary) {
    const nick = nodeText(child(primary, 'NICK'));
    if (nick) add(nick, 'Nickname');
    addSourceRelations(records, children(primary, 'SOUR'), personId, 'Person', context);
    addNotes(records, primary, personId, 'Person', context.noteByXref);
  }
  for (const node of others) {
    const nick = nodeText(child(node, 'NICK'));
    const typeNode = child(node, 'TYPE');
    const surname = nodeText(child(node, 'SURN'));
    const given = nodeText(child(node, 'GIVN'));
    const whole = nodeText(node).replace(/\//g, ' ').replace(/\s+/g, ' ').trim() || nick || [given, surname].filter(Boolean).join(' ');
    if (!whole) continue;
    const record = add(whole, nameTypeId({ type: nodeText(typeNode), phrase: nodeText(typeNode && child(typeNode, 'PHRASE')), nick: !!nick }), {
      ...(given ? { firstName: { value: given, type: 'STRING' } } : {}),
      ...(surname ? { lastName: { value: surname, type: 'STRING' } } : {}),
    });
    addSourceRelations(records, children(node, 'SOUR'), record.recordName, 'AdditionalName', context);
    addNotes(records, node, record.recordName, 'AdditionalName', context.noteByXref);
  }
}

function addAssociateRelations(records, ownerNode, ownerId, ownerType, personByXref, context) {
  for (const node of [...children(ownerNode, 'ASSO'), ...children(ownerNode, '_ASSO')]) {
    const targetId = personByXref.get(node.value);
    if (!targetId) continue;
    const role = child(node, 'ROLE');
    const relation = nodeText(child(node, 'RELA')) || nodeText(child(node, 'TYPE'));
    const phrase = nodeText(role && child(role, 'PHRASE'));
    const milk = ownerType === 'Person' && child(node, '_MILK');
    if (milk) {
      const record = milkKinshipFromNode({ node, milk, childId: ownerId, targetId, relation: relation || phrase, personByXref, noteByXref: context.noteByXref });
      if (record) records.push(record);
      continue;
    }
    const date = nodeText(child(node, '_DATE'));
    const note = notesFromNode(node, context.noteByXref).map((item) => item.text).join('\n');
    const record = {
      recordName: uuid('assoc-imp'),
      recordType: 'AssociateRelation',
      fields: {
        [ownerType === 'Family' ? 'sourceFamily' : 'sourcePerson']: { value: refValue(ownerId, ownerType), type: 'REFERENCE' },
        targetPerson: { value: refValue(targetId, 'Person'), type: 'REFERENCE' },
        relationType: { value: associateTypeId({ relation, role: nodeText(role), phrase }), type: 'STRING' },
        ...(date ? { date: { value: date, type: 'STRING' } } : {}),
        ...(note ? { notes: { value: note, type: 'STRING' } } : {}),
      },
    };
    records.push(record);
    addSourceRelations(records, children(node, 'SOUR'), record.recordName, 'AssociateRelation', context);
  }
}

/** See gedcom/extensions.js for how milk kinship is written. */
function milkKinshipFromNode({ node, milk, childId, targetId, relation, personByXref, noteByXref }) {
  const isFather = relation === MILK_FATHER;
  // The nursing mother's own ASSO already carries both of them.
  if (isFather && personByXref.has(child(milk, '_MOTH')?.value)) return null;
  const fatherId = isFather ? targetId : personByXref.get(child(milk, '_FATH')?.value);
  const note = notesFromNode(node, noteByXref).map((item) => item.text).join('\n');
  const fields = {
    child: { value: refValue(childId, 'Person'), type: 'REFERENCE' },
    isActive: { value: child(milk, '_ACTV')?.value !== 'N', type: 'BOOLEAN' },
  };
  if (!isFather) fields.nursingMother = { value: refValue(targetId, 'Person'), type: 'REFERENCE' };
  if (fatherId) fields.milkFather = { value: refValue(fatherId, 'Person'), type: 'REFERENCE' };
  const startDate = nodeText(child(milk, '_STRT'));
  const endDate = nodeText(child(milk, '_END'));
  if (startDate) fields.startDate = { value: startDate, type: 'STRING' };
  if (endDate) fields.endDate = { value: endDate, type: 'STRING' };
  if (note) fields.notes = { value: note, type: 'STRING' };
  return { recordName: uuid('milk-imp'), recordType: 'MilkKinship', fields };
}

function addAttributeFacts(records, personNode, personId, context) {
  for (const node of personNode.children || []) {
    const factType = ATTRIBUTE_TAG_TO_FACT[node.tag];
    if (!factType || eventNameForNode(node)) continue;
    const type = nodeText(child(node, 'TYPE'));
    const record = makePersonFact(personId, type ? typeIdFromLabel('PersonFact', type) : factType, nodeText(node), dateFromNode(node));
    const note = notesFromNode(node, context.noteByXref).map((item) => item.text).join('\n');
    if (note) record.fields.notes = { value: note, type: 'STRING' };
    records.push(record);
    addSourceRelations(records, children(node, 'SOUR'), record.recordName, 'PersonFact', context);
  }
}

/** The date text to store for a structure, from its DATE and what stands beside it. */
function dateFromNode(node) {
  const date = child(node, 'DATE');
  if (!date) return '';
  return fromGedcomDate(nodeText(date), {
    phrase: nodeText(child(date, 'PHRASE')),
    hijri: nodeText(child(date, '_HIJRI')),
  });
}

/** Everything a person event and a family event have in common, except the date. */
function addEventDetails(record, node, { ensurePlace, noteByXref }) {
  const set = (name, value) => { if (value) record.fields[name] = { value, type: 'STRING' }; };
  const place = child(node, 'PLAC');
  const placeId = place && ensurePlace(place);
  set('time', child(child(node, 'DATE') || { children: [] }, 'TIME')?.value || nodeText(child(node, '_TIME')));
  set('address', addressFromNode(node));
  set('agency', nodeText(child(node, 'AGNC')));
  set('cause', nodeText(child(node, 'CAUS')));
  set('placeName', place?.value);
  if (placeId) record.fields.place = { value: refValue(placeId, 'Place'), type: 'REFERENCE' };
  // "BIRT Y" says that it happened; the Y is not a description.
  const value = nodeText(node);
  const notes = notesFromNode(node, noteByXref).map((item) => item.text);
  set('description', [value.toUpperCase() === 'Y' ? '' : value, ...notes].filter(Boolean).join('\n'));
}

function notesFromNode(node, noteByXref) {
  return (node?.children || [])
    .filter((item) => item.tag === 'NOTE' || item.tag === 'SNOTE')
    .map((item) => ({ text: nodeText(item, noteByXref), title: nodeText(child(item, '_TITL')) }))
    .filter((item) => item.text);
}

function addNotes(records, node, targetId, targetType, noteByXref) {
  const reference = { value: refValue(targetId, targetType), type: 'REFERENCE' };
  for (const { text, title } of notesFromNode(node, noteByXref)) {
    records.push({
      recordName: uuid('note-imp'),
      recordType: 'Note',
      fields: {
        [targetType === 'AdditionalName' ? 'additionalName' : targetType.toLowerCase()]: reference,
        target: reference,
        targetType: { value: targetType, type: 'STRING' },
        text: { value: text, type: 'STRING' },
        ...(title ? { title: { value: title, type: 'STRING' } } : {}),
      },
    });
  }
}

/** `@family@|@child@` → the PEDI recorded on the child's side, or ''. */
function pedigreesFrom(tree) {
  const pedigrees = new Map();
  for (const person of tree) {
    if (person.tag !== 'INDI' || !person.xref) continue;
    for (const link of children(person, 'FAMC')) {
      const pedi = child(link, 'PEDI');
      pedigrees.set(`${link.value}|${person.xref}`, nodeText(pedi && child(pedi, 'PHRASE')) || nodeText(pedi));
    }
  }
  return pedigrees;
}

/** "N33.5" or "33.5" as a number, south and west negative. */
function coordinateValue(value) {
  const match = String(value || '').trim().match(/^([NSEW]?)\s*(-?\d+(?:\.\d+)?)$/i);
  if (!match) return null;
  return /[SW]/i.test(match[1]) ? -Number(match[2]) : Number(match[2]);
}

function addContactFacts(records, node, personId) {
  for (const tag of Object.keys(CONTACT_TAG_TO_FACT)) {
    for (const childNode of children(node, tag)) {
      const value = nodeText(childNode);
      if (value) records.push(makePersonFact(personId, CONTACT_TAG_TO_FACT[tag], value));
    }
  }
}

function addAddressFact(records, node, personId) {
  const address = addressFromNode(node);
  if (address) records.push(makePersonFact(personId, 'Address', address));
}

const MARRIAGE_TYPES = { civil: 'MarriageCivil', religious: 'MarriageReligion' };

function eventNameForNode(node, scope = 'PersonEvent') {
  if (!node?.tag) return null;
  const type = nodeText(child(node, 'TYPE'));
  if (node.tag === 'EVEN' && type) return typeIdFromLabel(scope, type);
  if (node.tag === 'MARR' && MARRIAGE_TYPES[type.toLowerCase()]) return MARRIAGE_TYPES[type.toLowerCase()];
  // Citizenship is an event here; a people or a tribe is a fact.
  if (node.tag === 'NATI') return type === 'Nationality' ? 'Nationality' : null;
  const known = EVENT_TAG_TO_NAME[node.tag];
  if (known) return known;
  if (!node.tag.startsWith('_')) return null;
  if (!eventLikeNode(node)) return null;
  if (type) return typeIdFromLabel(scope, type);
  const customKnown = CUSTOM_EVENT_TAG_TO_NAME[node.tag];
  if (customKnown) return customKnown;
  return typeToIdentifier(node.tag.replace(/^_+/, ''));
}

function eventLikeNode(node) {
  if (!node) return false;
  return (node.children || []).some((childNode) => ['DATE', 'PLAC', 'TYPE', 'NOTE', 'SOUR', 'ADDR', 'AGNC', 'CAUS'].includes(childNode.tag));
}

function familyEventNodes(familyNode) {
  return (familyNode.children || []).filter((node) => eventNameForNode(node, 'FamilyEvent'));
}

function childRelationFields(node, pedigree = '') {
  const kind = pedigree.toLowerCase();
  const fallback = PEDIGREE_RELATIONS[kind] || (kind && kind !== 'sealing' && kind !== 'other' ? typeToIdentifier(pedigree) : '');
  const relation = (tag) => {
    const text = nodeText(child(node, tag));
    return text ? typeToIdentifier(text) : '';
  };
  const father = relation('_FREL');
  const mother = relation('_MREL');
  const stated = father || mother;
  const out = {};
  if (father || (!stated && fallback)) out.fatherRelationType = { value: father || fallback, type: 'STRING' };
  if (mother || (!stated && fallback)) out.motherRelationType = { value: mother || fallback, type: 'STRING' };
  return out;
}

function addSourceRelations(records, sourceNodes, targetId, targetType, { sourceByXref, ensureInlineSource, noteByXref = null }) {
  for (const node of sourceNodes || []) {
    const sourceId = sourceByXref.get(node.value) || ensureInlineSource?.(node.value);
    if (!sourceId) continue;
    const fields = {
      source: { value: refValue(sourceId, 'Source'), type: 'REFERENCE' },
      target: { value: refValue(targetId, targetType), type: 'REFERENCE' },
      targetType: { value: targetType, type: 'STRING' },
    };
    const page = nodeText(child(node, 'PAGE'));
    // The quoted text belongs under DATA; many programs write it directly.
    const text = nodeText(child(node, 'TEXT')) || nodeText(child(child(node, 'DATA') || { children: [] }, 'TEXT'));
    const note = notesFromNode(node, noteByXref).map((item) => item.text).join('\n');
    if (page) fields.page = { value: page, type: 'STRING' };
    if (text) fields.text = { value: text, type: 'STRING' };
    if (note) fields.note = { value: note, type: 'STRING' };
    if (node.value) fields.lineageSourceRecord = { value: node.value, type: 'STRING' };
    fields.lineageTargetRecord = { value: targetId, type: 'STRING' };
    fields.lineageOperation = { value: 'gedcomImport', type: 'STRING' };
    records.push({ recordName: uuid('sr-imp'), recordType: 'SourceRelation', fields });
  }
}

function makePersonFact(personId, conclusionType, description, date = '') {
  return {
    recordName: uuid('pf-imp'),
    recordType: 'PersonFact',
    fields: {
      person: { value: refValue(personId, 'Person'), type: 'REFERENCE' },
      conclusionType: { value: conclusionType, type: 'STRING' },
      ...(description ? { description: { value: description, type: 'STRING' } } : {}),
      ...(date ? { date: { value: date, type: 'STRING' } } : {}),
    },
  };
}

function resolveObjeMediaIds(objeNodes, { addMedia, mediaByXref }) {
  const ids = [];
  for (const node of objeNodes || []) {
    const linked = node.value?.match(/^@[^@]+@$/) ? mediaByXref.get(node.value) : null;
    const mediaId = linked || addMedia(node);
    if (mediaId) ids.push(mediaId);
  }
  return ids;
}

function addMediaRelations(records, mediaIds, targetId, targetType, mediaById) {
  let order = 0;
  for (const mediaId of mediaIds || []) {
    const media = mediaById.get(mediaId);
    records.push({
      recordName: uuid('mr-imp'),
      recordType: 'MediaRelation',
      fields: {
        media: { value: refValue(mediaId, media?.recordType || 'MediaPicture'), type: 'REFERENCE' },
        target: { value: refValue(targetId, targetType), type: 'REFERENCE' },
        targetType: { value: targetType, type: 'STRING' },
        order: { value: order++, type: 'DOUBLE' },
      },
    });
  }
}

function mediaRecordFromObje(node, resourceIndex) {
  const fileNode = child(node, 'FILE');
  const formatNode = child(node, 'FORM') || child(fileNode || { children: [] }, 'FORM');
  const title = nodeText(child(node, 'TITL')) || nodeText(child(fileNode || { children: [] }, 'TITL')) || '';
  const writtenPath = nodeText(fileNode) || (node.value && !/^@[^@]+@$/.test(node.value) ? node.value : '');
  const fileValue = mediaPath(writtenPath, resourceIndex);
  const fileName = fileValue ? basename(fileValue) : '';
  const caption = title || fileName.replace(/\.[^.]+$/, '') || node.value || '';
  if (!fileValue && !caption) return null;

  if (/^https?:\/\//i.test(fileValue)) {
    const record = {
      recordName: uuid('mediaurl-imp'),
      recordType: 'MediaURL',
      fields: {
        url: { value: fileValue, type: 'STRING' },
        caption: { value: caption || fileValue, type: 'STRING' },
      },
    };
    return { record, asset: null };
  }

  const recordType = mediaTypeForGedcomFile(fileName, formatNode?.value);
  const identifierField = identifierFieldForType(recordType);
  const match = findResourceForMediaPath(fileValue || fileName, resourceIndex);
  const recordName = uuid(recordType.toLowerCase() + '-imp');
  const fields = {
    caption: { value: caption || fileName || recordName, type: 'STRING' },
    ...(fileName ? {
      filename: { value: fileName, type: 'STRING' },
      fileName: { value: fileName, type: 'STRING' },
    } : {}),
  };
  if (identifierField && fileName) fields[identifierField] = { value: fileName, type: 'STRING' };

  let asset = null;
  if (match?.bytes?.length) {
    const assetId = `asset-${recordName}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    fields.assetIds = { value: [assetId], type: 'LIST' };
    asset = {
      assetId,
      ownerRecordName: recordName,
      sourceIdentifier: match.path || match.name || fileName,
      filename: match.name || fileName,
      mimeType: mimeTypeForName(match.name || fileName),
      size: match.bytes.length,
      dataBase64: bytesToBase64(match.bytes),
    };
  }

  return {
    record: {
      recordName,
      recordType,
      fields,
    },
    asset,
  };
}

function buildResourceIndex(files) {
  const byPath = new Map();
  const byName = new Map();
  for (const file of files || []) {
    if (!file?.bytes?.length) continue;
    const path = normalizePath(file.path || file.webkitRelativePath || file.name || '');
    const name = basename(file.name || path);
    const resource = { ...file, path, name };
    if (path) byPath.set(path.toLowerCase(), resource);
    if (name) byName.set(name.toLowerCase(), resource);
  }
  return { byPath, byName };
}

function findResourceForMediaPath(value, resourceIndex) {
  const path = normalizePath(value);
  if (!path) return null;
  return resourceIndex.byPath.get(path.toLowerCase()) || resourceIndex.byName.get(basename(path).toLowerCase()) || null;
}

/** GEDCOM 7 percent-encodes file paths; earlier versions write them as they are. */
function mediaPath(value, resourceIndex) {
  if (!/%[0-9a-f]{2}/i.test(value) || /^[a-z]+:\/\//i.test(value) || findResourceForMediaPath(value, resourceIndex)) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function nodeText(node, noteByXref = null) {
  if (!node) return '';
  if (noteByXref && /^@[^@]+@$/.test(String(node.value || '').trim())) {
    return noteByXref.get(String(node.value).trim()) || '';
  }
  let value = node.value || '';
  for (const c of node.children || []) {
    if (c.tag === 'CONC') value += c.value || '';
    if (c.tag === 'CONT') value += `\n${c.value || ''}`;
  }
  return value.trim();
}

function addressFromNode(node) {
  const addr = child(node, 'ADDR');
  const container = addr || node;
  const direct = nodeText(addr);
  const parts = [
    nodeText(child(container, 'ADR1')),
    nodeText(child(container, 'ADR2')),
    nodeText(child(container, 'CITY')),
    nodeText(child(container, 'STAE')),
    nodeText(child(container, 'POST')),
    nodeText(child(container, 'CTRY')),
  ].filter(Boolean);
  return [direct, ...parts.filter((part) => part !== direct)].filter(Boolean).join('\n').trim();
}

function placeFormFromHead(tree) {
  const head = (tree || []).find((node) => node.tag === 'HEAD');
  const form = child(child(head || { children: [] }, 'PLAC') || { children: [] }, 'FORM');
  return parsePlaceForm(form?.value);
}

function parsePlaceForm(value) {
  return String(value || '')
    .split(',')
    .map((part) => normalizePlaceFormSlot(part))
    .filter(Boolean);
}

function normalizePlaceFormSlot(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return '';
  if (['addr', 'addr1', 'adr1', 'street', 'subdivision'].includes(text)) return 'street';
  if (['addr2', 'adr2', 'locality', 'neighborhood'].includes(text)) return 'locality';
  if (['city', 'town', 'village', 'place'].includes(text)) return 'place';
  if (text === 'county') return 'county';
  if (['state', 'state/province', 'province', 'region'].includes(text)) return 'state';
  if (['country', 'nation'].includes(text)) return 'country';
  if (['area code', 'post code', 'postal code', 'zip code'].includes(text)) return 'postalCode';
  return typeToIdentifier(text).replace(/^./, (ch) => ch.toLowerCase());
}

function placeRecordFromGedcomPlace(recordName, placeText, placeForm = []) {
  const parts = String(placeText || '').split(',').map((part) => part.trim()).filter(Boolean);
  const fields = {
    placeName: { value: placeText, type: 'STRING' },
    cached_normallocationString: { value: placeText, type: 'STRING' },
    cached_normalLocationString: { value: placeText, type: 'STRING' },
    cached_standardizedLocationString: { value: parts.join(','), type: 'STRING' },
    cached_shortLocationString: { value: placeText, type: 'STRING' },
  };
  const slots = placeForm.length === parts.length ? placeForm : defaultPlaceSlots(parts.length);
  for (let i = 0; i < parts.length; i++) {
    const slot = slots[i];
    if (slot && parts[i] && !fields[slot]) fields[slot] = { value: parts[i], type: 'STRING' };
  }
  return { recordName, recordType: 'Place', fields };
}

function defaultPlaceSlots(count) {
  if (count <= 1) return ['place'];
  if (count === 2) return ['place', 'country'];
  if (count === 3) return ['place', 'state', 'country'];
  return ['place', 'county', 'state', 'country'];
}

function preserveExtensions(record, node, handledTags) {
  const extensions = (node?.children || [])
    .filter((childNode) => shouldPreserveNode(childNode, handledTags))
    .map(nodeToExtension);
  if (extensions.length) {
    record.fields.gedcomExtensions = { value: extensions, type: 'LIST' };
  }
  if (node?.xref) {
    record.fields.gedcomXref = { value: node.xref, type: 'STRING' };
  }
  return record;
}

function shouldPreserveNode(node, handledTags = new Set()) {
  if (!node?.tag) return false;
  if (node.tag === 'CONC' || node.tag === 'CONT') return false;
  if (handledTags.has(node.tag)) return false;
  // Imported as an event of its own: keeping the subtree too would double it.
  return !(node.tag.startsWith('_') && handledTags !== EVENT_HANDLED_TAGS && eventNameForNode(node));
}

function nodeToExtension(node) {
  return {
    tag: node.tag,
    value: nodeText(node),
    xref: node.xref || null,
    line: node.line || 0,
    children: (node.children || []).filter((item) => item.tag !== 'CONC' && item.tag !== 'CONT').map(nodeToExtension),
  };
}

function normalizePath(path = '') {
  return String(path).trim().replace(/\\/g, '/').replace(/^file:\/+/, '').replace(/^\/+/, '');
}

function basename(path = '') {
  return normalizePath(path).split('/').pop() || '';
}

function mediaTypeForGedcomFile(fileName = '', format = '') {
  const value = `${fileName} ${format}`.toLowerCase();
  if (/\b(pdf)\b|\.(pdf)$/.test(value)) return 'MediaPDF';
  if (/\b(mp3|wav|m4a|aac|aiff?|ogg|flac)\b|\.(mp3|m4a|aac|wav|aiff?|ogg|flac)$/.test(value)) return 'MediaAudio';
  if (/\b(mp4|mov|m4v|webm|avi)\b|\.(mov|mp4|m4v|webm|avi)$/.test(value)) return 'MediaVideo';
  return 'MediaPicture';
}

function identifierFieldForType(recordType) {
  return {
    MediaPicture: 'pictureFileIdentifier',
    MediaPDF: 'pdfFileIdentifier',
    MediaAudio: 'audioFileIdentifier',
    MediaVideo: 'videoFileIdentifier',
  }[recordType] || null;
}

function mimeTypeForName(fileName) {
  const name = String(fileName || '').toLowerCase();
  if (/\.(png)$/.test(name)) return 'image/png';
  if (/\.(jpe?g)$/.test(name)) return 'image/jpeg';
  if (/\.(gif)$/.test(name)) return 'image/gif';
  if (/\.(webp)$/.test(name)) return 'image/webp';
  if (/\.(pdf)$/.test(name)) return 'application/pdf';
  if (/\.(mp3)$/.test(name)) return 'audio/mpeg';
  if (/\.(wav)$/.test(name)) return 'audio/wav';
  if (/\.(m4a|aac)$/.test(name)) return 'audio/mp4';
  if (/\.(mp4|m4v)$/.test(name)) return 'video/mp4';
  if (/\.(mov)$/.test(name)) return 'video/quicktime';
  if (/\.(webm)$/.test(name)) return 'video/webm';
  return 'application/octet-stream';
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64');
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.slice(i, i + chunkSize));
  }
  return btoa(binary);
}


export function buildGedcomDataset(text, { sourceName = 'GEDCOM import', mediaFiles = [], resourceFiles = [] } = {}) {
  const { records, assets } = parseGedcomParts(text, { mediaFiles, resourceFiles });
  stampImportedSourceRelationLineage(records, {
    kind: 'gedcomImport',
    sourceName,
    summary: `GEDCOM import from ${sourceName}`,
    importMeta: { sourceName },
  });
  const recordMap = Object.fromEntries(records.map((record) => [record.recordName, record]));
  const counts = records.reduce((acc, record) => {
    acc[record.recordType] = (acc[record.recordType] || 0) + 1;
    return acc;
  }, {});
  const analysis = analyzeGedcomText(text);
  return {
    datasetSchemaVersion: DATASET_SCHEMA_VERSION,
    records: recordMap,
    assets,
    counts,
    treeName: sourceName.replace(/\.(ged|uged|uged16|gedcom)$/i, '') || 'GEDCOM import',
    meta: {
      sourceName,
      datasetSchemaVersion: DATASET_SCHEMA_VERSION,
      importFormat: 'gedcom',
      importedAt: new Date().toISOString(),
      gedcom: analysis,
    },
  };
}

function stubPerson(id, indi) {
  const fields = {};
  if (indi.xref) fields.gedcomXref = { value: indi.xref, type: 'STRING' };
  const nameNode = child(indi, 'NAME') || { children: [] };
  const piece = (tag) => nodeText(child(nameNode, tag));
  const name = nodeText(nameNode);
  // GEDCOM name format: "Given /Surname/ Suffix"
  const m = name.match(/^([^/]*?)\s*\/([^/]*)\/\s*(.*)$/);
  const given = m ? m[1].trim() : name.trim() || piece('GIVN');
  const surname = m ? m[2].trim() : name.trim() ? '' : piece('SURN');
  const suffix = piece('NSFX') || (m ? m[3].trim() : '');
  // `_FNAM` says where the first name ends when that is not the first space.
  const first = child(nameNode, '_FNAM') && given.startsWith(piece('_FNAM')) ? piece('_FNAM') : given.split(' ')[0];
  const middle = given.slice(first.length).trim();
  if (first) fields.firstName = { value: first, type: 'STRING' };
  if (middle) fields.nameMiddle = { value: middle, type: 'STRING' };
  if (surname) fields.lastName = { value: surname, type: 'STRING' };
  if (piece('NPFX')) fields.namePrefix = { value: piece('NPFX'), type: 'STRING' };
  if (suffix) fields.nameSuffix = { value: suffix, type: 'STRING' };
  if (given || surname) fields.cached_fullName = { value: `${given} ${surname}`.trim(), type: 'STRING' };
  const sex = child(indi, '_SEX')?.value || child(indi, 'SEX')?.value;
  const gender = { M: Gender.Male, F: Gender.Female, X: Gender.Intersex, U: Gender.UnknownGender }[sex];
  if (gender != null) fields.gender = { value: gender, type: 'NUMBER' };
  const references = new Set();
  for (const refn of children(indi, 'REFN')) {
    const type = nodeText(child(refn, 'TYPE'));
    const field = Object.keys(REFERENCE_NUMBERS).find((key) => REFERENCE_NUMBERS[key] === type);
    if (!field || fields[field] || !refn.value) continue;
    fields[field] = { value: refn.value, type: 'STRING' };
    references.add(refn);
  }
  if (references.size) indi = { ...indi, children: indi.children.filter((item) => !references.has(item)) };
  return preserveExtensions({ recordName: id, recordType: 'Person', fields }, indi, PERSON_HANDLED_TAGS);
}
function stubFamily(id, fam = null) {
  const fields = {};
  if (fam?.xref) fields.gedcomXref = { value: fam.xref, type: 'STRING' };
  return preserveExtensions({ recordName: id, recordType: 'Family', fields }, fam || { children: [] }, FAMILY_HANDLED_TAGS);
}
function stubSource(id, sour, noteByXref) {
  const fields = {};
  if (sour.xref) fields.gedcomXref = { value: sour.xref, type: 'STRING' };
  const title = nodeText(child(sour, 'TITL'));
  const author = nodeText(child(sour, 'AUTH'));
  const text = nodeText(child(sour, 'TEXT'));
  const publication = nodeText(child(sour, 'PUBL'));
  const abbreviation = nodeText(child(sour, 'ABBR'));
  const note = notesFromNode(sour, noteByXref).map((item) => item.text).join('\n');
  if (title) {
    fields.title = { value: title, type: 'STRING' };
    fields.cached_title = { value: title, type: 'STRING' };
  }
  if (author) fields.author = { value: author, type: 'STRING' };
  if (text) fields.text = { value: text, type: 'STRING' };
  if (publication) fields.publication = { value: publication, type: 'STRING' };
  if (abbreviation) fields.abbreviation = { value: abbreviation, type: 'STRING' };
  if (note) fields.note = { value: note, type: 'STRING' };
  return preserveExtensions({ recordName: id, recordType: 'Source', fields }, sour, SOURCE_HANDLED_TAGS);
}

function stubRepository(id, repo, noteByXref) {
  const fields = {};
  if (repo.xref) fields.gedcomXref = { value: repo.xref, type: 'STRING' };
  const name = nodeText(child(repo, 'NAME'));
  const address = addressFromNode(repo);
  const note = notesFromNode(repo, noteByXref).map((item) => item.text).join('\n');
  if (name) fields.name = { value: name, type: 'STRING' };
  if (address) fields.address = { value: address, type: 'STRING' };
  if (note) fields.note = { value: note, type: 'STRING' };
  const fieldForTag = { PHON: 'phone', EMAIL: 'email', EMAI: 'email', WWW: 'website', URL: 'website' };
  for (const [tag, fieldName] of Object.entries(fieldForTag)) {
    const value = nodeText(child(repo, tag));
    if (value) fields[fieldName] = { value, type: 'STRING' };
  }
  return preserveExtensions({ recordName: id, recordType: 'SourceRepository', fields }, repo, REPOSITORY_HANDLED_TAGS);
}

export async function importGedcomText(text, { replace = false, sourceName = 'GEDCOM import', mediaFiles = [], resourceFiles = [] } = {}) {
  const db = getAppDataClient().records;
  if (replace) {
    const dataset = buildGedcomDataset(text, { sourceName, mediaFiles, resourceFiles });
    return db.importDataset(dataset);
  }
  const { records, assets } = parseGedcomParts(text, { mediaFiles, resourceFiles });
  stampImportedSourceRelationLineage(records, {
    kind: 'gedcomImport',
    sourceName,
    summary: `GEDCOM import from ${sourceName}`,
    importMeta: { sourceName },
  });
  await db.transaction({ saveRecords: records, saveAssets: assets });
  return records.length;
}

function stampImportedSourceRelationLineage(records, batchDraft) {
  const sourceRelations = records.filter((record) => record.recordType === 'SourceRelation');
  if (!sourceRelations.length) return;
  const batch = createLineageBatchRecord(batchDraft);
  records.push(batch);
  for (const relation of sourceRelations) {
    const event = createLineageEventRecord({
      eventType: 'imported',
      operation: batchDraft.kind,
      sourceRelation: relation,
      lineageBatch: batch.recordName,
      details: batchDraft.summary,
    });
    const stamped = applySourceRelationLineageFields(relation, {
      lineageBatch: batch.recordName,
      operation: batchDraft.kind,
      createdByEvent: event.recordName,
      sourceRecord: relation.fields?.lineageSourceRecord?.value,
      targetRecord: relation.fields?.lineageTargetRecord?.value,
    });
    relation.fields = stamped.fields;
    records.push(event);
  }
}
