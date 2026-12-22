/** @vitest-environment jsdom */
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { LocalizationProvider } from '../contexts/LocalizationContext.jsx';
import { CommandPalette } from './CommandPalette.jsx';

vi.mock('../lib/treeQuery.js', () => ({
  listAllPersons: async () => [
    { recordName: 'p1', fullName: 'سالم أحمد' },
    { recordName: 'p2', fullName: 'Lena Holt', birthDate: '1901' },
  ],
}));

const Where = () => <output>{useLocation().pathname}</output>;
const open = () => render(<LocalizationProvider><MemoryRouter><CommandPalette open onOpenChange={() => {}} /><Where /></MemoryRouter></LocalizationProvider>);
const type = (value) => fireEvent.change(screen.getByRole('combobox'), { target: { value } });

// jsdom has no layout, so no scrollIntoView.
Element.prototype.scrollIntoView = () => {};
afterEach(cleanup);

describe('CommandPalette', () => {
  it('finds a person by name and opens their page on Enter', async () => {
    open();
    type('hol');
    expect((await screen.findByText('Lena Holt')).closest('[role=option]').getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(screen.getByRole('status').textContent).toBe('/person/p2');
  });

  it('finds an Arabic name typed without its hamza', async () => {
    open();
    type('احمد');
    expect(await screen.findByText('سالم أحمد')).toBeTruthy();
  });

  it('still finds pages', () => {
    open();
    type('duplic');
    expect(screen.getByText('Duplicates')).toBeTruthy();
  });
});
