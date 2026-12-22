import { describe, expect, it } from 'vitest';
import { familyStatistic } from './graphs/familyStatistics.js';
import { statisticsDrilldown } from './statistics.js';

const field = (value) => ({ value });
const persons = [
  { recordName: 'p1', recordType: 'Person', fields: { cached_fullName: field('Ada Smith'), lastName: field('Smith'), cached_birthDate: field('1901-01-01') } },
  { recordName: 'p2', recordType: 'Person', fields: { cached_fullName: field('Ben Jones'), lastName: field('Jones') } },
];

describe('statisticsDrilldown', () => {
  it('returns the people a graph counted, each once and by name', () => {
    const records = { persons, families: [], places: [] };
    const ids = (statistic, index) => familyStatistic(statistic, records).series[0].ids[index];
    const rows = (list) => statisticsDrilldown(records, { kind: 'ids', ids: list }).map((row) => row.id);
    expect(rows(ids('birthsByCentury', 0))).toEqual(['p1']);
    expect(rows(ids('surnames', 1))).toEqual(['p1']);
    expect(rows(['p2', 'p1', 'p2'])).toEqual(['p1', 'p2']);
  });

  it('returns families behind children-count buckets', () => {
    const family = { recordName: 'f1', recordType: 'Family', fields: { cached_familyName: field('Smith family') } };
    const records = { persons, families: [family], places: [], childrenByFamily: new Map([['f1', [{}, {}]]]), parentFamiliesByChild: new Map() };
    const { ids } = familyStatistic('childrenPerFamily', records).series[0];
    expect(statisticsDrilldown(records, { kind: 'ids', ids: ids[2] })).toEqual([{ id: 'f1', recordType: 'Family', label: 'Smith family' }]);
  });
});
