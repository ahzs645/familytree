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
import { cleanup, render, within } from '@testing-library/react';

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

const { default: Statistics } = await import('./Statistics.jsx');

/** The card whose heading is `title`. */
function card(view, title) {
  return view.getByText(title).closest('.bg-card');
}

async function renderPage() {
  const { container, findByText } = render(<Statistics />);
  await findByText('Total persons');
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
    expect(view.getByText(/Figures marked provisional are exact for the records they cover/)).toBeTruthy();
  });

  it('prints the denominator beside every derived figure', async () => {
    const { view } = await renderPage();
    // Average lifespan: six records, and the page now says six.
    expect(view.getByText('Based on 6 of 836 people — fewer than 30 records contributed')).toBeTruthy();
    // Probably living: only decidable for someone with a birth date.
    expect(view.getByText('Based on 75 of 836 people — under 10% of the tree contributed')).toBeTruthy();
    // Births by century: plenty of records, still under a tenth of the tree.
    expect(view.getByText('Based on 81 of 836 people — under 10% of the tree contributed')).toBeTruthy();
    // A census of every record says so rather than going silent, so the reader
    // can tell "all of them" apart from "we did not check".
    expect(within(card(view, 'Gender split')).getByText('Based on all 836 people')).toBeTruthy();
    expect(within(card(view, 'Top surnames')).getByText('Based on all 836 people')).toBeTruthy();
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
    const badges = view.getAllByText('Provisional');
    // Average lifespan, probably living, births by century.
    expect(badges).toHaveLength(3);
    for (const badge of badges) {
      expect(badge.getAttribute('title')).toContain('exact for the records it covers');
    }
    // The gender split reads every record, so it carries no badge.
    expect(within(card(view, 'Gender split')).queryByText('Provisional')).toBeNull();
  });

  it('draws a provisional series in grey instead of the brand fill', async () => {
    const { view } = await renderPage();
    const bars = card(view, 'Births by century').querySelectorAll('[style*="width"]');
    expect(bars.length).toBe(3);
    for (const bar of bars) {
      expect(bar.className).toContain('bg-muted-foreground');
      expect(bar.className).not.toContain('bg-primary');
    }
    expect(card(view, 'Gender split').querySelector('[style*="width"]').className).toContain('bg-primary');
  });

  it('folds the missing-data card into one coverage report', async () => {
    const { view } = await renderPage();
    expect(view.getByText('Coverage')).toBeTruthy();
    expect(view.queryByText('Missing data')).toBeNull();
    // Known out of knowable, with the still-missing count kept as the worklist.
    expect(view.getByText('81 / 836')).toBeTruthy();
    expect(view.getByText('10% · 755 missing')).toBeTruthy();
    expect(view.getByText('9 / 836')).toBeTruthy();
    expect(view.getByText('1% · 827 missing')).toBeTruthy();
    expect(view.getByText('0 / 836')).toBeTruthy();
    expect(view.getByText('0% · 836 missing')).toBeTruthy();
    // The row still opens the records that lack the field, and says so.
    expect(view.getByRole('button', { name: 'No birth date — show 755 records' })).toBeTruthy();
    // "With death date" was the death-date coverage row under another name.
    expect(view.queryByText('With death date')).toBeNull();
  });
});
