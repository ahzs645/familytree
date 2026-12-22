// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from 'react';
import { MemoryRouter } from 'react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FamilySearch from './FamilySearch.jsx';
import { DatabaseStatusProvider } from '../contexts/DatabaseStatusContext.jsx';
import { LocalizationProvider } from '../contexts/LocalizationContext.jsx';
import { ModalProvider } from '../contexts/ModalContext.jsx';
import { getAppDataClient } from '../lib/data/index.js';

const text = (value) => ({ value, type: 'STRING' });
const person = (id, first, extra = {}) => ({
  recordName: id, recordType: 'Person', fields: { firstName: text(first), lastName: text('Example'), cached_fullName: text(`${first} Example`), ...extra },
});

async function open(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <LocalizationProvider><ModalProvider><DatabaseStatusProvider><FamilySearch /></DatabaseStatusProvider></ModalProvider></LocalizationProvider>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  const { records, meta } = getAppDataClient();
  await records.importDataset({ records: { p1: person('p1', 'Ada', { familySearchID: text('KW1-ABC') }), p2: person('p2', 'Bo') } });
  await meta.set('familySearchTasks', []);
  await meta.set('familySearchPolicyAcceptances', null);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('FamilySearch', () => {
  it('opens old links where that content lives now', async () => {
    await open('/familysearch?pane=matches');
    expect(await screen.findByText('Bo Example')).toBeTruthy();
    expect(screen.queryByText('Ada Example')).toBe(null);
  });

  it('asks to connect before it asks FamilySearch anything', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await open('/familysearch');
    fireEvent.click(await screen.findByText('Ada Example'));
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(await screen.findByRole('dialog', { name: 'Connect to FamilySearch' })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('links a person to an ID and keeps to-dos', async () => {
    await open('/familysearch');
    fireEvent.click(await screen.findByText('Bo Example'));
    fireEvent.click(screen.getByRole('button', { name: 'Enter their FamilySearch ID' }));
    fireEvent.change(screen.getByLabelText(/FamilySearch ID/, { selector: 'input[placeholder="KW1-ABC"]' }), { target: { value: ' KW1-DEF ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(async () => expect((await getAppDataClient().records.get('p2')).fields.familySearchID.value).toBe('KW1-DEF'));

    fireEvent.click(await screen.findByRole('button', { name: 'Add a to-do' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(async () => expect(await getAppDataClient().meta.get('familySearchTasks')).toMatchObject([{ personId: 'p2', type: 'match-review', status: 'open' }]));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: /^To do/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('button', { name: 'Not done' })).toBeTruthy();
  });

  it('asks for agreement before ordinances, and remembers it', async () => {
    await open('/familysearch?pane=ordinances');
    const dialog = await screen.findByRole('dialog', { name: 'Before you use ordinances' });
    fireEvent.click(within(dialog).getByRole('checkbox'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Accept' }));
    await waitFor(async () => expect((await getAppDataClient().meta.get('familySearchPolicyAcceptances'))?.ordinances).toBeTruthy());
  });
});
