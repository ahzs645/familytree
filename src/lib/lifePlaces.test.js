import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { getAppDataClient } from './data/index.js';
import { runCustomFilter } from './customScopes.js';
import { buildDistributionData } from './chartData/distributionBuilder.js';
import { buildTimelineData } from './chartData/timelineBuilder.js';
import { applySearchReplace } from './searchReplace.js';

const field = (value) => ({ value });
const record = (recordType, recordName, fields) => [recordName, { recordName, recordType, fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, field(value)])) }];

describe('birth and death places, which live on the events', () => {
  beforeAll(async () => {
    await getAppDataClient().records.importDataset({ records: Object.fromEntries([
      record('Person', 'P1', { firstName: 'Lena', cached_birthDate: '1950' }),
      record('Person', 'P2', { firstName: 'Omar', cached_birthDate: '1960' }),
      record('Place', 'L1', { placeName: 'Basra, Iraq', cached_normallocationString: 'Basra, Iraq' }),
      record('PersonEvent', 'E1', { person: 'P1---Person', conclusionType: 'Birth', assignedPlace: 'L1---Place' }),
      record('PersonEvent', 'E2', { person: 'P2---Person', conclusionType: 'Death', place: 'L1---Place' }),
    ]) });
  });

  it('reach a smart filter', async () => {
    const run = async (step) => (await runCustomFilter({ entityType: 'Person', match: 'all', rules: [{ path: [step], field: 'placeName', operator: 'contains', value: 'basra' }] })).records.map((r) => r.recordName);
    expect(await run('birthPlace')).toEqual(['P1']);
    expect(await run('deathPlace')).toEqual(['P2']);
  });

  it('let a smart filter pick events by the name of their type', async () => {
    const { records } = await runCustomFilter({ entityType: 'PersonEvent', match: 'all', rules: [{ field: 'conclusionType', operator: 'equals', value: 'birth' }] });
    expect(records.map((r) => r.recordName)).toEqual(['E1']);
  });

  it('group the distribution and timeline charts', async () => {
    const { items } = await buildDistributionData({ distributionType: 'birthCountry' });
    expect(items.map((item) => [item.label ?? item.key, item.count]).sort()).toEqual([['Iraq', 1], ['Unknown', 1]]);
    const { rows } = await buildTimelineData({ grouping: 'deathCountry' });
    expect(rows.find((row) => (row.id || row.recordName || '').includes('P2')).group).toBe('Iraq');
  });

  it('puts a replacement in as it was typed, "$&" included', async () => {
    await applySearchReplace({ entityType: 'Person', fieldName: 'firstName', findText: 'Lena', replacementText: 'A$&B$$' });
    expect((await getAppDataClient().records.get('P1')).fields.firstName.value).toBe('A$&B$$');
  });
});
