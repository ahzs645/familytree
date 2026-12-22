/**
 * Chart share-link payload builder & codec.
 *
 * Given an open chart document we walk the referenced persons/families N
 * generations, strip to the minimum fields needed for render (name, dates,
 * gender, parent/child refs), drop media blobs, and compress with LZ-string.
 *
 * The resulting token is safe to embed in a URL. The preview route rehydrates
 * this payload into a read-only chart render without hitting IndexedDB.
 */
import LZString from 'lz-string';
import { buildAncestorTree, buildDescendantTree } from './treeQuery.js';
import { buildHashShareUrl } from './shareRoute.js';

export const SHARE_PAYLOAD_VERSION = 1;

const BASE64_CHUNK_SIZE = 0x8000;

function bytesToBinary(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    const chunk = bytes.subarray(i, i + BASE64_CHUNK_SIZE);
    binary += String.fromCharCode(...chunk);
  }
  return binary;
}

function binaryToBytes(binary) {
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeBase64Url(bytes) {
  return btoa(bytesToBinary(bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function decodeBase64Url(value) {
  const padding = value.length % 4 === 0 ? '' : '='.repeat(4 - (value.length % 4));
  const base64 = `${value}${padding}`.replace(/-/g, '+').replace(/_/g, '/');
  return binaryToBytes(atob(base64));
}

async function buildChartSharePayload(chartDoc, {
  generationsUp = chartDoc?.builderConfig?.common?.generations ?? 5,
  generationsDown = chartDoc?.builderConfig?.common?.descendantGenerations ?? 3,
} = {}) {
  if (!chartDoc?.roots?.primaryPersonId) throw new Error('Chart has no root person selected.');

  const trees = pruneShareTrees(await buildShareTrees(chartDoc, { generationsUp, generationsDown }));

  return {
    version: SHARE_PAYLOAD_VERSION,
    chart: trimChartDocument(chartDoc),
    counts: countShareTrees(trees),
    rootPerson: pruneSharePerson(trees?.ancestorTree?.person || trees?.descendantTree?.person || null),
    trees,
    persons: {},
    families: {},
  };
}

/** Charts of one person's ancestors only, which can also follow only fathers or only mothers. */
const ANCESTOR_ONLY = new Set(['ancestor', 'fan', 'circular', 'fractal-tree', 'fractal-h-tree', 'square-tree']);

/**
 * What the chart draws and no more: a link is read by other people, so a
 * relative who is not on the chart must not travel in it.
 */
export async function buildShareTrees(chartDoc, { generationsUp, generationsDown }) {
  const rootId = chartDoc?.roots?.primaryPersonId;
  const secondId = chartDoc?.roots?.secondaryPersonId;
  if (!rootId) return {};
  const { chartType = 'ancestor', builderConfig = {} } = chartDoc;
  const descendantFan = chartType === 'fan' && builderConfig.fan?.mode === 'descendant';
  const ancestorOnly = ANCESTOR_ONLY.has(chartType) && !descendantFan;
  const descendantOnly = chartType === 'descendant' || descendantFan;
  const ancestorOptions = ancestorOnly ? { branch: builderConfig.ancestor?.branch } : undefined;

  const [ancestorTree, descendantTree, secondAncestorTree] = await Promise.all([
    descendantOnly ? null : buildAncestorTree(rootId, generationsUp, ancestorOptions),
    ancestorOnly || chartType === 'double-ancestor' ? null : buildDescendantTree(rootId, descendantFan ? generationsUp : generationsDown),
    secondId ? buildAncestorTree(secondId, generationsUp) : Promise.resolve(null),
  ]);

  return {
    ancestorTree,
    descendantTree,
    secondAncestorTree,
  };
}

export async function encodeSharePayload(payload) {
  const text = JSON.stringify(payload);
  return encodeBase64Url(LZString.compressToUint8Array(text));
}

export async function decodeSharePayload(token) {
  if (!token) throw new Error('Missing share token.');
  const text = LZString.decompressFromUint8Array(decodeBase64Url(token));
  if (!text) throw new Error('Unable to decode share token.');
  return JSON.parse(text);
}

export async function buildShareUrl(chartDoc, { baseUrl = window.location.origin, basePath = '/' } = {}) {
  const payload = await buildChartSharePayload(chartDoc);
  const token = await encodeSharePayload(payload);
  const url = buildShareLinkUrl(token, { baseUrl, basePath });
  return { url, token, payload };
}

export function buildShareLinkUrl(token, { baseUrl = window.location.origin, basePath = '/' } = {}) {
  return buildHashShareUrl(token, { baseUrl, basePath });
}

/** How many people and families the trees hold, each counted once. */
export function countShareTrees({ ancestorTree, descendantTree, secondAncestorTree } = {}) {
  const persons = new Set();
  const families = new Set();
  const addPerson = (person) => { if (person?.recordName) persons.add(person.recordName); };
  // A couple is known by its two people, so one that is in both trees counts once.
  const addCouple = (a, b) => families.add([a?.recordName, b?.recordName].filter(Boolean).sort().join('+'));
  const up = (node) => {
    if (!node) return;
    addPerson(node.person);
    if (node.father || node.mother) addCouple(node.father?.person, node.mother?.person);
    up(node.father);
    up(node.mother);
  };
  const down = (node) => {
    if (!node) return;
    addPerson(node.person);
    for (const union of node.unions) {
      addPerson(union.partner);
      addCouple(node.person, union.partner);
      union.children.forEach(down);
    }
  };
  up(ancestorTree);
  up(secondAncestorTree);
  down(descendantTree);
  return { persons: persons.size, families: families.size };
}

function pruneShareTrees(trees) {
  return {
    ancestorTree: pruneAncestorTree(trees?.ancestorTree),
    descendantTree: pruneDescendantTree(trees?.descendantTree),
    secondAncestorTree: pruneAncestorTree(trees?.secondAncestorTree),
  };
}

function pruneAncestorTree(node) {
  if (!node) return null;
  return {
    person: pruneSharePerson(node.person),
    father: pruneAncestorTree(node.father),
    mother: pruneAncestorTree(node.mother),
    generation: node.generation,
  };
}

function pruneDescendantTree(node) {
  if (!node) return null;
  return {
    person: pruneSharePerson(node.person),
    unions: (node.unions || []).map((union) => ({
      familyRecordName: union.familyRecordName,
      partner: pruneSharePerson(union.partner),
      children: (union.children || []).map(pruneDescendantTree).filter(Boolean),
    })),
    generation: node.generation,
  };
}

function pruneSharePerson(person) {
  if (!person) return null;
  return {
    recordName: person.recordName,
    fullName: person.fullName,
    gender: person.gender,
    birthDate: person.birthDate || '',
    deathDate: person.deathDate || '',
  };
}

function trimChartDocument(doc) {
  if (!doc) return null;
  // Only preserve the fields the read-only renderer actually consults.
  return {
    name: doc.name,
    chartType: doc.chartType,
    roots: { ...doc.roots },
    builderConfig: doc.builderConfig,
    compositorConfig: doc.compositorConfig,
    pageSetup: doc.pageSetup,
  };
}
