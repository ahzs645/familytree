/**
 * GEDCOM export: 5.5.1 (the default, read by everything) and 7.0.
 *
 * This file loads the records, applies the privacy policy, gathers media and
 * packages the result. What is written is decided once, in
 * gedcom/exportTree.js; gedcom/serialize551.js and gedcom/serialize70.js spell
 * that tree for each version.
 */
import { getAppDataClient } from './data/index.js';
import { refToRecordName } from './recordRef.js';
import { livingPersonIds } from './livingPeople.js';
import { isPublicRecord, maskDetails, DEFAULT_PRIVACY_POLICY } from './privacy.js';
import { getActivePrivacyPolicy } from './appPreferences.js';
import { getAuthorInfo } from './authorInfo.js';
import { listCustomTypes } from './customTypes.js';
import { gedcomDay } from './gedcom/dates.js';
import { buildGedcomTree } from './gedcom/exportTree.js';
import { textLines } from './gedcom/lines.js';
import { serializeGedcom551 } from './gedcom/serialize551.js';
import { serializeGedcom70 } from './gedcom/serialize70.js';
import { saveFile } from './saveFile.js';

export const GEDCOM_VERSIONS = Object.freeze(['5.5.1', '7.0']);
export const DEFAULT_GEDCOM_VERSION = '5.5.1';

const RECORD_TYPES = [
  'Person', 'Family', 'ChildRelation', 'PersonEvent', 'FamilyEvent', 'PersonFact', 'AdditionalName',
  'AssociateRelation', 'MilkKinship', 'TribalAffiliation', 'TribalAffiliationRelation',
  'Place', 'Coordinate', 'Source', 'SourceRepository', 'SourceRelation', 'Note',
];

/** One structure as 5.5.1 lines, long and multi-line text split with CONC and CONT. */
export function formatGedcomTextLines(level, tag, value) {
  return String(value ?? '') ? textLines(level, tag, value, '5.5.1') : [];
}

/** Subtrees kept from an imported file, as lines, with pointers renamed where they are known. */
export function formatGedcomExtensions(extensions, baseLevel = 1, pointerMap = new Map()) {
  const lines = [];
  for (const extension of Array.isArray(extensions) ? extensions : []) {
    if (!extension?.tag || extension.tag === 'CONC' || extension.tag === 'CONT') continue;
    const value = pointerMap.get(extension.value) || extension.value || '';
    lines.push(
      `${baseLevel} ${extension.xref ? `${extension.xref} ` : ''}${extension.tag}${value ? ` ${value}` : ''}`,
      ...formatGedcomExtensions(extension.children, baseLevel + 1, pointerMap),
    );
  }
  return lines;
}

const MEDIA_TYPES = ['MediaPicture', 'MediaPDF', 'MediaAudio', 'MediaVideo', 'MediaURL'];

const MIME_BY_EXTENSION = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', tif: 'image/tiff', bmp: 'image/bmp',
  pdf: 'application/pdf', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
};

function mediaForm(mimeType, filename) {
  const mime = String(mimeType || '').toLowerCase();
  const named = String(filename || '').toLowerCase().match(/\.([a-z0-9]{2,4})$/)?.[1];
  const ext = Object.keys(MIME_BY_EXTENSION).find((key) => MIME_BY_EXTENSION[key] === mime) || named || 'jpg';
  return { ext, mime: MIME_BY_EXTENSION[ext] || mime || 'application/octet-stream' };
}

/** Paths in FILE are URL references, so only characters that need no escaping. */
function mediaPath(recordName, ext) {
  return `media/${String(recordName).replace(/[^A-Za-z0-9._-]/g, '_')}.${ext}`;
}

/**
 * Media attached to exported records: MediaRelation → media record → stored
 * asset. Files that are not stored in this browser are left out, because a
 * GEDCOM that names a file nobody has is worse than one that does not.
 */
async function collectGedcomMedia(client, targetIds) {
  const [relations, ...byType] = await Promise.all([
    queryAll(client, 'MediaRelation'),
    ...MEDIA_TYPES.map((type) => queryAll(client, type)),
  ]);
  const mediaById = new Map(byType.flat().filter(isPublicRecord).map((record) => [record.recordName, record]));
  const byRecord = new Map();
  const objects = [];
  const files = [];
  const planned = new Map();

  const plan = async (record) => {
    const title = record.fields?.caption?.value || record.fields?.title?.value || '';
    const url = record.recordType === 'MediaURL' ? String(record.fields?.url?.value || '') : '';
    if (url) return { path: url, form: { ext: 'htm', mime: 'text/html' }, title };
    const asset = await findAsset(client, record);
    if (!asset?.dataBase64) return null;
    const form = mediaForm(asset.mimeType, record.fields?.filename?.value || asset.filename);
    const path = mediaPath(record.recordName, form.ext);
    files.push({ path, dataBase64: asset.dataBase64, mimeType: asset.mimeType || form.mime });
    return { path, form, title };
  };

  for (const relation of relations) {
    const target = refToRecordName(relation.fields?.target?.value);
    const record = mediaById.get(refToRecordName(relation.fields?.media?.value));
    if (!record || !targetIds.has(target)) continue;
    if (!planned.has(record.recordName)) {
      const item = await plan(record);
      if (item) objects.push({ ...item, xref: `@O${objects.length + 1}@` });
      planned.set(record.recordName, item ? objects.at(-1) : null);
    }
    const item = planned.get(record.recordName);
    if (!item) continue;
    if (!byRecord.has(target)) byRecord.set(target, []);
    if (!byRecord.get(target).includes(item)) byRecord.get(target).push(item);
  }
  return { byRecord, objects, files };
}

async function findAsset(client, record) {
  try {
    const [assetId] = record.fields?.assetIds?.value || [];
    const asset = assetId ? await client.assets.get(assetId) : null;
    if (asset || typeof client.assets?.listForRecord !== 'function') return asset;
    return (await client.assets.listForRecord(record.recordName) || [])[0] || null;
  } catch {
    return null;
  }
}

async function queryAll(client, type) {
  return (await client.records.query(type, { limit: 100000 }))?.records || [];
}

/**
 * The tree as GEDCOM text.
 *
 * @param {object} [options]
 * @param {'5.5.1' | '7.0'} [options.version]
 * @param {boolean} [options.hideLiving] leave living people out
 * @param {boolean} [options.hideLivingDetailsOnly] keep them, without details
 * @param {number} [options.livingThresholdYears]
 * @param {string} [options.undatedPersons] see livingPersonIds()
 * @param {Set<string>} [options.personIds] only these people
 * @param {boolean} [options.includeMedia] write OBJE records
 * @param {object[]} [options.collectMedia] receives the files OBJE refers to
 */
export async function buildGedcom({ version = DEFAULT_GEDCOM_VERSION, ...options } = {}) {
  if (!GEDCOM_VERSIONS.includes(version)) throw new Error(`Unknown GEDCOM version: ${version}`);
  const policy = {
    ...DEFAULT_PRIVACY_POLICY,
    hideLivingPersons: !!options.hideLiving,
    hideLivingDetailsOnly: !!options.hideLivingDetailsOnly,
    livingPersonThresholdYears: Number.isFinite(+options.livingThresholdYears) ? +options.livingThresholdYears : DEFAULT_PRIVACY_POLICY.livingPersonThresholdYears,
  };
  const client = getAppDataClient();
  const loaded = await Promise.all(RECORD_TYPES.map((type) => queryAll(client, type)));
  const data = Object.fromEntries(RECORD_TYPES.map((type, index) => [type, loaded[index].filter(isPublicRecord)]));

  const hideLiving = policy.hideLivingPersons || policy.hideLivingDetailsOnly;
  const livingIds = hideLiving ? livingPersonIds({
    persons: data.Person, families: data.Family, childRels: data.ChildRelation, personEvents: data.PersonEvent,
  }, { years: policy.livingPersonThresholdYears, undated: options.undatedPersons }) : new Set();
  const living = (record) => livingIds.has(record.recordName);

  if (options.personIds) data.Person = data.Person.filter((record) => options.personIds.has(record.recordName));
  if (policy.hideLivingPersons && !policy.hideLivingDetailsOnly) data.Person = data.Person.filter((record) => !living(record));
  const maskedPersonIds = new Set(policy.hideLivingDetailsOnly ? data.Person.filter(living).map((record) => record.recordName) : []);
  data.Person = data.Person.map((record) => (maskedPersonIds.has(record.recordName) ? maskDetails(record) : record));

  data.Source = withoutSourcesAbout(livingIds, data);

  const personIds = new Set(data.Person.map((record) => record.recordName));
  const familiesWithChildren = new Set(data.ChildRelation
    .filter((relation) => personIds.has(refToRecordName(relation.fields?.child?.value)))
    .map((relation) => refToRecordName(relation.fields?.family?.value)));
  data.Family = data.Family.filter((family) => (
    personIds.has(refToRecordName(family.fields?.man?.value))
    || personIds.has(refToRecordName(family.fields?.woman?.value))
    || familiesWithChildren.has(family.recordName)
  ));

  const [author, customLabels] = await Promise.all([getAuthorInfo().catch(() => null), loadCustomLabels()]);
  const media = options.includeMedia
    ? await collectGedcomMedia(client, mediaTargets(data, maskedPersonIds))
    : { byRecord: new Map(), objects: [], files: [] };
  options.collectMedia?.push(...media.files);

  const tree = buildGedcomTree(data, { maskedPersonIds, author, media, customLabels });
  const now = new Date();
  const stamp = {
    today: gedcomDay({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }),
    now: [now.getHours(), now.getMinutes(), now.getSeconds()].map((part) => String(part).padStart(2, '0')).join(':'),
  };
  return version === '7.0' ? serializeGedcom70(tree, stamp) : serializeGedcom551(tree, stamp);
}

/** The sources, but not those that are only cited for these people, their marriages and their events. */
function withoutSourcesAbout(ids, data) {
  if (!ids.size) return data.Source;
  const about = (record, ...fields) => fields.some((field) => ids.has(refToRecordName(record.fields?.[field]?.value)));
  const families = new Set(data.Family.filter((family) => about(family, 'man', 'woman')).map((family) => family.recordName));
  const hidden = new Set([...ids, ...families]);
  for (const type of ['PersonEvent', 'PersonFact', 'AdditionalName']) {
    for (const record of data[type]) if (about(record, 'person')) hidden.add(record.recordName);
  }
  for (const event of data.FamilyEvent) if (families.has(refToRecordName(event.fields?.family?.value))) hidden.add(event.recordName);
  const cited = new Map();
  for (const relation of data.SourceRelation) {
    const source = refToRecordName(relation.fields?.source?.value);
    cited.set(source, (cited.get(source) ?? true) && hidden.has(refToRecordName(relation.fields?.target?.value)));
  }
  return data.Source.filter((source) => !cited.get(source.recordName));
}

/** Records whose media goes along: not those of people whose details stay out. */
function mediaTargets(data, maskedPersonIds) {
  const personIds = new Set(data.Person.map((record) => record.recordName).filter((id) => !maskedPersonIds.has(id)));
  const families = data.Family.filter((family) => (
    !maskedPersonIds.has(refToRecordName(family.fields?.man?.value)) && !maskedPersonIds.has(refToRecordName(family.fields?.woman?.value))
  ));
  const familyIds = new Set(families.map((record) => record.recordName));
  return new Set([
    ...personIds,
    ...familyIds,
    ...data.Source.map((record) => record.recordName),
    ...data.PersonEvent.filter((event) => personIds.has(refToRecordName(event.fields?.person?.value))).map((record) => record.recordName),
    ...data.FamilyEvent.filter((event) => familyIds.has(refToRecordName(event.fields?.family?.value))).map((record) => record.recordName),
  ]);
}

/** Names of the types the reader added themselves, by their stored id. */
async function loadCustomLabels() {
  try {
    const lists = await Promise.all(['event', 'fact', 'additionalName'].map((category) => listCustomTypes(category)));
    return new Map(lists.flat().map((type) => [type.id, type.label]));
  } catch {
    return new Map();
  }
}

function withPrivacyPreference(overrides) {
  const policy = getActivePrivacyPolicy();
  return {
    hideLiving: policy.hideLivingPersons,
    hideLivingDetailsOnly: policy.hideLivingDetailsOnly,
    livingThresholdYears: policy.livingPersonThresholdYears,
    undatedPersons: policy.undatedPersons,
    ...overrides,
  };
}

function exportFileName(extension) {
  return `cloudtreeweb-${new Date().toISOString().slice(0, 10)}.${extension}`;
}

export async function downloadGedcom(overrides = {}) {
  const text = await buildGedcom(withPrivacyPreference(overrides));
  await saveFile(new Blob([text], { type: 'text/plain;charset=utf-8' }), exportFileName('ged'), overrides);
}

/**
 * The GEDCOM with its media files. GEDCOM 7 defines this package: a zip named
 * `.gdz` with the document at `gedcom.ged` and media at the paths it refers
 * to. 5.5.1 has no such format, so the same layout is offered as a plain zip.
 */
export async function buildGedcomPackage(overrides = {}) {
  const files = [];
  const text = await buildGedcom({ ...withPrivacyPreference(overrides), includeMedia: true, collectMedia: files });
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  zip.file('gedcom.ged', text);
  for (const file of files) zip.file(file.path, file.dataBase64, { base64: true });
  return { zip, extension: overrides.version === '7.0' ? 'gdz' : 'zip' };
}

export async function downloadGedZip(overrides = {}) {
  const { zip, extension } = await buildGedcomPackage(overrides);
  await saveFile(await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), exportFileName(extension), overrides);
}
