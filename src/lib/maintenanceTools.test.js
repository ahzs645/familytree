import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getAppDataClient } from './data/index.js';
import { auditEmptyEntries, auditUnreadableDates, reformatAllDates, reformatNames } from './maintenance.js';

const event = (n, date) => ({ recordName: `event-${n}`, recordType: 'PersonEvent', fields: { date: { value: date } } });
const ref = (id, type) => ({ value: `${id}---${type}`, type: 'REFERENCE' });

describe('maintenance tools', () => {
  beforeEach(() => getAppDataClient().records.clearAll());

  it('rewrites dates without changing what they say', async () => {
    const dates = ['1 August 1990', '01/08/1990', '11/28/1957', '1990', 'BEF 5 MAR 1900', 'BET 1 JAN 1900 AND 5 FEB 1910', 'spring of 1880'];
    await getAppDataClient().records.saveMany(dates.map((date, i) => event(i, date)));
    const changes = await reformatAllDates('YYYY-MM-DD', { dryRun: false });
    expect(Object.fromEntries(changes.map(({ before, after }) => [before, after]))).toEqual({
      '1 August 1990': '1990-08-01',
      '01/08/1990': '1990-08-01',
      '11/28/1957': '1957-11-28',
    });
  });

  it('reports only dates the app cannot read', async () => {
    await getAppDataClient().records.saveMany([event(1, 'ABT 1900'), event(2, '1900'), event(3, 'long ago')]);
    expect((await auditUnreadableDates()).map((item) => item.value)).toEqual(['long ago']);
  });

  it('keeps nameless people who hold a family together', async () => {
    await getAppDataClient().records.saveMany([
      { recordName: 'mother', recordType: 'Person', fields: {} },
      { recordName: 'stray', recordType: 'Person', fields: {} },
      { recordName: 'child', recordType: 'Person', fields: { firstName: { value: 'Ada' } } },
      { recordName: 'family', recordType: 'Family', fields: { woman: ref('mother', 'Person') } },
      { recordName: 'siblings', recordType: 'Family', fields: {} },
      { recordName: 'link', recordType: 'ChildRelation', fields: { child: ref('child', 'Person'), family: ref('siblings', 'Family') } },
    ]);
    expect((await auditEmptyEntries()).map((item) => item.recordName)).toEqual(['stray']);
  });

  it('keeps the middle name and accented letters when changing case', async () => {
    const db = getAppDataClient().records;
    await db.save({
      recordName: 'p', recordType: 'Person',
      fields: { firstName: { value: 'élan' }, nameMiddle: { value: 'Oak' }, lastName: { value: 'Elm' }, cached_fullName: { value: 'élan Oak Elm' } },
    });
    await reformatNames({ field: 'firstName', mode: 'TITLE', dryRun: false });
    expect((await db.get('p')).fields.cached_fullName.value).toBe('Élan Oak Elm');
  });
});
