// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { LocalizationProvider } from '../../contexts/LocalizationContext.jsx';
import { getAppPreferences } from '../appPreferences.js';
import { getLocalDatabase } from '../LocalDatabase.js';
import { tree } from './testTree.js';
import { useMyRelatives } from './useMyRelatives.js';

function open() {
  const ref = { current: null };
  function Harness() {
    ref.current = useMyRelatives();
    return null;
  }
  render(<LocalizationProvider><Harness /></LocalizationProvider>);
  return ref;
}

async function importTree() {
  const records = tree({
    people: { jad: 'm', father: 'm', uncle: 'm', me: 'm', stranger: 'f' },
    families: [['jad', null, ['father', 'uncle']], ['father', null, ['me']]],
  });
  await getLocalDatabase().importDataset({ records: Object.fromEntries(records.map((record) => [record.recordName, record])) });
}

describe('useMyRelatives', () => {
  beforeEach(async () => { localStorage.clear(); await importTree(); });
  afterEach(cleanup);

  it('names people relative to the chosen person and remembers the choice', async () => {
    const first = open();
    expect(first.current.relationOf('uncle')).toBeNull();
    await act(() => first.current.setMeId('me'));
    await waitFor(() => expect(first.current.relationOf('uncle')).toEqual({ label: 'Uncle', self: false }));
    expect(first.current.relationOf('me').self).toBe(true);
    expect(first.current.relationOf('stranger')).toBeNull();
    cleanup();

    const second = open();
    await waitFor(() => expect(second.current.relationOf('jad')?.label).toBe('Grandfather'));
    await act(() => second.current.setMeId(''));
    expect(second.current.relationOf('uncle')).toBeNull();
    expect((await getAppPreferences()).kinship.referencePersonId).toBe('');
  });

  it('takes over the choice from its old place in localStorage', async () => {
    localStorage.setItem('cloudtreeweb:mePersonId', 'me');
    const hook = open();
    await waitFor(() => expect(hook.current.meId).toBe('me'));
    expect((await getAppPreferences()).kinship.referencePersonId).toBe('me');
    expect(localStorage.getItem('cloudtreeweb:mePersonId')).toBeNull();
  });

  it('forgets a person who is not in the tree', async () => {
    const hook = open();
    await act(() => hook.current.setMeId('gone'));
    await waitFor(() => expect(hook.current.meId).toBe(''));
  });
});
