/**
 * Reading a family tree file, and putting it somewhere, as two steps.
 *
 * Importers used to do both at once, and the "somewhere" was always the open
 * tree: the file replaced it, and the library copy with it. Reading first
 * means a bad file fails before anything is touched, and lets the app say what
 * is in the file when it asks where it should go
 * (components/useTreeImport.jsx does the asking).
 */
import { persistDataset } from './import/persistDataset.js';
import { mftpkgDatasetToBackupJSON } from './mergeImport.js';
import { importAsNewTree, importReplacingOpenTree } from './treeLibrary.js';

export const IMPORT_TARGET = Object.freeze({
  NEW: 'new',
  MERGE: 'merge',
  REPLACE: 'replace',
});

/** Thrown when a file was read but holds no records. Writing it would empty the tree. */
export class EmptyImportError extends Error {
  constructor() {
    super('The file has no family tree records.');
    this.name = 'EmptyImportError';
  }
}

/** The person closed the password sheet. Nothing was read, nothing to report. */
export class ImportCanceledError extends Error {
  constructor() {
    super('The import was canceled.');
    this.name = 'ImportCanceledError';
  }
}

function recordsOf(dataset) {
  return Object.values(dataset?.records || dataset || {}).filter((record) => record?.recordName);
}

/**
 * Run an importer without writing anything.
 *
 * `run` receives an MFTPKGImporter and calls whichever `importFrom…` fits the
 * source. Resolves to `{ dataset, result }`, `result` being what the importer
 * reports (counts, GEDCOM issues, tree name). `askPassword` opens locked files;
 * see MFTPKGImporter.
 */
export async function readTreeImport(run, { onProgress, askPassword } = {}) {
  const { MFTPKGImporter } = await import('./MFTPKGImporter.js');
  let dataset = null;
  const importer = new MFTPKGImporter({
    persist: async (read) => {
      dataset = read;
      return recordsOf(read).length;
    },
    askPassword: askPassword && (async (question) => {
      const opened = await askPassword(question);
      if (!opened) throw new ImportCanceledError();
      return opened;
    }),
  });
  importer.onProgress = onProgress || null;
  const result = await run(importer);
  if (!recordsOf(dataset).length) throw new EmptyImportError();
  return { dataset, result };
}

/** Write a read import to a new tree, or over the open one. */
export async function storeTreeImport({ dataset, result }, { target = IMPORT_TARGET.NEW, name = '', fallbackName = '' } = {}) {
  const load = async () => {
    await persistDataset(dataset);
    return result;
  };
  if (target === IMPORT_TARGET.REPLACE) return importReplacingOpenTree(load, { name, fallbackName });
  if (target === IMPORT_TARGET.NEW) return importAsNewTree(load, { name, fallbackName });
  throw new Error(`Unknown import target: ${target}`);
}

/** The same import in the shape planMerge() and the merge writers take. */
export function treeImportToMergeJSON({ dataset, result }, fallbackName = '') {
  const records = Object.fromEntries(recordsOf(dataset).map((record) => [record.recordName, record]));
  return mftpkgDatasetToBackupJSON({ ...dataset, records }, { sourceName: result?.treeName || fallbackName });
}

/** Tree name for a file that does not carry one: its own name, minus extensions. */
export function treeNameFromFileName(fileName) {
  return String(fileName || '')
    .replace(/\.locked$/i, '')
    .replace(/(-backup)?\.(mftpkg\.zip|mftpkg|mftsql|zip|gdz|ged|uged|uged16|gedcom|json|sqlite|db)$/i, '')
    .trim();
}
