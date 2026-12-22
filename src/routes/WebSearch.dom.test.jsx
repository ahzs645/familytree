// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { getAppDataClient } from '../lib/data/index.js';

let activeId = 'zoe';
vi.mock('../contexts/ActivePersonContext.jsx', () => ({ useActivePerson: () => ({ recordName: activeId, setActivePerson: () => {} }) }));
vi.mock('../contexts/ModalContext.jsx', () => ({ useModal: () => ({ toast: () => {} }) }));
vi.mock('../contexts/LocalizationContext.jsx', async () => {
  const { translate } = await import('../lib/translate.js');
  const localization = { locale: 'en' };
  return { useTranslation: () => ({ localization, t: (key, params = {}) => translate(key, params, { localization }) }) };
});
const { default: WebSearch } = await import('./WebSearch.jsx');

const person = (recordName, firstName, extra = {}) => ({
  recordName,
  recordType: 'Person',
  fields: { firstName: { value: firstName }, lastName: { value: 'Oak' }, cached_fullName: { value: `${firstName} Oak` }, ...extra },
});

beforeAll(() => getAppDataClient().records.importDataset({ records: {
  amy: person('amy', 'Amy'),
  mia: person('mia', 'Mia', { isStartPerson: { value: true } }),
  zoe: person('zoe', 'Zoe'),
} }));
afterEach(cleanup);

async function searchedName(path = '/web-search') {
  render(<MemoryRouter initialEntries={[path]}><WebSearch /></MemoryRouter>);
  const link = await waitFor(() => screen.getByRole('link', { name: 'Search FamilySearch' }));
  return new URL(link.href).searchParams.get('q.givenName');
}

it('searches for the person last looked at, not the first in the alphabet', async () => {
  activeId = 'zoe';
  expect(await searchedName()).toBe('Zoe');
});

it('prefers the person in the address, and falls back to the start person', async () => {
  activeId = 'zoe';
  expect(await searchedName('/web-search?personId=amy')).toBe('Amy');
  cleanup();
  activeId = 'gone';
  expect(await searchedName()).toBe('Mia');
});
