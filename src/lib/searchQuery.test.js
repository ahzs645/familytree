import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_LIFE, EMPTY_QUERY, answerQuery, conditionCount, newCondition, queryToSmartFilter, savedToQuery } from './searchQuery.js';
import { runCustomFilter } from './customScopes.js';

const mock = vi.hoisted(() => ({ records: [], meta: new Map() }));

vi.mock('./data/AppDataClient.js', () => ({
  getAppDataClient: () => ({
    records: {
      all: async () => mock.records,
      get: async (id) => mock.records.find((record) => record.recordName === id) || null,
      query: async (type) => ({ records: mock.records.filter((record) => record.recordType === type) }),
    },
    meta: { get: async (key) => mock.meta.get(key) },
  }),
}));

const record = (recordType, recordName, values) => ({
  recordType,
  recordName,
  fields: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }])),
});
const ids = (results) => results.flatMap((result) => result.records.map((item) => item.recordName));

beforeEach(() => {
  mock.records = [
    record('Person', 'p1', { firstName: 'Ada', lastName: 'Example', cached_fullName: 'Ada Example' }),
    record('Person', 'p2', { firstName: 'Bo', lastName: 'Example', cached_fullName: 'Bo Example' }),
    record('PersonEvent', 'e1', { person: 'p1---Person', conclusionType: 'Birth', date: '1901' }),
    record('Place', 'pl1', { placeName: 'Exampleton' }),
  ];
});

describe('answerQuery', () => {
  it('looks through every kind of record until one is chosen', async () => {
    const results = await answerQuery({ ...EMPTY_QUERY, textQuery: 'example' });
    expect(results.map((result) => result.entityType)).toEqual(['Person', 'Place']);
    expect(ids(await answerQuery(EMPTY_QUERY))).toEqual([]);
  });

  it('looks at what is written, not at ids and codes', async () => {
    mock.records[3].fields.uniqueID = { value: 'ALBA-77' };
    mock.records[3].fields.template = { value: 'UniqueID_PlaceTemplate_Alba---PlaceTemplate' };
    expect(await answerQuery({ ...EMPTY_QUERY, textQuery: 'alba' })).toEqual([]);
    expect(ids(await answerQuery({ ...EMPTY_QUERY, textQuery: 'birth' }))).toEqual(['e1']);
    expect(ids(await answerQuery({ ...EMPTY_QUERY, textQuery: 'pl1' }))).toEqual(['pl1']);
  });

  it('puts the closest matches first', async () => {
    mock.records = [
      record('Person', 'inside', { firstName: 'Tabor' }),
      record('Person', 'start', { firstName: 'Bobby' }),
      record('Person', 'whole', { firstName: 'Bo' }),
    ];
    expect(ids(await answerQuery({ ...EMPTY_QUERY, textQuery: 'bo' }))).toEqual(['whole', 'start', 'inside']);
  });

  it('narrows by everything that is filled in, and ignores what is not', async () => {
    const query = { ...EMPTY_QUERY, entityType: 'Person', textQuery: 'example', filters: [newCondition('Person')] };
    expect(ids(await answerQuery(query))).toEqual(['p1', 'p2']);
    expect(conditionCount(query)).toBe(0);
    const life = { ...EMPTY_LIFE, birthAfter: '1900' };
    expect(ids(await answerQuery({ ...query, life }))).toEqual(['p1']);
    expect(conditionCount({ ...query, life })).toBe(1);
  });
});

it('finds events by type however the type was stored', async () => {
  mock.records.push(
    record('FamilyEvent', 'f1', { conclusionType: 'UniqueID_FamilyEvent_MarriageCivil---ConclusionFamilyEventType' }),
    record('FamilyEvent', 'f2', { conclusionType: 'MarriageCivil' }),
    record('FamilyEvent', 'f3', { conclusionType: 'UniqueID_FamilyEvent_Marriage---ConclusionFamilyEventType' }),
  );
  const ask = (value) => ({ ...EMPTY_QUERY, entityType: 'FamilyEvent', filters: [{ ...newCondition('FamilyEvent'), value }] });
  expect(ids(await answerQuery(ask('Marriage Civil')))).toEqual(['f1', 'f2']);
  expect(ids(await answerQuery(ask('Marriage')))).toEqual(['f3']);
  const { filter } = queryToSmartFilter(ask('Marriage Civil'));
  expect((await runCustomFilter(filter)).records.map((item) => item.recordName)).toEqual(['f1', 'f2']);
});

describe('queryToSmartFilter', () => {
  it('makes a filter that finds what the search found', async () => {
    // The text used to become a rule on a field called "*", which no record
    // has, so the smart filter was always empty.
    const { filter, complete } = queryToSmartFilter({ ...EMPTY_QUERY, entityType: 'Person', textQuery: 'Ada' });
    expect(complete).toBe(true);
    expect((await runCustomFilter(filter)).records.map((item) => item.recordName)).toEqual(['p1']);
  });

  it('says when a condition cannot be kept', () => {
    const { filter, complete } = queryToSmartFilter({
      ...EMPTY_QUERY,
      entityType: 'Person',
      filters: [
        { field: 'cached_birthDate', fieldType: 'date', op: 'before', value: '1900' },
        { field: 'lastName', fieldType: 'text', op: 'contains', value: 'Exa' },
      ],
    });
    expect(complete).toBe(false);
    expect(filter.rules).toEqual([{ field: 'lastName', operator: 'contains', value: 'Exa' }]);
  });
});

it('opens searches saved before they held everything', () => {
  expect(savedToQuery({ id: 's', name: 'Old', entityType: 'Place', textQuery: 'x' })).toEqual({ ...EMPTY_QUERY, entityType: 'Place', textQuery: 'x' });
});
