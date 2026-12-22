import { beforeEach, describe, expect, it } from 'vitest';
import { getAppDataClient } from '@core/data/AppDataClient.js';
import { subscribeRecordChanges } from '@core/data/recordEvents.js';
import { saveWithChangeLog } from '@core/changeLog.js';
import { exportBackup } from '@core/backup.js';
import { buildGedcom } from '@core/gedcomExport.js';
import { findRelationshipPaths } from '@core/relationshipPath.js';
import { deletePerson } from '@core/subtree.js';
import { getLocalDatabase, LocalDatabase } from '../src/data/LocalDatabase';
import * as library from '../src/data/treeLibrary';
import { memoryDrivers } from './nodeDriver';
import { person, sampleDataset, sampleRecords } from './fixtures';

beforeEach(() => {
  library.useDriversForTesting(memoryDrivers());
});

const records = () => getAppDataClient().records;

describe('SQLite record store behind the shared data client', () => {
  it('returns records exactly as they were imported, after reopening the file', async () => {
    const drivers = memoryDrivers();
    const first = new LocalDatabase(await drivers.open('a.db'));
    await first.importDataset(sampleDataset());
    const second = new LocalDatabase(await drivers.open('a.db'));
    const byName = (a: { recordName: string }, b: { recordName: string }) => (a.recordName < b.recordName ? -1 : 1);
    expect(await second.getAllRecords()).toEqual(sampleRecords().sort(byName));
  });

  it('answers reference, search, sort and limit queries', async () => {
    await library.createTree('Olive', sampleDataset());
    const children = await records().query('ChildRelation', { referenceField: 'family', referenceValue: 'f1' });
    expect(children.records.map((r: any) => r.recordName)).toEqual(['f1-rana', 'f1-salim']);
    const found = await records().query('Person', { searchText: 'عمر' });
    expect(found.records.map((r: any) => r.recordName)).toEqual(['omar']);
    const limited = await records().query('Person', { limit: 3 });
    expect(limited.records).toHaveLength(3);
    expect(limited.hasMore).toBe(true);
  });

  it('gives callers copies, so editing one does not hide the change from the log', async () => {
    await library.createTree('Olive', sampleDataset());
    const record: any = await records().get('noor');
    record.fields.firstName = { value: 'نورا', type: 'STRING' };
    await saveWithChangeLog(record);
    const { records: log } = await records().query('ChangeLogEntry');
    expect(log).toHaveLength(1);
    const { records: details } = await records().query('ChangeLogSubEntry');
    expect((details[0] as any).fields).toMatchObject({ fieldName: { value: 'firstName' }, oldValue: { value: 'نور' }, newValue: { value: 'نورا' } });
  });

  it('rolls a failed transaction back in the file and in memory', async () => {
    await library.createTree('Olive', sampleDataset());
    const broken: any = { ...person('broken', 'x', 0), recordName: null };
    await expect(records().transaction({ saveRecords: [person('new', 'y', 0), broken] } as any)).rejects.toThrow();
    expect(await records().get('new')).toBeUndefined();
    expect(await records().count()).toBe(sampleRecords().length);
  });

  it('announces which record types changed', async () => {
    await library.createTree('Olive', sampleDataset());
    const seen: unknown[] = [];
    const stop = subscribeRecordChanges((types: unknown) => seen.push(types));
    await records().save(person('extra', 'z', 0) as any);
    await records().delete('extra');
    stop();
    expect(seen).toEqual([new Set(['Person']), '*']);
  });

  it('keeps assets out of memory but reachable by owner', async () => {
    await library.createTree('Olive', { ...sampleDataset(), assets: [{ assetId: 'a1', ownerRecordName: 'm1', dataBase64: 'AAAA' }] });
    expect(await getAppDataClient().assets.listForRecord('m1')).toEqual([{ assetId: 'a1', ownerRecordName: 'm1', dataBase64: 'AAAA' }]);
    expect(await getAppDataClient().assets.count()).toBe(1);
  });
});

describe('core modules running on it', () => {
  it('finds relationships, exports and deletes', async () => {
    await library.createTree('Olive', sampleDataset());
    const { paths } = await findRelationshipPaths('yusuf', 'rana', { localization: { locale: 'en' } } as any);
    expect(paths[0].label).toBe('Great-Aunt');

    const gedcom = await buildGedcom();
    expect(gedcom).toContain('0 HEAD');
    expect(gedcom.match(/ INDI/g)).toHaveLength(10);

    // Work kept beside the records travels along; settings of the app do not.
    await getLocalDatabase().setManyMeta({ savedBooks: [{ title: 'Olive' }], appPreferences: { theme: 'dark' } });
    const backup = await exportBackup();
    expect(Object.keys(backup.records)).toHaveLength(sampleRecords().length);
    await library.createTree('Copy', backup as any);
    const meta = await getLocalDatabase().getAllMeta();
    expect(meta).toMatchObject({ savedBooks: [{ title: 'Olive' }] });
    expect(meta).not.toHaveProperty('appPreferences');
    expect(await records().count()).toBe(sampleRecords().length);

    await deletePerson('omar');
    expect(await records().get('omar')).toBeUndefined();
    const { records: log } = await records().query('ChangeLogEntry');
    expect(log.some((entry: any) => entry.fields.changeType.value === 'Delete')).toBe(true);
  });
});

describe('tree library', () => {
  it('switches between trees without mixing them', async () => {
    const a = await library.createTree('A', sampleDataset());
    const b = await library.createTree('B', { records: { only: person('only', 'وحيد', 0) } });
    expect(await records().count()).toBe(1);
    await library.openTree(a.id);
    expect(await records().count()).toBe(sampleRecords().length);
    await library.deleteTree(a.id);
    expect(library.activeTree()?.id).toBe(b.id);
    expect((await library.listTrees()).map((tree) => tree.name)).toEqual(['B']);
  });

  it('keeps the open tree when a new one cannot be written', async () => {
    const a = await library.createTree('A', sampleDataset());
    const bad = { records: { x: { recordName: null, recordType: 'Person', fields: {} } } } as any;
    await expect(library.createTree('Bad', bad)).rejects.toThrow();
    expect(library.activeTree()?.id).toBe(a.id);
    expect(await library.listTrees()).toHaveLength(1);
    expect(await records().count()).toBe(sampleRecords().length);
  });
});
