import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { getAppDataClient } from './index.js';
import { familyReader } from './familyReader.js';

const record = (recordName, recordType, fields = {}) => ({
  recordName, recordType, fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { value }])),
});
const RECORDS = [
  ...['father', 'mother', 'second', 'child', 'half', 'grandchild'].map((id) => record(id, 'Person')),
  record('f1', 'Family', { man: 'father---Person', woman: 'mother---Person' }),
  record('f2', 'Family', { man: 'father---Person', woman: 'second---Person' }),
  record('f3', 'Family', { woman: 'child---Person' }),
  record('c1', 'ChildRelation', { family: 'f1---Family', child: 'child---Person' }),
  record('c2', 'ChildRelation', { family: 'f2---Family', child: 'half---Person' }),
  record('c3', 'ChildRelation', { family: 'f3---Family', child: 'grandchild---Person' }),
  record('c4', 'ChildRelation', { family: 'f3---Family', child: 'gone---Person' }),
];

describe('familyReader', () => {
  it('gives the same families as the database, reading it once', async () => {
    const db = getAppDataClient().records;
    await db.importDataset({ records: Object.fromEntries(RECORDS.map((item) => [item.recordName, item])) });
    const query = vi.fn(db.query);
    const reader = familyReader({ ...db, query });
    for (const { recordName, recordType } of RECORDS) {
      if (recordType !== 'Person') continue;
      expect(await reader.personsParents(recordName)).toEqual(await db.personsParents(recordName));
      expect(await reader.childrenInformation(recordName)).toEqual(await db.childrenInformation(recordName));
    }
    expect(query).toHaveBeenCalledTimes(3);
  });
});
