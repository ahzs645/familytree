import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, restoreBackup } from './backup.js';
import { getAppDataClient } from './data/index.js';

const client = () => getAppDataClient();

describe('full backup', () => {
  beforeEach(async () => {
    await client().records.importDataset({ records: { P1: { recordName: 'P1', recordType: 'Person', fields: {} } } });
    await client().meta.setMany({
      savedBooks: [{ id: 'B1', title: 'Book' }],
      researchJournal: [{ id: 'J1' }],
      appPreferences: { theme: 'dark' },
      websitePublishTarget: { host: 'example.test' },
      backupHistory: [{ id: 'bk1' }],
    });
  });

  it('carries the books and journal kept with the tree, and nothing private to this device', async () => {
    const backup = JSON.parse(JSON.stringify(await exportBackup()));
    expect(Object.keys(backup.treeMeta).sort()).toEqual(['researchJournal', 'savedBooks']);

    await client().records.clearAll();
    await restoreBackup(backup);
    expect(await client().records.get('P1')).toBeTruthy();
    expect(await client().meta.get('savedBooks')).toEqual([{ id: 'B1', title: 'Book' }]);
    expect(await client().meta.get('researchJournal')).toEqual([{ id: 'J1' }]);
  });

  it('takes no app settings from a file', async () => {
    const backup = await exportBackup();
    await restoreBackup({ ...backup, treeMeta: { savedReports: [], appPreferences: { theme: 'x' }, familySearchApiConfig: {} } });
    expect(await client().meta.get('savedReports')).toEqual([]);
    expect(await client().meta.get('appPreferences')).toBeFalsy();
    expect(await client().meta.get('familySearchApiConfig')).toBeFalsy();
  });
});
