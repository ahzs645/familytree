// @vitest-environment jsdom
import React from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const downloadGedcom = vi.fn(async () => {});
const downloadGedZip = vi.fn(async () => {});

vi.mock('../lib/gedcomExport.js', async (importOriginal) => ({ ...(await importOriginal()), downloadGedcom, downloadGedZip }));
vi.mock('../lib/mergeImport.js', () => ({ listUndoableMerges: async () => [], undoMerge: async () => null }));
vi.mock('../contexts/DatabaseStatusContext.jsx', () => ({ useDatabaseStatus: () => ({ hasData: true, refresh: async () => {} }) }));
vi.mock('../contexts/ActivePersonContext.jsx', () => ({ useActivePerson: () => ({ recordName: null }) }));
vi.mock('../contexts/ModalContext.jsx', () => ({ useModal: () => ({ toast: () => {} }) }));
vi.mock('../components/ImportDropZone.jsx', () => ({ ImportDropZone: () => null }));
vi.mock('../contexts/LocalizationContext.jsx', async () => {
  const { translate } = await import('../lib/translate.js');
  const localization = { locale: 'en' };
  return { useTranslation: () => ({ localization, t: (key, params = {}) => translate(key, params, { localization }) }) };
});

const { default: Export } = await import('./Export.jsx');

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const renderPage = () => render(<MemoryRouter><Export /></MemoryRouter>);
const versions = () => screen.getByRole('group', { name: 'GEDCOM version' });

it('exports GEDCOM 5.5.1 unless 7.0 is chosen', async () => {
  renderPage();
  expect(within(versions()).getByRole('button', { name: '5.5.1' }).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: 'Download' }));
  await waitFor(() => expect(downloadGedcom).toHaveBeenCalledWith(expect.objectContaining({ version: '5.5.1' })));

  await waitFor(() => expect(screen.getByRole('button', { name: 'Download' }).disabled).toBe(false));
  fireEvent.click(within(versions()).getByRole('button', { name: '7.0' }));
  fireEvent.click(screen.getByRole('radio', { name: /GEDCOM with pictures/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Download' }));
  await waitFor(() => expect(downloadGedZip).toHaveBeenCalledWith(expect.objectContaining({ version: '7.0' })));
});

it('says what the chosen file leaves out, and only for GEDCOM', () => {
  renderPage();
  expect(screen.getByText('Pictures and other attached files')).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: /GEDCOM with pictures/ }));
  expect(screen.queryByText('Pictures and other attached files')).toBeNull();
  expect(screen.getByText('What this file leaves out')).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: /Backup file/ }));
  expect(screen.queryByText('What this file leaves out')).toBeNull();
  expect(screen.queryByRole('group', { name: 'GEDCOM version' })).toBeNull();
});
