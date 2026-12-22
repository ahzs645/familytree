// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from 'react';
import { MemoryRouter } from 'react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { LocalizationProvider } from '../../contexts/LocalizationContext.jsx';
import { ModalProvider } from '../../contexts/ModalContext.jsx';
import { DatabaseStatusProvider } from '../../contexts/DatabaseStatusContext.jsx';
import { getAppDataClient } from '../../lib/data/index.js';
import { DuplicatesApp } from './DuplicatesApp.jsx';

const source = (recordName, title, author) => ({ recordName, recordType: 'Source', fields: { title: { value: title }, author: { value: author } } });
const sources = async () => (await getAppDataClient().records.query('Source', { limit: 10 })).records;

beforeEach(async () => {
  await getAppDataClient().records.clearAll();
  await getAppDataClient().records.importDataset({
    records: Object.fromEntries([
      source('s1', 'Oak village register', 'R. Elm'),
      source('s2', 'Oak village registers', 'R. Elm'),
      source('s3', 'Harbour census 1901', 'P. Ash'),
      source('s4', 'Harbour census 1902', 'P. Ash'),
    ].map((record) => [record.recordName, record])),
  });
  render(
    <MemoryRouter initialEntries={['/duplicates?kind=Source']}>
      <LocalizationProvider><ModalProvider><DatabaseStatusProvider><DuplicatesApp /></DatabaseStatusProvider></ModalProvider></LocalizationProvider>
    </MemoryRouter>,
  );
  await screen.findByRole('button', { name: 'Merge' });
});
afterEach(cleanup);

it('shows one pair at a time and merges with the chosen value', async () => {
  expect(screen.getAllByRole('button', { name: 'Merge' })).toHaveLength(1);
  const total = (await sources()).length;
  const choice = screen.getAllByRole('radio').find((radio) => !radio.checked);
  const wanted = choice.closest('label').textContent;
  fireEvent.click(choice);
  fireEvent.click(screen.getByRole('button', { name: 'Merge' }));
  await waitFor(async () => expect(await sources()).toHaveLength(total - 1));
  expect((await sources()).map((record) => record.fields.title.value)).toContain(wanted);
});

it('hides a pair marked as different, deletes nothing, and can show it again', async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Not a duplicate' }));
  await screen.findByText('1 of 1');
  fireEvent.click(screen.getByRole('button', { name: 'Not a duplicate' }));
  await screen.findByText('No duplicates found');
  expect(await sources()).toHaveLength(4);
  fireEvent.click(screen.getAllByRole('button', { name: 'Show 2 pairs marked as different' })[0]);
  await screen.findByRole('button', { name: 'Merge' });
});
