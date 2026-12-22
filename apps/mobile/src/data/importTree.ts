/**
 * Turns a picked or downloaded file into a dataset the store can take.
 *
 * All format knowledge is the core's: `parseSource` recognises the bytes,
 * `extractMFTPKGDataset` reads MacFamilyTree packages, the GEDCOM modules read
 * GEDCOM. This file only opens the package's SQLite database (the web app uses
 * sql.js for that) and sequences the steps.
 */
import { decodeGedcomBytes } from '@core/genealogyFileFormats.js';
import { analyzeGedcomText, buildGedcomDataset, canImportGedcomAnalysis } from '@core/gedcomImport.js';
import { parseSource } from '@core/import/parseSource.js';
import { isLockedFile } from '@core/lockedFile.js';
import { extractMFTPKGDataset } from '@core/mftpkgExtractor.js';
import { DATASET_SCHEMA_VERSION } from '@core/datasetSchemaVersion.js';
import { openPackageDatabase } from '../platform/database';
import type { PackageReader } from './driver';
import type { TreeDataset } from './records';

export type ImportStage = 'reading' | 'converting' | 'saving';

export class ImportError extends Error {
  constructor(readonly code: 'empty' | 'unsupported' | 'gedcom' | 'legacy' | 'locked' | 'network' | 'tooLarge', message?: string) {
    super(message ?? code);
  }
}

interface ResourceFile {
  path: string;
  name: string;
  bytes: Uint8Array;
}

type ParsedSource =
  | { kind: 'json'; data: TreeDataset }
  | { kind: 'sqlite'; bytes: Uint8Array }
  | { kind: 'gedcom'; bytes: Uint8Array }
  | { kind: 'zip-database'; dbBytes: Uint8Array; resourceFiles: ResourceFile[]; sourceName: string }
  | { kind: 'zip-gedcom'; gedBytes: Uint8Array; resourceFiles: ResourceFile[]; sourceName: string };

export interface ImportedTree {
  name: string;
  dataset: TreeDataset;
}

/** "Our%20Family.mftpkg.zip" -> "Our Family" */
export function treeNameFromFile(fileName: string): string {
  let name = fileName.split(/[\\/]/).pop() ?? '';
  try {
    name = decodeURIComponent(name);
  } catch {
    /* a literal % in the name */
  }
  return name
    .replace(/\.(zip|gdz)$/i, '')
    .replace(/\.(mftpkg|mftsql|mft|ged|gedcom|uged|uged16|json|db|sqlite)$/i, '')
    .replace(/_/g, ' ')
    .trim();
}

function fromPackage(reader: PackageReader, sourceName: string, resourceFiles: ResourceFile[]): TreeDataset {
  try {
    return extractMFTPKGDataset({
      query: (sql: string) => reader.query(sql),
      sourceName,
      resourceFiles,
    } as never) as unknown as TreeDataset;
  } finally {
    reader.close();
  }
}

function fromGedcom(bytes: Uint8Array, sourceName: string, resourceFiles: ResourceFile[]): TreeDataset {
  const text = decodeGedcomBytes(bytes, sourceName, { encoding: 'auto' } as never) as string;
  const analysis = analyzeGedcomText(text) as { issues: { severity: string; message: string; line?: number }[] };
  if (!canImportGedcomAnalysis(analysis as never, 'review')) {
    const first = analysis.issues.find((issue) => issue.severity === 'error');
    throw new ImportError('gedcom', first?.message);
  }
  return buildGedcomDataset(text, { sourceName, resourceFiles } as never) as unknown as TreeDataset;
}

export async function readTreeFile(bytes: Uint8Array, fileName: string): Promise<ImportedTree> {
  if (!bytes.length) throw new ImportError('empty');
  // Its cipher needs WebCrypto, which the phones' JavaScript engine does not have.
  if (isLockedFile(bytes)) throw new ImportError('locked');

  let parsed: ParsedSource;
  try {
    parsed = (await parseSource(bytes, fileName)) as unknown as ParsedSource;
  } catch (error) {
    if (/\.mft$/i.test(fileName)) throw new ImportError('legacy');
    throw new ImportError('unsupported', error instanceof Error ? error.message : undefined);
  }

  const fallback = treeNameFromFile(fileName);
  let dataset: TreeDataset;
  let name = fallback;
  switch (parsed.kind) {
    case 'json':
      dataset = parsed.data;
      break;
    case 'zip-database':
      name = treeNameFromFile(parsed.sourceName) || fallback;
      dataset = fromPackage(await openPackageDatabase(parsed.dbBytes), parsed.sourceName, parsed.resourceFiles);
      break;
    case 'zip-gedcom':
      dataset = fromGedcom(parsed.gedBytes, parsed.sourceName, parsed.resourceFiles);
      break;
    case 'gedcom':
      dataset = fromGedcom(parsed.bytes, fileName, []);
      break;
    default:
      dataset = fromPackage(await openPackageDatabase(parsed.bytes), fileName, []);
  }
  if (!dataset?.records || !Object.keys(dataset.records).length) throw new ImportError('empty');
  return { name, dataset };
}

/** Only http(s), and never plain http: a family tree is private data. */
export function normalizeTreeUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (url.protocol === 'http:') url.protocol = 'https:';
    return url.protocol === 'https:' && url.hostname.includes('.') ? url.toString() : null;
  } catch {
    return null;
  }
}

const MAX_DOWNLOAD = 500 * 1024 * 1024;

export async function downloadTreeFile(url: string): Promise<{ bytes: Uint8Array; fileName: string }> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    throw new ImportError('network', error instanceof Error ? error.message : undefined);
  }
  if (!response.ok) throw new ImportError('network', `HTTP ${response.status}`);
  if (Number(response.headers.get('content-length') ?? 0) > MAX_DOWNLOAD) throw new ImportError('tooLarge');
  const disposition = response.headers.get('content-disposition') ?? '';
  const named = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1];
  const fileName = named ?? new URL(url).pathname.split('/').pop() ?? '';
  return { bytes: new Uint8Array(await response.arrayBuffer()), fileName };
}

export function emptyDataset(): TreeDataset {
  return { records: {}, assets: [], datasetSchemaVersion: DATASET_SCHEMA_VERSION, meta: { source: 'new' } };
}
