// Importing must never cost anyone the tree they had open.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAppDataClient } from './data/index.js';
import { restoreBackupSnapshot, saveBackupSettings, takeBackupSnapshot, listBackupHistory } from './backup.js';
import { EmptyImportError, IMPORT_TARGET, readTreeImport, storeTreeImport, treeImportToMergeJSON, treeNameFromFileName } from './treeImport.js';
import { mergeBackupJSONWithResolutions } from './mergeImport.js';
import {
  clearTreeSnapshots,
  getActiveTreeId,
  getOpenTree,
  importAsNewTree,
  listTreeSnapshots,
  setActiveTreeId,
  startNewTree,
  switchToTree,
} from './treeLibrary.js';

vi.stubGlobal('localStorage', {
  store: new Map(),
  getItem(k) { return this.store.get(k) ?? null; },
  setItem(k, v) { this.store.set(k, String(v)); },
  removeItem(k) { this.store.delete(k); },
});

const gedcom = (...names) => new TextEncoder().encode([
  '0 HEAD', '1 CHAR UTF-8', '1 GEDC', '2 VERS 5.5.1',
  ...names.flatMap((name, i) => [`0 @I${i}@ INDI`, `1 NAME ${name}`]),
  '0 TRLR',
].join('\n'));

const read = (fileName, ...names) => readTreeImport((importer) => importer.importFromBytes(gedcom(...names), fileName));

const personNames = async () => (await getAppDataClient().records.query('Person', { limit: 100 })).records
  .map((record) => record.fields.cached_fullName.value).sort();

beforeEach(async () => {
  await getAppDataClient().records.clearAll();
  await clearTreeSnapshots();
});

describe('importing while a tree is open', () => {
  it('adds a new tree, and the open one can be reopened intact', async () => {
    await storeTreeImport(await read('oak.ged', 'Ada /Oak/', 'Ben /Oak/'), { name: 'Oak' });
    const oakId = getActiveTreeId();
    await getAppDataClient().meta.setMany({ savedBooks: [{ id: 'b1' }], appPreferences: { localization: { locale: 'vi' } } });

    await storeTreeImport(await read('elm.ged', 'Cy /Elm/'), { name: 'Elm' });

    expect(await personNames()).toEqual(['Cy Elm']);
    expect(getActiveTreeId()).not.toBe(oakId);
    expect((await listTreeSnapshots({ sortBy: 'name' })).map((tree) => tree.name)).toEqual(['Elm', 'Oak']);
    // The new tree starts without the other one's books but with the app's settings.
    expect(await getAppDataClient().meta.get('savedBooks')).toBeNull();
    expect(await getAppDataClient().meta.get('appPreferences')).toEqual({ localization: { locale: 'vi' } });

    await switchToTree(oakId);
    expect(await personNames()).toEqual(['Ada Oak', 'Ben Oak']);
    expect(await getAppDataClient().meta.get('savedBooks')).toEqual([{ id: 'b1' }]);
    expect((await listTreeSnapshots()).length).toBe(2);
  });

  it('reads a file without writing anything', async () => {
    await storeTreeImport(await read('oak.ged', 'Ada /Oak/'), { name: 'Oak' });
    const { result } = await read('elm.ged', 'Cy /Elm/');
    expect(result.total).toBeGreaterThan(0);
    expect(await personNames()).toEqual(['Ada Oak']);
  });

  it('keeps the open tree active when storing the new one fails', async () => {
    await storeTreeImport(await read('oak.ged', 'Ada /Oak/'), { name: 'Oak' });
    const oakId = getActiveTreeId();
    await expect(importAsNewTree(async () => { throw new Error('disk full'); })).rejects.toThrow('disk full');
    expect(getActiveTreeId()).toBe(oakId);
    expect(await personNames()).toEqual(['Ada Oak']);
  });

  it('replaces the open tree in place, name included', async () => {
    await storeTreeImport(await read('oak.ged', 'Ada /Oak/'), { name: 'Oak' });
    const oakId = getActiveTreeId();
    await storeTreeImport(await read('elm.ged', 'Cy /Elm/'), { target: IMPORT_TARGET.REPLACE, name: 'Elm' });
    expect(getActiveTreeId()).toBe(oakId);
    expect((await listTreeSnapshots()).map((tree) => tree.name)).toEqual(['Elm']);
  });

  it('merges into the open tree', async () => {
    await storeTreeImport(await read('oak.ged', 'Ada /Oak/'), { name: 'Oak' });
    await mergeBackupJSONWithResolutions(treeImportToMergeJSON(await read('elm.ged', 'Cy /Elm/')), {});
    expect(await personNames()).toEqual(['Ada Oak', 'Cy Elm']);
  });

  it('refuses a file without records instead of emptying the tree', async () => {
    await storeTreeImport(await read('oak.ged', 'Ada /Oak/'), { name: 'Oak' });
    await expect(readTreeImport((importer) => importer.importFromJSON({}))).rejects.toThrow(EmptyImportError);
    expect(await personNames()).toEqual(['Ada Oak']);
  });
});

describe('importing without an open tree', () => {
  it('fills the tree that was just named', async () => {
    const id = await startNewTree('Birch');
    await storeTreeImport(await read('birch.ged', 'Dee /Birch/'), { name: 'Birch' });
    expect(getActiveTreeId()).toBe(id);
    expect((await listTreeSnapshots()).length).toBe(1);
  });

  it('does not write over the saved copy of a tree whose data was cleared', async () => {
    await storeTreeImport(await read('oak.ged', 'Ada /Oak/'), { name: 'Oak' });
    await getAppDataClient().records.clearAll();
    expect(await getOpenTree()).toBeNull();
    await storeTreeImport(await read('elm.ged', 'Cy /Elm/'), { name: 'Elm' });
    const oak = (await listTreeSnapshots()).find((tree) => tree.name === 'Oak');
    await switchToTree(oak.id);
    expect(await personNames()).toEqual(['Ada Oak']);
  });

  it('switching trees after clearing keeps the saved copy too', async () => {
    await storeTreeImport(await read('oak.ged', 'Ada /Oak/'), { name: 'Oak' });
    await storeTreeImport(await read('elm.ged', 'Cy /Elm/'), { name: 'Elm' });
    const elmId = getActiveTreeId();
    const oak = (await listTreeSnapshots()).find((tree) => tree.name === 'Oak');
    await getAppDataClient().records.clearAll();
    await switchToTree(oak.id);
    await switchToTree(elmId);
    expect(await personNames()).toEqual(['Cy Elm']);
    setActiveTreeId(null);
  });
});

describe('going back to an automatic backup', () => {
  it('keeps pictures, books and the other backups, and can itself be undone', async () => {
    const client = getAppDataClient();
    await storeTreeImport(await read('oak.ged', 'Ada /Oak/'), { name: 'Oak' });
    await client.assets.save({ assetId: 'a1', ownerRecordName: 'm1', dataBase64: 'eA==' });
    await client.meta.set('savedBooks', [{ id: 'b1' }]);
    await saveBackupSettings({ retention: 5 });
    const entry = await takeBackupSnapshot();
    await mergeBackupJSONWithResolutions(treeImportToMergeJSON(await read('elm.ged', 'Cy /Elm/')), {});

    await restoreBackupSnapshot(entry.id);

    expect(await personNames()).toEqual(['Ada Oak']);
    expect(await client.assets.count()).toBe(1);
    expect(await client.meta.get('savedBooks')).toEqual([{ id: 'b1' }]);
    const [latest, ...older] = await listBackupHistory();
    expect(older.map((item) => item.id)).toEqual([entry.id]);
    await restoreBackupSnapshot(latest.id);
    expect(await personNames()).toEqual(['Ada Oak', 'Cy Elm']);
  });
});

it('names a tree after its file', () => {
  expect(treeNameFromFileName('Oak family.mftpkg.zip')).toBe('Oak family');
  expect(treeNameFromFileName('oak-2026-01-02-101010-backup.json')).toBe('oak-2026-01-02-101010');
  expect(treeNameFromFileName('oak.GED')).toBe('oak');
});
