// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ModalProvider } from '../../contexts/ModalContext.jsx';
import { translate } from '../../lib/translate.js';

let locale = 'en';
vi.mock('../../contexts/LocalizationContext.jsx', () => ({
  useTranslation: () => ({ t: (key, params) => translate(key, params, { localization: { locale } }) }),
}));

const { ConfigurableListTable } = await import('./ConfigurableListTable.jsx');
const { reportColumns } = await import('./ListReportWorkbench.jsx');

const columns = [
  { key: 'name', label: 'Name', alwaysVisible: true },
  { key: 'year', label: 'Year', render: (row) => row.year || <span>No date</span> },
  { key: 'open', label: 'Open', sortable: false, export: false, render: () => <a href="/x">Open</a> },
];
const rows = [
  { id: '1', name: '', year: 1950 },
  { id: '2', name: 'Mara Quill', year: '' },
  { id: '3', name: 'Abel Quill', year: 1901 },
];

function renderTable(props = {}, { phone = false } = {}) {
  window.matchMedia = () => ({ matches: phone, addEventListener() {}, removeEventListener() {} });
  return render(
    <MemoryRouter>
      <ModalProvider>
        <ConfigurableListTable listId="test" title="People" rows={rows} columns={columns} initialSortKey="name" searchPlaceholder="Find" {...props} />
      </ModalProvider>
    </MemoryRouter>,
  );
}
const firstCells = (container) => [...container.querySelectorAll('tbody tr')].map((tr) => tr.children[0].textContent);

describe('list table', () => {
  beforeEach(() => {
    locale = 'en';
    localStorage.clear();
  });
  afterEach(cleanup);

  it('opens on rows that say something: blanks go last, in either direction', () => {
    const { container } = renderTable();
    expect(firstCells(container)).toEqual(['Abel Quill', 'Mara Quill', '']);
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Name' })); });
    expect(firstCells(container)).toEqual(['Mara Quill', 'Abel Quill', '']);
  });

  it('states the filtered count as one translated sentence', () => {
    locale = 'ar';
    renderTable();
    act(() => { fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'quill' } }); });
    expect(screen.getByText('2 من 3')).toBeTruthy();
  });

  it('keeps sorting, grouping and columns behind one button', () => {
    renderTable({ groupOptions: [{ key: 'none', label: 'No grouping' }, { key: 'year', label: 'Year', getGroup: (row) => String(row.year) }] });
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Filters' })); });
    const panel = within(screen.getByRole('dialog', { name: 'Filters' }));
    expect(panel.getByRole('button', { name: 'Sort by' })).toBeTruthy();
    expect(panel.getByRole('button', { name: 'Group by' })).toBeTruthy();
    act(() => { fireEvent.click(panel.getByRole('button', { name: /Columns/ })); });
    act(() => { fireEvent.click(panel.getByRole('checkbox', { name: 'Year' })); });
    expect(screen.queryByRole('columnheader', { name: 'Year' })).toBe(null);
  });

  it('offers to clear filters that hide everything', () => {
    const onResetFilters = vi.fn();
    renderTable({ rows: [], total: 3, filterCount: 1, onResetFilters });
    expect(screen.getByText('0 of 3')).toBeTruthy();
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Clear filters' })); });
    expect(onResetFilters).toHaveBeenCalled();
  });

  it('shows a phone two lines per row, and the whole row is the link', () => {
    renderTable({ rowHref: (row) => `/person/${row.id}` }, { phone: true });
    const link = screen.getAllByRole('link')[0];
    expect(link.getAttribute('href')).toBe('/person/3');
    expect(link.textContent).toBe('Abel Quill1901');
    expect(screen.queryByRole('table')).toBe(null);
  });

  it('reports print the list’s own columns unless others were picked', () => {
    expect(reportColumns(columns, { informationColumns: [] }).map((column) => column.key)).toEqual(['name', 'year']);
    expect(reportColumns(columns, { informationColumns: ['year', ''] }).map((column) => column.key)).toEqual(['year']);
  });
});
