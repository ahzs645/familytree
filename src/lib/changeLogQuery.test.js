import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getAppDataClient } from './data/index.js';
import { purgeChangeLogForDeletedRecords, purgeChangeLogOlderThan } from './changeLog.js';
import { listChangeLogEntries, loadChangeLogTargets, subEntryDescription, targetIdOf } from './changeLogQuery.js';
import { translate } from './translate.js';

const t = (key, params) => translate(key, params, { localization: { locale: 'en' } });
const field = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }]));
const imported = (n, objectUniqueID, changeDate) => ({
  recordName: `entry-${n}`,
  recordType: 'ChangeLogEntry',
  fields: field({ objectEntityName: 'Person', objectUniqueID, changeDate, objectNameKeyValuesForFormatString: 'Old Name' }),
});
const YEAR = 365 * 24 * 60 * 60 * 1000;

describe('change log', () => {
  beforeEach(async () => {
    const db = getAppDataClient().records;
    await db.clearAll();
    await db.saveMany([
      { recordName: 'person-1', recordType: 'Person', fields: field({ uniqueID: 'AAAA-1', cached_fullName: 'Ada Oak' }) },
      imported(1, 'AAAA-1', Date.now() - 10 * YEAR),
      imported(2, 'GONE-2', Date.now()),
      { recordName: 'sub-1', recordType: 'ChangeLogSubEntry', fields: field({ superEntry: 'entry-1---ChangeLogEntry' }) },
      { recordName: 'entry-3', recordType: 'ChangeLogEntry', fields: field({ target: 'person-1---Person', targetType: 'Person', timestamp: new Date().toISOString() }) },
    ]);
  });

  it('finds the record behind an imported entry through its MacFamilyTree id', async () => {
    const entries = await listChangeLogEntries();
    const targets = await loadChangeLogTargets(entries);
    const named = Object.fromEntries(entries.map((entry) => [entry.recordName, targets.get(targetIdOf(entry))?.recordName]));
    expect(named).toEqual({ 'entry-1': 'person-1', 'entry-2': undefined, 'entry-3': 'person-1' });
  });

  it('returns every entry unless asked for fewer', async () => {
    const db = getAppDataClient().records;
    await db.saveMany(Array.from({ length: 600 }, (_, i) => imported(`x${i}`, `X-${i}`, i + 1)));
    expect((await listChangeLogEntries()).length).toBe(603);
    expect((await listChangeLogEntries({ limit: 5 })).length).toBe(5);
  });

  it('deletes only entries whose record is really gone', async () => {
    expect(await purgeChangeLogForDeletedRecords()).toEqual({ removedEntries: 1, removedSubEntries: 0 });
    expect((await listChangeLogEntries()).map((entry) => entry.recordName).sort()).toEqual(['entry-1', 'entry-3']);
  });

  it('deletes old imported entries together with their details', async () => {
    expect(await purgeChangeLogOlderThan(YEAR)).toEqual({ removedEntries: 1, removedSubEntries: 1 });
  });

  it('describes imported and local changes in words', () => {
    const say = (values) => subEntryDescription({ fields: field(values) }, 'Person', t);
    expect(say({ changeType: 0, changeKey: '_Person_ChangeLogPropertyKey_LastName', changeKeyValuesForFormatString: 'Oak#####Elm' }))
      .toBe('Last name changed from “Oak” to “Elm”');
    expect(say({ changeType: 1, changeKey: "Event '%@' added", changeKeyValuesForFormatString: '_PersonEvent_Birth', changeObjectEntityName: 'PersonEvent' }))
      .toBe('Event added');
    expect(say({ changeType: 2, changeKey: '_Family_ChangeLog_Deleted', changeObjectEntityName: 'Family' })).toBe('Family deleted');
    expect(say({ fieldName: 'firstName', oldValue: '', newValue: 'Ada' })).toBe('First name set to “Ada”');
  });
});
