// @vitest-environment jsdom
/**
 * Section identity — the icon shown in the header and the localStorage key the
 * collapse state is filed under.
 *
 * Both used to be derived from `title`, which is translated display text, so
 * both silently stopped working outside English: no Arabic title matched the
 * English icon regexes (every header degraded to the accent dot), and the
 * storage slug `title.replace(/[^a-z0-9]+/g, '-')` came out empty for a title
 * with no Latin characters, so every section in an editor shared the single
 * 'untitled' key and collapsing one collapsed them all on the next visit.
 */
// LocalizationProvider reads persisted preferences through the Dexie-backed
// client on mount; without this it rejects with "IndexedDB API missing".
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { LocalizationProvider } from '../../contexts/LocalizationContext.jsx';
import { Section, sectionIdentity, sectionStorageKey } from './Section.jsx';

// Real Arabic headers from the person editor's catalog.
const AR_GRAVE = 'القبر والمقبرة';
const AR_NOTES = 'الملاحظات';
const AR_LABELS = 'التسميات';

function renderSections(nodes) {
  // Scope every query to this render's own container: vitest runs without
  // `globals`, so a bare `screen` query would also match leftover DOM.
  const { container } = render(<LocalizationProvider>{nodes}</LocalizationProvider>);
  return within(container);
}

describe('sectionStorageKey', () => {
  it('gives an Arabic and an English title different keys', () => {
    expect(sectionStorageKey('person', undefined, AR_GRAVE))
      .not.toBe(sectionStorageKey('person', undefined, 'Grave & Cemetery'));
  });

  it('gives two Arabic titles different keys', () => {
    // The bug: both slugged to '' and fell back to the same 'untitled' bucket.
    const grave = sectionStorageKey('person', undefined, AR_GRAVE);
    const notes = sectionStorageKey('person', undefined, AR_NOTES);
    expect(grave).not.toBe(notes);
    expect(grave).not.toMatch(/untitled$/);
    expect(notes).not.toMatch(/untitled$/);
  });

  it('is the same key in every locale once a sectionKey is given', () => {
    expect(sectionStorageKey('person', 'grave', AR_GRAVE))
      .toBe(sectionStorageKey('person', 'grave', 'Grave & Cemetery'));
    expect(sectionStorageKey('person', 'grave', 'Grave & Cemetery'))
      .toBe('editor.section.person.grave');
  });

  it('keeps the historic slug for un-migrated Latin titles', () => {
    expect(sectionIdentity(undefined, 'Grave & Cemetery')).toBe('grave-cemetery');
  });

  it('has no key at all without a persistKey', () => {
    expect(sectionStorageKey('', 'grave', 'Grave & Cemetery')).toBeNull();
  });
});

describe('Section', () => {
  afterEach(() => {
    cleanup();
    // Remove only what Section wrote — a blanket clear() would also drop keys
    // the app's providers persist while this file runs.
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith('editor.section.')) window.localStorage.removeItem(key);
    }
  });

  it('persists each Arabic section separately instead of collapsing them together', () => {
    const view = renderSections([
      <Section key="grave" sectionKey="grave" title={AR_GRAVE} collapsible persistKey="person">a</Section>,
      <Section key="notes" sectionKey="notes" title={AR_NOTES} collapsible persistKey="person">b</Section>,
    ]);
    const headers = view.getAllByRole('button');
    expect(headers).toHaveLength(2);
    fireEvent.click(headers[0]);

    expect(window.localStorage.getItem('editor.section.person.grave')).toBe('1');
    expect(window.localStorage.getItem('editor.section.person.notes')).toBe('0');
    expect(headers[0].getAttribute('aria-expanded')).toBe('false');
    expect(headers[1].getAttribute('aria-expanded')).toBe('true');
  });

  it('shows the icon for a translated title, because the key selects it', () => {
    const view = renderSections(
      <Section sectionKey="labels" title={AR_LABELS}>body</Section>,
    );
    const header = view.getByText(AR_LABELS).parentElement;
    expect(header.querySelector('svg')).toBeTruthy();
  });

  it('falls back to the accent dot only when the section has no known identity', () => {
    const view = renderSections(
      <Section sectionKey="notARealSection" title={AR_LABELS}>body</Section>,
    );
    const header = view.getByText(AR_LABELS).parentElement;
    expect(header.querySelector('svg')).toBeNull();
  });
});
