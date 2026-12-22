import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getAppDataClient } from './data/index.js';
import { saveFound, searchUrl } from './webSearch.js';

const person = { firstName: 'Ada', lastName: 'Oak', fullName: 'Ada Oak', birthDate: '12 MAY 1901' };

describe('searchUrl', () => {
  it('fills in a custom address', () => {
    expect(searchUrl('custom', 'https://example.org/?q={fullName}&y={birthYear}', person)).toBe('https://example.org/?q=Ada%20Oak&y=1901');
  });
  it('opens nothing without a person or a web address', () => {
    expect(searchUrl('google', '', null)).toBe('');
    expect(searchUrl('custom', '', person)).toBe('');
    expect(searchUrl('custom', 'javascript:alert(1)', person)).toBe('');
  });
});

describe('saveFound', () => {
  const { records } = getAppDataClient();
  const value = async (field) => (await records.get('p1')).fields[field]?.value;
  beforeEach(async () => {
    await records.clearAll();
    await records.importDataset({ records: { p1: { recordName: 'p1', recordType: 'Person', fields: {
      firstName: { value: 'Ada' }, nameMiddle: { value: 'June' }, lastName: { value: 'Oak' }, cached_fullName: { value: 'Ada June Oak' },
    } } } });
  });

  it('changes the name shown everywhere along with the name part', async () => {
    await saveFound('p1', 'lastName', 'Elm');
    expect(await value('cached_fullName')).toBe('Ada June Elm');
  });

  it('writes one birth event and the birth date lists show', async () => {
    await saveFound('p1', 'birthDate', '1901');
    await saveFound('p1', 'birthPlace', 'Oakville');
    const events = (await records.query('PersonEvent', { limit: 10 })).records;
    expect(events).toHaveLength(1);
    expect(events[0].fields.date.value).toBe('1901');
    expect(events[0].fields.place).toBeTruthy();
    expect(await value('cached_birthDate')).toBe('1901');
  });
});
