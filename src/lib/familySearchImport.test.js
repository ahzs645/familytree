import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAppDataClient } from './data/index.js';
import { applyFamilySearchSyncAction, buildFamilySearchSyncRows } from './familySearchApi.js';
import { importFamilySearchPayloads, saveRemoteValue, saveVitalPlace } from './familySearchImport.js';
import { personSummary } from '../models/index.js';

const text = (value) => ({ value, type: 'STRING' });
const local = {
  recordName: 'p1',
  recordType: 'Person',
  fields: {
    firstName: text('Ada'), nameMiddle: text('May'), lastName: text('Example'),
    cached_fullName: text('Ada May Example'), cached_birthDate: text('1900'), gender: { value: 1, type: 'INT64' },
  },
};
const remote = {
  persons: [{
    id: 'KW1-ABC',
    names: [{ id: 'name-1', nameForms: [{ fullText: 'Ada Sample' }] }],
    facts: [{ id: 'fact-1', type: 'http://gedcomx.org/Birth', date: { original: '3 May 1901' }, place: { original: 'Testville' } }],
  }],
};
const { records } = getAppDataClient();

beforeEach(async () => {
  await records.importDataset({ records: { p1: structuredClone(local) } });
});

describe('taking a value over from FamilySearch', () => {
  it('changes the date and name the app shows, not a copy nobody reads', async () => {
    await saveRemoteValue('p1', 'birth', '3 May 1901');
    await saveRemoteValue('p1', 'name', 'Ada Sample');
    const person = await records.get('p1');
    expect(personSummary(person)).toMatchObject({ fullName: 'Ada Sample', birthDate: '3 May 1901' });
    expect(person.fields).toMatchObject({ firstName: { value: 'Ada' }, lastName: { value: 'Sample' } });
    expect(person.fields.nameMiddle).toBeUndefined();
    const { records: events } = await records.query('PersonEvent', { limit: 10 });
    expect(events[0].fields.date.value).toBe('3 May 1901');
  });

  it('keeps the date of an event when its place is taken over', async () => {
    await saveRemoteValue('p1', 'birth', '3 May 1901');
    await saveVitalPlace('p1', 'Birth', { placeId: '', text: 'Testville' });
    const { records: events } = await records.query('PersonEvent', { limit: 10 });
    expect(events).toHaveLength(1);
    expect(events[0].fields).toMatchObject({ date: { value: '3 May 1901' }, placeName: { value: 'Testville' } });
  });

  it('adds only the people the tree does not have', async () => {
    expect((await importFamilySearchPayloads([remote], [], [])).created).toBe(1);
    expect((await importFamilySearchPayloads([remote], [], [])).created).toBe(0);
  });
});

describe('changing a value on FamilySearch', () => {
  const config = { environment: 'beta', accessToken: 'token', termsConfirmed: true };
  const rows = buildFamilySearchSyncRows(local, remote);
  const row = (conclusion) => rows.find((item) => item.conclusion === conclusion);
  const send = async (conclusion, direction) => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 204, headers: new Headers() }));
    vi.stubGlobal('fetch', fetchMock);
    await applyFamilySearchSyncAction(config, { personId: 'KW1-ABC', row: row(conclusion), direction, localPerson: local, reason: 'Checked' });
    vi.unstubAllGlobals();
    const [url, request] = fetchMock.mock.calls[0];
    return { url, method: request.method, body: request.body && JSON.parse(request.body) };
  };

  it('deletes the one conclusion that was chosen', async () => {
    const { url, method } = await send('birth', 'delete');
    expect(method).toBe('DELETE');
    expect(url).toMatch(/\/persons\/KW1-ABC\/conclusions\/fact-1$/);
    // Deleting a place would take the date with it.
    expect(row('birthPlace').actions).not.toContain('delete');
  });

  it('replaces a date without losing the place beside it', async () => {
    expect((await send('birth', 'replace')).body.persons[0].facts).toEqual([
      { id: 'fact-1', type: 'http://gedcomx.org/Birth', date: { original: '1900' }, place: { original: 'Testville' } },
    ]);
    expect((await send('name', 'replace')).body.persons[0].names[0].id).toBe('name-1');
  });

  it('says what went wrong in a way the page can explain', async () => {
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 401, statusText: 'Unauthorized', text: async () => '' }));
    await expect(applyFamilySearchSyncAction(config, { personId: 'KW1-ABC', row: row('name'), direction: 'replace', localPerson: local, reason: 'x' }))
      .rejects.toMatchObject({ code: 'signIn' });
    vi.unstubAllGlobals();
  });
});
