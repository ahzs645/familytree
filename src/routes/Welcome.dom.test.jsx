// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from 'react';
import { MemoryRouter } from 'react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import Welcome from './Welcome.jsx';
import { DatabaseStatusProvider } from '../contexts/DatabaseStatusContext.jsx';
import { LocalizationProvider } from '../contexts/LocalizationContext.jsx';
import { ModalProvider } from '../contexts/ModalContext.jsx';
import { getAppDataClient } from '../lib/data/index.js';

afterEach(cleanup);

it('starts a tree with a birth year typed in Arabic digits, saved as an event', async () => {
  render(
    <MemoryRouter initialEntries={['/welcome']}>
      <LocalizationProvider><ModalProvider><DatabaseStatusProvider><Welcome /></DatabaseStatusProvider></ModalProvider></LocalizationProvider>
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Ada' } });
  fireEvent.change(screen.getByLabelText(/Birth year/), { target: { value: '١٩٩٠' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create family tree' }));
  const { records } = getAppDataClient();
  await waitFor(async () => {
    const { records: events } = await records.query('PersonEvent', { limit: 5 });
    expect(events.map((event) => event.fields.date.value)).toEqual(['1990']);
  });
  const { records: people } = await records.query('Person', { limit: 5 });
  expect(people[0].fields).toMatchObject({ cached_fullName: { value: 'Ada' }, cached_birthDate: { value: '1990' } });
});
