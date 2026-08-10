// @vitest-environment jsdom
/**
 * DOM tests for the editor section jump bar.
 *
 * jsdom has no layout engine, so the bug these guard against (chips collapsing
 * to the 40px touch-target floor and painting their labels over each other)
 * can't be reproduced by measuring. The assertions check the class contract
 * instead: the chips must stay non-shrinking flex items, because the
 * `pointer: coarse` `min-width: 40px` rule in index.css removes the
 * min-content floor that would otherwise hold them open.
 */
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, render, within } from '@testing-library/react';
import { LocalizationProvider } from '../../contexts/LocalizationContext.jsx';
import { Section } from './Section.jsx';
import { EditorSectionNavBar, EditorSectionNavProvider } from './EditorSectionNav.jsx';

function renderNav(titles) {
  // Scope every query to this render's own container: vitest runs without
  // `globals`, so testing-library's automatic cleanup never registers and a
  // bare `screen` query would also match the previous test's leftover DOM.
  const { container } = render(
    <LocalizationProvider>
      <EditorSectionNavProvider>
        <EditorSectionNavBar />
        {titles.map((title) => <Section key={title} title={title}>body</Section>)}
      </EditorSectionNavProvider>
    </LocalizationProvider>,
  );
  return within(container);
}

describe('EditorSectionNavBar', () => {
  afterEach(() => cleanup());

  beforeAll(() => {
    // The bar observes its sections; jsdom ships no IntersectionObserver.
    globalThis.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  it('renders a chip per registered section, in document order', async () => {
    const view = renderNav(['Name & Gender', 'Grave & Cemetery', 'Source Citations']);
    const nav = await view.findByRole('navigation', { name: 'Editor sections' });
    const chips = [...nav.querySelectorAll('button')];
    expect(chips.map((c) => c.textContent)).toEqual([
      'Name & Gender',
      'Grave & Cemetery',
      'Source Citations',
    ]);
  });

  it('keeps every chip non-shrinking so the strip scrolls instead of overlapping', async () => {
    const view = renderNav(['Name & Gender', 'Grave & Cemetery', 'Source Citations']);
    const nav = await view.findByRole('navigation', { name: 'Editor sections' });
    const chips = [...nav.querySelectorAll('button')];
    expect(chips).toHaveLength(3);
    for (const chip of chips) {
      // Without shrink-0 the coarse-pointer min-width replaces min-width:auto
      // and the chips squash to 40px while whitespace-nowrap keeps the label
      // painting at full width.
      expect(chip.className).toContain('shrink-0');
      expect(chip.className).toContain('whitespace-nowrap');
    }
    expect(nav.className).toContain('overflow-x-auto');
  });

  it('stays hidden until there is more than one section to jump between', () => {
    const view = renderNav(['Name & Gender']);
    expect(view.queryByRole('navigation', { name: 'Editor sections' })).toBeNull();
  });
});
