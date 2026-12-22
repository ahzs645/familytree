// @vitest-environment jsdom
/** A file opened from the desktop is asked about exactly like a dropped one. */
import 'fake-indexeddb/auto';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LocalizationProvider } from '../contexts/LocalizationContext.jsx';
import { ModalProvider } from '../contexts/ModalContext.jsx';
import { DatabaseStatusProvider } from '../contexts/DatabaseStatusContext.jsx';
import { getAppDataClient } from '../lib/data/index.js';
import { lockFile } from '../lib/lockedFile.js';
import { listenForOpenedFiles } from '../lib/openedFiles.js';
import { clearTreeSnapshots, listTreeSnapshots } from '../lib/treeLibrary.js';
import { ImportDropZone } from './ImportDropZone.jsx';
import { OpenedFileHandler } from './OpenedFileHandler.jsx';

let launch;
listenForOpenedFiles({ launchQueue: { setConsumer: (consumer) => { launch = consumer; } } });
const open = (file) => launch({ files: [{ getFile: async () => file }] });

const gedcom = (person, head = ['1 CHAR UTF-8']) => (
  ['0 HEAD', ...head, '1 GEDC', '2 VERS 5.5.1', '0 @I1@ INDI', `1 NAME ${person}`, '0 TRLR'].join('\n')
);
const people = async () => (await getAppDataClient().records.query('Person', { limit: 100 })).records
  .map((record) => record.fields.cached_fullName.value).sort();

let onImported;
function setup(path) {
  onImported = vi.fn();
  render(
    <MemoryRouter initialEntries={[path]}>
      <LocalizationProvider><ModalProvider><DatabaseStatusProvider>
        <OpenedFileHandler />
        <Routes>
          <Route path="/" element={<ImportDropZone onImported={onImported} />} />
          <Route path="/persons" element={<p>People page</p>} />
          <Route path="/export" element={<><p>Import page</p><ImportDropZone onImported={onImported} /></>} />
        </Routes>
      </DatabaseStatusProvider></ModalProvider></LocalizationProvider>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  await getAppDataClient().records.clearAll();
  await clearTreeSnapshots();
});
afterEach(cleanup);

it('imports on the page that is open when it has an import box', async () => {
  setup('/');
  await open(new File([gedcom('Ada /Oak/')], 'oak.ged'));
  await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
  expect(await people()).toEqual(['Ada Oak']);
  expect(screen.queryByText('Import page')).toBeNull();
});

it('goes to the import page from anywhere else, and still asks where the file should go', async () => {
  setup('/');
  await open(new File([gedcom('Ada /Oak/')], 'oak.ged'));
  await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
  cleanup();

  setup('/persons');
  await open(new File([gedcom('Cy /Elm/')], 'elm.ged'));
  await screen.findByText('Import page');
  await screen.findByRole('dialog', { name: 'Where should this file go?' });
  expect(await people()).toEqual(['Ada Oak']);
  fireEvent.click(screen.getByRole('button', { name: 'Add tree' }));
  await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
  expect(await people()).toEqual(['Cy Elm']);
  expect((await listTreeSnapshots({ sortBy: 'name' })).map((tree) => tree.name)).toEqual(['elm', 'oak']);
});

it('imports a file that was opened before the app was on screen', async () => {
  await open(new File([gedcom('Ada /Oak/')], 'oak.ged'));
  setup('/persons');
  await screen.findByText('Import page');
  await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
  expect(await people()).toEqual(['Ada Oak']);
});

it('asks for the password of a locked file', async () => {
  setup('/persons');
  const locked = await lockFile(new TextEncoder().encode(gedcom('Ada /Oak/')), 'olive press 7', { name: 'oak.ged', iterations: 1000 });
  await open(new File([locked], 'oak.ged.locked'));
  fireEvent.change(await screen.findByLabelText('Password'), { target: { value: 'olive press 7' } });
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
  expect(await people()).toEqual(['Ada Oak']);
});

it('asks for the encoding of a GEDCOM that does not say', async () => {
  setup('/persons');
  await open(new File([Uint8Array.from(gedcom('Ren\u00e9 /Oak/', []), (char) => char.charCodeAt(0))], 'oak.ged'));
  await screen.findByText('GEDCOM Character Encoding');
  expect(await people()).toEqual([]);
});
