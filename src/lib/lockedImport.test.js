/** A tree exported with a password comes back whole, and only with it. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getAppDataClient } from './data/index.js';
import { WrongPasswordError, isLockedFile } from './lockedFile.js';
import { ImportCanceledError, readTreeImport, storeTreeImport, treeNameFromFileName } from './treeImport.js';
import { clearTreeSnapshots } from './treeLibrary.js';
import { readRemoteDataset } from './remoteDataset.js';

const PASSWORD = 'olive press 7';
const people = [
  { recordName: 'p1', recordType: 'Person', fields: { cached_fullName: { value: 'Ada Oak' }, firstName: { value: 'Ada' }, lastName: { value: 'Oak' } } },
  { recordName: 'p2', recordType: 'Person', fields: { cached_fullName: { value: 'سالم البستاني' }, firstName: { value: 'سالم' }, lastName: { value: 'البستاني' } } },
];
const recordsOf = (dataset) => Object.values(dataset.records);
const namesOf = (dataset) => recordsOf(dataset).filter((record) => record.recordType === 'Person')
  .map((record) => record.fields.cached_fullName.value).sort();

let saved;
beforeEach(async () => {
  await getAppDataClient().records.clearAll();
  await clearTreeSnapshots();
  await getAppDataClient().records.importDataset({ records: Object.fromEntries(people.map((record) => [record.recordName, record])) });
  saved = null;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob) => { saved = { blob }; return 'blob:test'; }, revokeObjectURL: () => {} }));
  vi.stubGlobal('document', {
    body: { appendChild: () => {} },
    createElement: () => ({ click() { saved.name = this.download; }, remove() {} }),
  });
});
afterEach(() => vi.unstubAllGlobals());

const savedBytes = async () => new Uint8Array(await saved.blob.arrayBuffer());

it.each([
  ['package', async (options) => (await import('./backup.js')).downloadMFTPackage(options), /\.mftpkg\.locked$/],
  ['backup', async (options) => (await import('./backup.js')).downloadBackup(options), /-backup\.json\.locked$/],
  ['GEDCOM', async (options) => (await import('./gedcomExport.js')).downloadGedcom(options), /\.ged\.locked$/],
  ['GEDCOM with pictures', async (options) => (await import('./gedcomExport.js')).downloadGedZip(options), /\.zip\.locked$/],
])('locks a %s and opens it again after a wrong password', async (_label, download, fileName) => {
  await download({ password: PASSWORD });
  expect(saved.name).toMatch(fileName);
  const bytes = await savedBytes();
  expect(isLockedFile(bytes)).toBe(true);

  const askPassword = vi.fn(async ({ unlock }) => {
    await expect(unlock('olive press 8')).rejects.toBeInstanceOf(WrongPasswordError);
    return unlock(PASSWORD);
  });
  const read = await readTreeImport((importer) => importer.importFromBytes(bytes, 'renamed'), { askPassword });
  expect(askPassword).toHaveBeenCalledTimes(1);
  expect(namesOf(read.dataset)).toEqual(['Ada Oak', 'سالم البستاني']);
  expect(`${read.result.fileName}.locked`).toBe(saved.name);

  await getAppDataClient().records.clearAll();
  await storeTreeImport(read, { name: 'Oaks' });
  expect((await getAppDataClient().records.query('Person', { limit: 10 })).records).toHaveLength(2);
});

it('leaves a file unlocked without a password', async () => {
  await (await import('./backup.js')).downloadBackup();
  expect(saved.name).toMatch(/-backup\.json$/);
  expect(isLockedFile(await savedBytes())).toBe(false);
});

it('gives back exactly the records of a locked backup', async () => {
  await (await import('./backup.js')).downloadBackup({ password: PASSWORD });
  const bytes = await savedBytes();
  const { dataset } = await readTreeImport((importer) => importer.importFromBytes(bytes, 'x'), { askPassword: ({ unlock }) => unlock(PASSWORD) });
  expect(recordsOf(dataset).map(({ recordName, fields }) => ({ recordName, fields })))
    .toEqual(people.map(({ recordName, fields }) => ({ recordName, fields })));
});

it('writes nothing when the password question is canceled', async () => {
  await (await import('./backup.js')).downloadBackup({ password: PASSWORD });
  const bytes = await savedBytes();
  await expect(readTreeImport((importer) => importer.importFromBytes(bytes, 'x.locked'), { askPassword: async () => null }))
    .rejects.toBeInstanceOf(ImportCanceledError);
  expect((await getAppDataClient().records.query('Person', { limit: 10 })).records).toHaveLength(2);
});

it('knows a locked file behind a link by its bytes, whatever the server calls it', async () => {
  await (await import('./backup.js')).downloadBackup({ password: PASSWORD });
  const bytes = await savedBytes();
  vi.stubGlobal('fetch', async () => new Response(bytes, { headers: { 'content-type': 'application/json' } }));
  const read = await readTreeImport(
    (importer) => readRemoteDataset('https://example.org/tree.json', importer),
    { askPassword: ({ unlock }) => unlock(PASSWORD) },
  );
  expect(namesOf(read.dataset)).toHaveLength(2);
});

it('names a tree without the locked ending', () => {
  expect(treeNameFromFileName('Oaks-backup.json.locked')).toBe('Oaks');
});
