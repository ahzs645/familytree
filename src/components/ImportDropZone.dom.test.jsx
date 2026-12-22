// @vitest-environment jsdom
/**
 * Every import goes through one question while a tree is open. These drive the
 * drop zone against the real database, because the bug this guards against was
 * exactly that the tree was gone before anybody had been asked.
 */
import 'fake-indexeddb/auto';
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalizationProvider } from '../contexts/LocalizationContext.jsx';
import { ModalProvider } from '../contexts/ModalContext.jsx';
import { DatabaseStatusProvider } from '../contexts/DatabaseStatusContext.jsx';
import { getAppDataClient } from '../lib/data/index.js';
import { clearTreeSnapshots, getActiveTreeId, listTreeSnapshots } from '../lib/treeLibrary.js';
import { lockFile } from '../lib/lockedFile.js';
import { ImportDropZone } from './ImportDropZone.jsx';

function gedcomFile(name, person) {
  const text = ['0 HEAD', '1 CHAR UTF-8', '1 GEDC', '2 VERS 5.5.1', '0 @I1@ INDI', `1 NAME ${person}`, '0 TRLR'].join('\n');
  return new File([text], name);
}

const people = async () => (await getAppDataClient().records.query('Person', { limit: 100 })).records
  .map((record) => record.fields.cached_fullName.value).sort();

let onImported;
function setup() {
  onImported = vi.fn();
  render(
    <LocalizationProvider><ModalProvider><DatabaseStatusProvider>
      <ImportDropZone onImported={onImported} />
    </DatabaseStatusProvider></ModalProvider></LocalizationProvider>,
  );
}

const pick = (file) => fireEvent.change(screen.getByLabelText('Choose a file', { selector: 'input' }), { target: { files: [file] } });
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));

async function openOak() {
  pick(gedcomFile('oak.ged', 'Ada /Oak/'));
  await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
}

beforeEach(async () => {
  await getAppDataClient().records.clearAll();
  await clearTreeSnapshots();
  setup();
});
afterEach(cleanup);

describe('ImportDropZone', () => {
  it('imports without a question when no tree is open', async () => {
    await openOak();
    expect(await people()).toEqual(['Ada Oak']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks first, and adds a new tree by default', async () => {
    await openOak();
    pick(gedcomFile('elm.ged', 'Cy /Elm/'));
    await screen.findByRole('dialog', { name: 'Where should this file go?' });
    expect(await people()).toEqual(['Ada Oak']);
    expect(screen.getByRole('radio', { name: /Add as a new tree/ }).checked).toBe(true);
    fireEvent.change(screen.getByLabelText('Name of the new tree'), { target: { value: 'The Elms' } });
    press('Add tree');
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(2));
    expect(await people()).toEqual(['Cy Elm']);
    expect((await listTreeSnapshots({ sortBy: 'name' })).map((tree) => tree.name)).toEqual(['oak', 'The Elms']);
  });

  it('changes nothing when canceled', async () => {
    await openOak();
    const id = getActiveTreeId();
    pick(gedcomFile('elm.ged', 'Cy /Elm/'));
    await screen.findByRole('dialog');
    press('Cancel');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await people()).toEqual(['Ada Oak']);
    expect(getActiveTreeId()).toBe(id);
    expect(onImported).toHaveBeenCalledTimes(1);
  });

  it('merges into the open tree when asked to', async () => {
    await openOak();
    pick(gedcomFile('elm.ged', 'Cy /Elm/'));
    fireEvent.click(await screen.findByRole('radio', { name: /Merge into “oak”/ }));
    press('Merge');
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(2));
    expect(await people()).toEqual(['Ada Oak', 'Cy Elm']);
    expect((await listTreeSnapshots()).length).toBe(1);
  });

  it('replaces only after a second, explicit confirmation', async () => {
    await openOak();
    pick(gedcomFile('elm.ged', 'Cy /Elm/'));
    fireEvent.click(await screen.findByRole('radio', { name: /Replace “oak”/ }));
    press('Replace tree');
    await screen.findByText(/This cannot be undone/);
    expect(await people()).toEqual(['Ada Oak']);
    press('Replace tree');
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(2));
    expect(await people()).toEqual(['Cy Elm']);
  });

  it('asks for the password of a locked file, again when it is wrong', async () => {
    await openOak();
    const plain = new Uint8Array(await gedcomFile('elm.ged', 'Cy /Elm/').arrayBuffer());
    const locked = await lockFile(plain, 'olive press 7', { name: 'elm.ged', iterations: 1000 });
    pick(new File([locked], 'from-a-cousin.locked'));
    const field = await screen.findByLabelText('Password');
    expect(field.type).toBe('password');
    press('Show password');
    expect(field.type).toBe('text');

    fireEvent.change(field, { target: { value: 'olive press 8' } });
    press('Open');
    expect((await screen.findByRole('alert')).textContent).toMatch(/does not open this file/);
    expect(await people()).toEqual(['Ada Oak']);

    fireEvent.change(field, { target: { value: 'olive press 7' } });
    expect(screen.queryByRole('alert')).toBeNull();
    press('Open');
    await screen.findByRole('dialog', { name: 'Where should this file go?' });
    expect(screen.getByLabelText('Name of the new tree').value).toBe('elm');
    press('Add tree');
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(2));
    expect(await people()).toEqual(['Cy Elm']);
  });

  it('changes nothing when the password question is canceled', async () => {
    await openOak();
    const locked = await lockFile(new TextEncoder().encode('0 HEAD'), 'olive press 7', { name: 'elm.ged', iterations: 1000 });
    pick(new File([locked], 'elm.ged'));
    await screen.findByRole('dialog', { name: 'This file is locked' });
    press('Cancel');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await people()).toEqual(['Ada Oak']);
    expect((await listTreeSnapshots()).length).toBe(1);
    expect(onImported).toHaveBeenCalledTimes(1);
  });

  it('accepts a file dropped anywhere on the page', async () => {
    const file = gedcomFile('oak.ged', 'Ada /Oak/');
    fireEvent.drop(document.body, { dataTransfer: { types: ['Files'], files: [file], items: [] } });
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
    expect(await people()).toEqual(['Ada Oak']);
  });

  it('says so when a file holds no tree, and keeps the open one', async () => {
    await openOak();
    pick(new File(['{"records":{}}'], 'empty.json'));
    await screen.findByText(/There is no family tree in this file/);
    expect(await people()).toEqual(['Ada Oak']);
  });
});
