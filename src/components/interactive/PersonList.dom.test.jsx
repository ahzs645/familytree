// @vitest-environment jsdom
/**
 * DOM tests for the windowed person list.
 *
 * jsdom has no layout engine, so the geometry is supplied by stubbing the three
 * numbers the hook reads — the scroller's `clientHeight`, each row's
 * `offsetHeight`, and a settable `scrollTop` that dispatches `scroll` the way a
 * real scroller does. Everything downstream of that is the real component.
 *
 * What is worth pinning down is not "it renders fewer nodes" on its own — it is
 * that the behaviours windowing is known to break still hold: shift-click range
 * selection whose far end is outside the window, focus that survives scrolling,
 * arrow-key navigation that can reach an unrendered row, the announced item
 * count, and the row set staying right as the filter changes underneath.
 */
import React, { useMemo, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

// The real provider reads preferences out of Dexie, which keeps resolving after
// a synchronous test has torn its environment down. Only `t` is needed here.
vi.mock('../../contexts/LocalizationContext.jsx', () => ({
  useTranslation: () => ({
    t: (key, params = {}) => {
      if (key === 'lists.rowsOfTotal') return `${params.count} of ${params.total} rows`;
      return params.defaultValue ?? key;
    },
  }),
}));

const { PersonList } = await import('./PersonList.jsx');
const { useListSelection } = await import('../lists/useListSelection.js');

const ROW_H = 40;
const HEADER_H = 28;
const VIEWPORT_H = 600;
const TOTAL = 836;

const SURNAMES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
/** The label the fixture renders for person i. */
const nameOf = (i) => `First${i} ${SURNAMES[i % SURNAMES.length]}surname`;
/** Last row in alphabetical group order: the tail of group Z. */
const LAST_ROW = 831;

function makePersons(count = TOTAL) {
  return Array.from({ length: count }, (_, i) => {
    const last = `${SURNAMES[i % SURNAMES.length]}surname`;
    return {
      id: `person-${i}`,
      recordName: `person-${i}`,
      firstName: `First${i}`,
      lastName: last,
      fullName: `First${i} ${last}`,
      gender: i % 2 ? 'M' : 'F',
    };
  });
}

let savedOffsetHeight;
let savedClientHeight;

/** @param {boolean} coarse whether `useIsMobile` should report a touch layout */
function stubMatchMedia(coarse = false) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: coarse, addEventListener() {}, removeEventListener() {} }),
  });
}

beforeEach(() => {
  stubMatchMedia(false);
  savedOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
  savedClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get() {
      if (this.getAttribute('role') === 'button') return ROW_H;
      if (this.tagName === 'BUTTON' && String(this.className).includes('sticky')) return HEADER_H;
      return 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get() {
      return this.hasAttribute('data-list-viewport') ? VIEWPORT_H : 0;
    },
  });
});

afterEach(() => {
  cleanup();
  if (savedOffsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', savedOffsetHeight);
  else delete HTMLElement.prototype.offsetHeight;
  if (savedClientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', savedClientHeight);
  else delete HTMLElement.prototype.clientHeight;
});

/** jsdom's scrollTop is inert; give the scroller a real one that fires `scroll`. */
function trackScroll(el) {
  let value = 0;
  Object.defineProperty(el, 'scrollTop', {
    configurable: true,
    get: () => value,
    set: (next) => {
      value = next;
      el.dispatchEvent(new Event('scroll'));
    },
  });
  return el;
}

function viewportOf(container) {
  return trackScroll(container.querySelector('[data-list-viewport]'));
}

function renderedRows(container) {
  return [...container.querySelectorAll('[role="listitem"]')];
}

describe('PersonList windowing', () => {
  it('puts only a slice of a long list in the DOM', () => {
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    viewportOf(container);
    const rows = renderedRows(container);
    expect(rows.length).toBeGreaterThan(10);
    // 600px of viewport plus 320px of overscan on each side, at 40px a row.
    expect(rows.length).toBeLessThan(50);
    expect(screen.getByText(nameOf(0))).toBeTruthy();
    expect(screen.queryByText(nameOf(780))).toBe(null);
  });

  it('renders every row when the scroller has no measurable height', () => {
    // print, `display: none`, and any environment without a layout engine — a
    // blank list would be far worse than an unwindowed one.
    const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 0 });
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    expect(renderedRows(container).length).toBe(TOTAL);
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', saved);
    // Building 836 unwindowed rows in jsdom is slow — which is rather the
    // point of this change — so the fallback paths get a longer budget.
  }, 30000);

  it('does not window a short list at all', () => {
    const { container } = render(<PersonList persons={makePersons(40)} activeId={null} onPick={() => {}} />);
    viewportOf(container);
    expect(renderedRows(container).length).toBe(40);
  });

  it('swaps the slice as the user scrolls, keeping the sticky header of the group in view', () => {
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    const viewport = viewportOf(container);
    expect(screen.getByText(nameOf(0))).toBeTruthy();

    act(() => { viewport.scrollTop = 12000; });

    expect(screen.queryByText(nameOf(26))).toBe(null);
    const rows = renderedRows(container);
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.length).toBeLessThan(60);
    // The very first row stays mounted deliberately: with a roving tab index it
    // is the list's only tab stop, and an unmounted tab stop means a keyboard
    // user cannot enter the list at all.
    expect(screen.getByText(nameOf(0))).toBeTruthy();
    // The group whose rows are on screen still contributes its sticky header.
    const headers = [...container.querySelectorAll('button.sticky')];
    expect(headers.length).toBeGreaterThan(0);
    expect(headers.length).toBeLessThan(SURNAMES.length);
  });

  it('keeps each section occupying its full height so offsets and the scrollbar do not move', () => {
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    viewportOf(container);
    const viewport = container.querySelector('[data-list-viewport]');
    const spacers = [...viewport.querySelectorAll('[aria-hidden="true"][style]')];
    const spacerPx = spacers.reduce((sum, el) => sum + parseFloat(el.style.height || '0'), 0);
    const rows = renderedRows(container).length;
    const headers = container.querySelectorAll('button.sticky').length;
    // Every section is either a spacer of its own height or header + rows +
    // spacers; the total has to equal the unwindowed height exactly.
    expect(spacerPx + rows * ROW_H + headers * HEADER_H).toBe(TOTAL * ROW_H + SURNAMES.length * HEADER_H);
  });
});

describe('PersonList selection across the window boundary', () => {
  function SelectionHarness({ persons }) {
    const allIds = useMemo(() => persons.map((p) => p.recordName), [persons]);
    const selection = useListSelection(allIds);
    return (
      <div>
        <output data-testid="count">{selection.count}</output>
        <PersonList
          persons={persons}
          activeId={null}
          onPick={() => {}}
          selection={new Set(selection.selectedIds)}
          onToggleSelect={selection.toggle}
          groupBy={{ key: 'none' }}
        />
      </div>
    );
  }

  it('shift-clicks a range whose far end was never rendered', () => {
    const persons = makePersons();
    const { container } = render(<SelectionHarness persons={persons} />);
    const viewport = viewportOf(container);

    const checkboxAt = (name) => {
      const row = [...container.querySelectorAll('[role="listitem"]')]
        .find((el) => el.textContent.startsWith(name));
      return row?.querySelector('input[type="checkbox"]');
    };

    // Anchor on a row near the top.
    fireEvent.click(checkboxAt('First2 '));
    expect(screen.getByTestId('count').textContent).toBe('1');

    // Scroll far away. The anchor row is no longer in the DOM.
    act(() => { viewport.scrollTop = 20000; });
    expect(checkboxAt('First2 ')).toBe(undefined);

    const far = checkboxAt('First501 ');
    expect(far).toBeTruthy();
    fireEvent.click(far, { shiftKey: true });

    // Range selection resolves against ids, not against rendered nodes.
    expect(screen.getByTestId('count').textContent).toBe('500');
  });

  it('keeps a selected row selected after it leaves and re-enters the window', () => {
    const persons = makePersons();
    const { container } = render(<SelectionHarness persons={persons} />);
    const viewport = viewportOf(container);
    const rowFor = (name) => [...container.querySelectorAll('[role="listitem"]')]
      .find((el) => el.textContent.startsWith(name));

    fireEvent.click(rowFor('First3 ').querySelector('input[type="checkbox"]'));
    act(() => { viewport.scrollTop = 20000; });
    act(() => { viewport.scrollTop = 0; });
    expect(rowFor('First3 ').querySelector('input[type="checkbox"]').checked).toBe(true);
  });
});

describe('PersonList filtering', () => {
  function search(container, value) {
    const input = container.querySelector('input[type="search"], input:not([type])');
    act(() => {
      fireEvent.change(input, { target: { value } });
    });
    return input;
  }

  it('keeps the rendered set and the announced count correct as the filter changes', () => {
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    viewportOf(container);
    expect(screen.getByRole('status').textContent).toBe('836 of 836 rows');

    // "First700" matches exactly one person.
    search(container, 'First700');
    expect(screen.getByRole('status').textContent).toBe('1 of 836 rows');
    expect(renderedRows(container).length).toBe(1);
    expect(screen.getByText(nameOf(700))).toBeTruthy();

    // Clearing restores a windowed slice, not the whole list.
    search(container, '');
    expect(screen.getByRole('status').textContent).toBe('836 of 836 rows');
    const rows = renderedRows(container).length;
    expect(rows).toBeGreaterThan(10);
    expect(rows).toBeLessThan(60);
  });

  it('returns to the top of the list when the filter changes', () => {
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    const viewport = viewportOf(container);
    act(() => { viewport.scrollTop = 12000; });
    expect(viewport.scrollTop).toBe(12000);
    search(container, 'Bsurname');
    expect(viewport.scrollTop).toBe(0);
  });
});

describe('PersonList keyboard and focus', () => {
  it('exposes exactly one tab stop and moves focus with the arrow keys', () => {
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    viewportOf(container);
    const tabStops = [...container.querySelectorAll('[role="button"][tabindex="0"]')];
    expect(tabStops.length).toBe(1);
    expect(tabStops[0].textContent).toContain('First0 ');

    act(() => tabStops[0].focus());
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    expect(document.activeElement.textContent).toContain('First26 '); // next row in group A
    fireEvent.keyDown(document.activeElement, { key: 'ArrowUp' });
    expect(document.activeElement.textContent).toContain('First0 ');
  });

  it('reaches a row that is outside the window with End', () => {
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    viewportOf(container);
    const first = container.querySelector('[role="button"][tabindex="0"]');
    act(() => first.focus());

    expect(screen.queryByText(nameOf(LAST_ROW))).toBe(null);
    fireEvent.keyDown(document.activeElement, { key: 'End' });
    // The last row is now mounted and focused, and it is the tab stop.
    expect(document.activeElement.textContent).toContain(nameOf(LAST_ROW));
    expect(document.activeElement.getAttribute('tabindex')).toBe('0');
  });

  it('does not destroy focus when the focused row is scrolled out of the window', () => {
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    const viewport = viewportOf(container);
    const first = container.querySelector('[role="button"][tabindex="0"]');
    act(() => first.focus());
    const focused = document.activeElement;

    act(() => { viewport.scrollTop = 20000; });

    expect(document.activeElement).toBe(focused);
    expect(focused.isConnected).toBe(true);
    expect(focused.textContent).toContain('First0 ');
  });

  it('leaves Enter and Space picking the row', () => {
    const onPick = vi.fn();
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={onPick} />);
    viewportOf(container);
    const first = container.querySelector('[role="button"][tabindex="0"]');
    fireEvent.keyDown(first, { key: 'Enter' });
    expect(onPick).toHaveBeenCalledWith('person-0');
    fireEvent.keyDown(first, { key: ' ' });
    expect(onPick).toHaveBeenCalledTimes(2);
  });
});

describe('PersonList accessibility of the windowed list', () => {
  it('states the real item count instead of the rendered one', () => {
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} groupBy={{ key: 'none' }} />);
    viewportOf(container);
    const rows = renderedRows(container);
    expect(rows.length).toBeLessThan(TOTAL);
    // Ungrouped: one list, so setsize is the whole list.
    for (const row of rows) expect(row.getAttribute('aria-setsize')).toBe(String(TOTAL));
    expect(rows[0].getAttribute('aria-posinset')).toBe('1');
    expect(rows[1].getAttribute('aria-posinset')).toBe('2');
    expect(container.querySelector('[role="list"]')).toBeTruthy();
  });

  it('scopes the count to the group when the list is grouped', () => {
    const { container } = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    viewportOf(container);
    // 836 people over 26 surnames: A gets 33, the rest 32.
    const first = renderedRows(container)[0];
    expect(first.getAttribute('aria-setsize')).toBe('33');
    expect(first.getAttribute('aria-posinset')).toBe('1');
  });

  it('marks the active row with aria-current', () => {
    const { container } = render(<PersonList persons={makePersons()} activeId="person-0" onPick={() => {}} />);
    viewportOf(container);
    const current = container.querySelectorAll('[aria-current="true"]');
    expect(current.length).toBe(1);
    expect(current[0].textContent).toContain('First0 ');
  });
});

describe('PersonList reveals the active row', () => {
  function ActiveHarness() {
    const persons = useMemo(() => makePersons(), []);
    const [activeId, setActiveId] = useState('person-0');
    return (
      <div>
        <button type="button" onClick={() => setActiveId('person-700')}>jump</button>
        <PersonList persons={persons} activeId={activeId} onPick={setActiveId} groupBy={{ key: 'none' }} />
      </div>
    );
  }

  it('scrolls a newly-active row into view when a route selects it', () => {
    const { container } = render(<ActiveHarness />);
    const viewport = viewportOf(container);
    expect(viewport.scrollTop).toBe(0);
    expect(screen.queryByText(nameOf(700))).toBe(null);

    fireEvent.click(screen.getByText('jump'));

    expect(viewport.scrollTop).toBeGreaterThan(0);
    expect(screen.getByText(nameOf(700))).toBeTruthy();
    expect(container.querySelector('[aria-current="true"]').textContent).toContain('First700 ');
  });
});

describe('PersonList DOM node count', () => {
  // Measured against the pre-windowing component at the same 836-row fixture:
  // 6262 element nodes inside the scroller, versus 225 windowed — a 96% cut.
  // The unwindowed path here (no measurable scroller height) reproduces that
  // baseline within the extra listitem wrapper per row.
  it('collapses an 836-row list to a fraction of the nodes', () => {
    const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 0 });
    const unwindowed = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    const before = unwindowed.container.querySelector('[data-list-viewport]').querySelectorAll('*').length;
    cleanup();
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', saved);

    const windowed = render(<PersonList persons={makePersons()} activeId={null} onPick={() => {}} />);
    viewportOf(windowed.container);
    const after = windowed.container.querySelector('[data-list-viewport]').querySelectorAll('*').length;

    expect(before).toBeGreaterThan(6000);
    expect(after).toBeLessThan(400);
    expect(after).toBeLessThan(before / 20);
  }, 30000);
});
