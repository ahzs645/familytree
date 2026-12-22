// @vitest-environment jsdom
/**
 * The Statistics page on a real, mostly undated tree.
 *
 * Every number this page has ever shown was arithmetically correct; what was
 * broken was that it showed "Average lifespan 64 yrs" (six records) in the same
 * weight as "Total persons 836" (every record), so the two read as equally
 * solid. These tests pin the distinction: exact counts stay confident, derived
 * figures carry their denominator, and a figure computed from too little of the
 * tree is visibly provisional — but never hidden.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { GRAPH_THEMES } from '../lib/graphs/theme.js';

const field = (value) => ({ value });

function person(recordName, birth, death) {
  return {
    recordName,
    recordType: 'Person',
    fields: {
      firstName: field('Given'),
      lastName: field('Family'),
      gender: field(1),
      cached_birthDate: field(birth),
      cached_deathDate: field(death),
    },
  };
}

/**
 * 836 people, 81 with a birth date, 9 with a death date, 6 with both — the
 * shape of the reference import, and the shape the old page could not describe.
 * Fixed years rather than offsets from today; the "probably living" cutoff
 * (<110 years since birth) holds for any run year from 2010 to 2059.
 */
function sparseTree() {
  const persons = [];
  const add = (count, birth, death) => {
    for (let i = 0; i < count; i++) persons.push(person(`p${persons.length}`, birth, death));
  };
  add(3, '1850', '1910');
  add(2, '1850', '');
  add(3, '1905', '1973');
  add(6, '1900', '');
  add(56, '1950', '');
  add(11, '2005', '');
  add(3, '', '1980');
  add(752, '', '');
  return { persons, families: [], childRelations: [], places: [], personEvents: [], familyEvents: [], facts: [] };
}

vi.mock('../lib/genealogyMetrics.js', async (importOriginal) => ({
  ...(await importOriginal()),
  // Only the loader is faked; the real metrics run over the fixture.
  loadGenealogyMetricRecords: async () => sparseTree(),
}));

// The real English catalog and the real `translate`, without the provider —
// mounting LocalizationProvider would open the Dexie-backed preference store
// and leave an unhandled rejection racing this file's jsdom teardown, and none
// of what is asserted here depends on where the locale came from.
vi.mock('../contexts/LocalizationContext.jsx', async () => {
  const { translate } = await import('../lib/translate.js');
  const localization = { locale: 'en' };
  return {
    useTranslation: () => ({
      localization,
      t: (key, params = {}) => translate(key, params, { localization }),
      setLocale: () => {},
    }),
    LocalizationProvider: ({ children }) => children,
  };
});

vi.mock('../contexts/ThemeContext.jsx', () => ({ useTheme: () => ({ theme: 'light' }) }));

const { default: Statistics } = await import('./Statistics.jsx');

/** The card whose heading is `title`. */
function card(view, title) {
  return view.getByRole('heading', { name: title }).closest('.bg-card');
}

async function renderPage() {
  const { container, findByText } = render(<MemoryRouter><Statistics /></MemoryRouter>);
  await findByText('Total persons');
  // The graphs come with a part of the app that is fetched after the page.
  await waitFor(() => expect(container.querySelector('svg [role="group"]')).toBeTruthy());
  return { container, view: within(container) };
}

afterEach(cleanup);

describe('Statistics page on a mostly undated tree', () => {
  it('states how much of the tree is dated before showing anything derived from dates', async () => {
    const { container, view } = await renderPage();
    const summary = view.getByText('81 of 836 people have a birth date and 9 have a death date.');
    expect(summary).toBeTruthy();
    // Before any card, so the rest of the page is read in light of it.
    const firstCard = container.querySelector('.bg-card');
    expect(summary.compareDocumentPosition(firstCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('prints the denominator beside every derived figure', async () => {
    const { view } = await renderPage();
    // Average lifespan: six records, and the page now says six.
    expect(within(card(view, 'People')).getByText('Based on 6 of 836 people')).toBeTruthy();
    // Probably living: only decidable for someone with a birth date.
    expect(within(card(view, 'People')).getByText('Based on 75 of 836 people')).toBeTruthy();
    // Births by century: plenty of records, still under a tenth of the tree.
    expect(within(card(view, 'Births by century')).getByText('Based on 81 of 836 people')).toBeTruthy();
    // A census of every record says so rather than going silent, so the reader
    // can tell "all of them" apart from "we did not check".
    expect(within(card(view, 'Persons by gender')).getByText('Based on all 836 people')).toBeTruthy();
    expect(within(card(view, 'Most common surnames')).getByText('Based on all 836 people')).toBeTruthy();
  });

  it('keeps the low-coverage value visible rather than hiding it', async () => {
    const { view } = await renderPage();
    expect(view.getByText('64 yrs')).toBeTruthy();
    expect(within(card(view, 'People')).getByText('67')).toBeTruthy();
  });

  it('sets an exact count and a six-record estimate in different weights', async () => {
    const { view } = await renderPage();
    const people = within(card(view, 'People'));
    const exact = people.getByText('836');
    expect(exact.className).toContain('font-semibold');
    expect(exact.className).toContain('text-foreground');

    const provisional = people.getByText('64 yrs');
    expect(provisional.className).toContain('text-muted-foreground');
    expect(provisional.className).not.toContain('font-semibold');
  });

  it('marks the provisional figures and leaves the exact ones alone', async () => {
    const { view } = await renderPage();
    for (const title of ['Births by century', 'Deaths by century', 'Age at death']) {
      expect(within(card(view, title)).getByText('Few records').getAttribute('title')).toContain('right for the records it covers');
    }
    // Average lifespan and probably living.
    expect(within(card(view, 'People')).getAllByText('Few records')).toHaveLength(2);
    // The gender split reads every record, so it carries no badge.
    expect(within(card(view, 'Persons by gender')).queryByText('Few records')).toBeNull();
  });

  it('draws a provisional series in grey instead of the brand fill', async () => {
    const { view } = await renderPage();
    const fills = (title) => new Set([...card(view, title).querySelectorAll('svg path[fill^="#"]')].map((bar) => bar.getAttribute('fill')));
    const { accent, quiet } = GRAPH_THEMES.light.colors;
    expect([...fills('Births by century')]).toEqual([quiet]);
    expect([...fills('Most common surnames')]).toEqual([accent]);
  });

  it('reports what is filled in, and opens the people who lack it', async () => {
    const { container, view } = await renderPage();
    const report = within(card(view, 'What is filled in'));
    expect(view.queryByText('Missing data')).toBeNull();
    expect(report.getByRole('button', { name: 'Birth date, Filled in: 9.7%, 81 of 836, 755 missing, Show the list' })).toBeTruthy();
    expect(report.getByRole('button', { name: 'Photo, Filled in: 0%, 0 of 836, 836 missing, Show the list' })).toBeTruthy();
    fireEvent.click(report.getByRole('button', { name: /^Death date/ }));
    expect(view.getByText('Death date: missing')).toBeTruthy();
    expect(view.getByText('827 matching records')).toBeTruthy();
    expect(container.querySelectorAll('a[href^="/person/"]').length || document.querySelectorAll('a[href^="/person/"]').length).toBe(827);
  });

  it('walks through the values with the arrow keys and shows the read-out', async () => {
    const { view } = await renderPage();
    const births = within(card(view, 'Births by century'));
    const [first, second] = births.getAllByRole('button', { name: /c\., / });
    expect([first.tabIndex, second.tabIndex]).toEqual([0, -1]);
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(second);
    const readout = document.querySelector('[data-graph-readout]');
    expect(readout.textContent).toContain('20th c.');
    expect(readout.textContent).toContain('65');
    fireEvent.keyDown(second, { key: 'Enter' });
    expect(view.getByText('65 matching records')).toBeTruthy();
  });

  it('shows a graph as a table with the same numbers', async () => {
    const { view } = await renderPage();
    const births = within(card(view, 'Births by century'));
    fireEvent.click(births.getByRole('button', { name: 'Options for “Births by century”' }));
    fireEvent.click(within(document.body).getByRole('button', { name: 'Show as a table' }));
    expect(births.getAllByRole('row').map((row) => row.textContent)).toEqual(['CenturyPeople', '19th c.5', '20th c.65', '21st c.11']);
    fireEvent.click(births.getByRole('button', { name: '19th c., People: 5, Show the list' }));
    expect(view.getByText('5 matching records')).toBeTruthy();
  });

  it('leaves out graphs the tree has nothing for', async () => {
    const { view } = await renderPage();
    for (const title of ['Birth months', 'Children per family', 'Places by country', 'Age at marriage']) expect(view.queryByText(title)).toBeNull();
  });
});
