import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getAppDataClient } from './data/index.js';
import { exportPeopleBackup, removePeople } from './subtree.js';

const ref = (id, type) => ({ value: `${id}---${type}`, type: 'REFERENCE' });
const person = (id) => ({ recordName: id, recordType: 'Person', fields: { firstName: { value: id } } });
const child = (id, family) => ({
  recordName: `link-${id}`, recordType: 'ChildRelation', fields: { child: ref(id, 'Person'), family: ref(family, 'Family') },
});

// ada + ben → cal; cal + dee → eli
const TREE = [
  ...['ada', 'ben', 'cal', 'dee', 'eli'].map(person),
  { recordName: 'fam-1', recordType: 'Family', fields: { man: ref('ben', 'Person'), woman: ref('ada', 'Person') } },
  { recordName: 'fam-2', recordType: 'Family', fields: { man: ref('cal', 'Person'), woman: ref('dee', 'Person') } },
  child('cal', 'fam-1'),
  child('eli', 'fam-2'),
  { recordName: 'born', recordType: 'PersonEvent', fields: { person: ref('ada', 'Person'), assignedPlace: ref('town', 'Place') } },
  { recordName: 'town', recordType: 'Place', fields: { placeName: { value: 'Oakville' } } },
  { recordName: 'cite', recordType: 'SourceRelation', fields: { target: ref('born', 'PersonEvent'), source: ref('book', 'Source') } },
  { recordName: 'book', recordType: 'Source', fields: { title: { value: 'Register' } } },
];

describe('part of a tree', () => {
  beforeEach(async () => {
    const db = getAppDataClient().records;
    await db.clearAll();
    await db.saveMany(TREE);
  });

  it('exports the chosen people only, with their places and sources', async () => {
    const { records } = await exportPeopleBackup(['ada', 'cal']);
    expect(Object.keys(records).sort()).toEqual(['ada', 'book', 'born', 'cal', 'cite', 'fam-1', 'fam-2', 'link-cal', 'town']);
    expect(records['fam-1'].fields.man).toBeUndefined();
  });

  it('removes the chosen people only, never their descendants', async () => {
    const db = getAppDataClient().records;
    expect(await removePeople(['ada'])).toBe(1);
    expect(await db.get('cal')).toBeTruthy();
    expect(await db.get('eli')).toBeTruthy();
    expect(await db.get('born')).toBeFalsy();
    expect(await db.get('cite')).toBeFalsy();
    const family = await db.get('fam-1');
    expect(family.fields.woman).toBeUndefined();
    expect(family.fields.man).toBeTruthy();
  });

  it('removes a family once nobody is left in it', async () => {
    const db = getAppDataClient().records;
    await removePeople(['cal', 'dee', 'eli']);
    expect(await db.get('fam-2')).toBeFalsy();
    expect(await db.get('fam-1')).toBeTruthy();
  });
});
