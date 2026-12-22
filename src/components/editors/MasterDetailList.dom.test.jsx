// @vitest-environment jsdom
/**
 * DOM tests for the windowed master/detail list.
 *
 * MasterDetailList is shared by /places, /sources, /events, /todos, /stories,
 * /labels and more, so half of what is worth asserting here is that nothing
 * changed for the small callers: below the windowing threshold the list still
 * renders every row, and the empty state, the search box, the group headers and
 * the bulk-selection checkboxes behave as before. The other half is the
 * windowed behaviour for /events, which is 879 rows on one fixture.
 *
 * jsdom has no layout engine, so the geometry comes from stubbing the numbers
 * the hook reads: the scroller's `clientHeight`, each row's `offsetHeight`, and
 * a settable `scrollTop` that dispatches `scroll` like a real scroller.
 */
import React, { useMemo } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { ModalProvider } from '../../contexts/ModalContext.jsx';

const renderList = (ui) => render(ui, { wrapper: ModalProvider });

vi.mock('../../contexts/LocalizationContext.jsx', () => {
  // One `t` for every render, as in the app. A fresh one each time rebuilds the
  // sections and hides stale-memo bugs in the windowing.
  const value = {
    t: (key, params = {}) => {
      if (key === 'lists.rowsOfTotal') return `${params.count} of ${params.total} rows`;
      return params.defaultValue ?? key;
    },
  };
  return { useTranslation: () => value };
});

const { MasterDetailList } = await import('./MasterDetailList.jsx');
const { useListSelection } = await import('../lists/useListSelection.js');

const ROW_H = 40;
const HEADER_H = 28;
const VIEWPORT_H = 600;
const TOTAL = 879;

function makeEvents(count = TOTAL) {
  return Array.from({ length: count }, (_, i) => ({
    id: `event-${i}`,
    recordName: `event-${i}`,
    title: `Event ${i}`,
    decade: `${1900 + (i % 10) * 10}s`,
  }));
}

const renderRow = (row) => <div>{row.title}</div>;
const byDecade = { key: 'decade', getGroup: (row) => row.decade };

let savedOffsetHeight;
let savedClientHeight;

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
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
  if (savedClientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', savedClientHeight);
});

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

const viewportOf = (container) => trackScroll(container.querySelector('[data-list-viewport]'));
const renderedRows = (container) => [...container.querySelectorAll('[role="listitem"]')];

describe('MasterDetailList without windowing', () => {
  it('renders every row of a short list, exactly as before', () => {
    const { container } = renderList(
      <MasterDetailList items={makeEvents(30)} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} />
    );
    viewportOf(container);
    expect(renderedRows(container).length).toBe(30);
    expect(screen.getByText('Event 29')).toBeTruthy();
  });

  it('still shows the empty state, with the title and hint the caller passed', () => {
    renderList(
      <MasterDetailList
        items={[]}
        activeId={null}
        onPick={() => {}}
        renderRow={renderRow}
        detail={null}
        emptyTitle="No events yet"
        emptyHint="Add one from a person's timeline"
      />
    );
    expect(screen.getByText('No events yet')).toBeTruthy();
    expect(screen.getByText("Add one from a person's timeline")).toBeTruthy();
  });

  it('says a search matched nothing, and clears it on request', () => {
    const { container } = renderList(
      <MasterDetailList items={makeEvents(30)} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} emptyTitle="No events yet" />
    );
    const input = container.querySelector('input[type="search"]');
    act(() => { fireEvent.change(input, { target: { value: 'zzzz' } }); });
    expect(screen.getByText('lists.noMatchesTitle')).toBeTruthy();
    expect(renderedRows(container).length).toBe(0);
    // The way out of a search that found nothing is right there.
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'lists.clearFilters' })); });
    expect(renderedRows(container).length).toBe(30);
  });

  it('keeps picking a row and reporting the filtered count', () => {
    const onPick = vi.fn();
    const { container } = renderList(
      <MasterDetailList items={makeEvents(30)} activeId="event-1" onPick={onPick} renderRow={renderRow} detail={<div>detail pane</div>} />
    );
    viewportOf(container);
    expect(screen.getByText('30 of 30 rows')).toBeTruthy();
    fireEvent.click(screen.getByText('Event 5'));
    expect(onPick).toHaveBeenCalledWith('event-5');
    expect(screen.getByText('detail pane')).toBeTruthy();
    expect(container.querySelector('[aria-current="true"]').textContent).toBe('Event 1');
  });

  it('keeps collapsible group headers working', () => {
    const { container } = renderList(
      <MasterDetailList items={makeEvents(30)} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} groupBy={byDecade} />
    );
    viewportOf(container);
    const headers = [...container.querySelectorAll('button.sticky')];
    expect(headers.length).toBe(10);
    expect(headers[0].getAttribute('aria-expanded')).toBe('true');
    const before = renderedRows(container).length;

    act(() => { fireEvent.click(headers[0]); });
    expect(headers[0].getAttribute('aria-expanded')).toBe('false');
    expect(renderedRows(container).length).toBeLessThan(before);
    // The header itself survives collapsing, so the group can be reopened.
    expect(container.querySelectorAll('button.sticky').length).toBe(10);
  });
});

describe('MasterDetailList windowing', () => {
  it('puts only a slice of a long list in the DOM', () => {
    const { container } = renderList(
      <MasterDetailList items={makeEvents()} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} />
    );
    viewportOf(container);
    const rows = renderedRows(container);
    expect(rows.length).toBeGreaterThan(10);
    expect(rows.length).toBeLessThan(50);
    expect(screen.queryByText('Event 800')).toBe(null);
    expect(screen.getByText('879 of 879 rows')).toBeTruthy();
  });

  it('windows a grouped list and keeps the sticky header of the group on screen', () => {
    const { container } = renderList(
      <MasterDetailList items={makeEvents()} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} groupBy={byDecade} />
    );
    const viewport = viewportOf(container);
    // The fixture rotates ten decades, so each group holds ~88 rows.
    expect([...container.querySelectorAll('button.sticky')].length).toBeLessThan(10);

    act(() => { viewport.scrollTop = 2000; });
    const headers = [...container.querySelectorAll('button.sticky')];
    expect(headers.length).toBeGreaterThan(0);
    expect(renderedRows(container).length).toBeLessThan(50);
  });

  it('keeps every section at its full height so the scrollbar does not move', () => {
    const { container } = renderList(
      <MasterDetailList items={makeEvents()} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} groupBy={byDecade} />
    );
    viewportOf(container);
    const viewport = container.querySelector('[data-list-viewport]');
    const spacerPx = [...viewport.querySelectorAll('[aria-hidden="true"][style]')]
      .reduce((sum, el) => sum + parseFloat(el.style.height || '0'), 0);
    const rows = renderedRows(container).length;
    const headers = viewport.querySelectorAll('button.sticky').length;
    expect(spacerPx + rows * ROW_H + headers * HEADER_H).toBe(TOTAL * ROW_H + 10 * HEADER_H);
  });

  it('shrinks the row set as the search narrows it, and returns to the top', () => {
    const { container } = renderList(
      <MasterDetailList items={makeEvents()} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} />
    );
    const viewport = viewportOf(container);
    act(() => { viewport.scrollTop = 9000; });
    expect(viewport.scrollTop).toBe(9000);

    const input = container.querySelector('input[type="search"]');
    act(() => { fireEvent.change(input, { target: { value: 'Event 42' } }); });

    // "Event 42" also matches "Event 420".."Event 429".
    expect(screen.getByText('11 of 879 rows')).toBeTruthy();
    expect(renderedRows(container).length).toBe(11);
    expect(viewport.scrollTop).toBe(0);

    act(() => { fireEvent.change(input, { target: { value: '' } }); });
    expect(screen.getByText('879 of 879 rows')).toBeTruthy();
    expect(renderedRows(container).length).toBeLessThan(50);
  });

  it('collapses an 879-row list to a fraction of the nodes', () => {
    // Measured against the pre-windowing component on this exact fixture: 2637
    // element nodes inside the scroller, versus 94 windowed. The unwindowed
    // path below reproduces that baseline plus one listitem wrapper per row and
    // one list container, i.e. 2637 + 879 + 1 = 3517.
    const saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 0 });
    const unwindowed = renderList(
      <MasterDetailList items={makeEvents()} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} />
    );
    const before = unwindowed.container.querySelector('[data-list-viewport]').querySelectorAll('*').length;
    cleanup();
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', saved);

    const windowed = renderList(
      <MasterDetailList items={makeEvents()} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} />
    );
    viewportOf(windowed.container);
    const after = windowed.container.querySelector('[data-list-viewport]').querySelectorAll('*').length;
    expect(before).toBeGreaterThan(3000);
    expect(after).toBeLessThan(300);
    expect(after).toBeLessThan(before / 20);
    // The unwindowed baseline render is the slow half of this test.
  }, 30000);
});

describe('MasterDetailList selection across the window boundary', () => {
  function Harness({ items }) {
    const allIds = useMemo(() => items.map((it) => it.recordName), [items]);
    const selection = useListSelection(allIds);
    return (
      <div>
        <output data-testid="count">{selection.count}</output>
        <MasterDetailList
          items={items}
          activeId={null}
          onPick={() => {}}
          renderRow={renderRow}
          detail={null}
          selection={selection}
        />
      </div>
    );
  }

  const checkboxFor = (container, text) => [...container.querySelectorAll('[role="listitem"]')]
    .find((el) => el.textContent === text)
    ?.querySelector('input[type="checkbox"]');

  it('shift-clicks a range whose anchor is no longer rendered', () => {
    const { container } = renderList(<Harness items={makeEvents()} />);
    const viewport = viewportOf(container);

    fireEvent.click(checkboxFor(container, 'Event 3'));
    expect(screen.getByTestId('count').textContent).toBe('1');

    act(() => { viewport.scrollTop = 20000; });
    expect(checkboxFor(container, 'Event 3')).toBe(undefined);

    const far = checkboxFor(container, 'Event 502');
    expect(far).toBeTruthy();
    fireEvent.click(far, { shiftKey: true });
    expect(screen.getByTestId('count').textContent).toBe('500');
  });

  it('still names each row checkbox after the row content', () => {
    const { container } = renderList(<Harness items={makeEvents(30)} />);
    viewportOf(container);
    const checkbox = checkboxFor(container, 'Event 4');
    const labelId = checkbox.getAttribute('aria-labelledby');
    expect(container.querySelector(`#${labelId}`).textContent).toBe('Event 4');
  });
});

describe('MasterDetailList keyboard and accessibility', () => {
  it('exposes one tab stop and walks the list with the arrow keys', () => {
    const { container } = renderList(
      <MasterDetailList items={makeEvents()} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} />
    );
    viewportOf(container);
    const tabStops = [...container.querySelectorAll('[role="button"][tabindex="0"]')];
    expect(tabStops.length).toBe(1);
    act(() => tabStops[0].focus());
    fireEvent.keyDown(document.activeElement, { key: 'ArrowDown' });
    expect(document.activeElement.textContent).toBe('Event 1');
    fireEvent.keyDown(document.activeElement, { key: 'End' });
    expect(document.activeElement.textContent).toBe('Event 878');
  });

  it('keeps a focused row mounted when it is scrolled out of the window', () => {
    const { container } = renderList(
      <MasterDetailList items={makeEvents()} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} />
    );
    const viewport = viewportOf(container);
    const first = container.querySelector('[role="button"][tabindex="0"]');
    act(() => first.focus());
    act(() => { viewport.scrollTop = 20000; });
    expect(document.activeElement).toBe(first);
    expect(first.isConnected).toBe(true);
  });

  it('states the item count that windowing would otherwise hide', () => {
    const { container } = renderList(
      <MasterDetailList items={makeEvents()} activeId={null} onPick={() => {}} renderRow={renderRow} detail={null} />
    );
    viewportOf(container);
    const rows = renderedRows(container);
    expect(rows.length).toBeLessThan(TOTAL);
    for (const row of rows) expect(row.getAttribute('aria-setsize')).toBe(String(TOTAL));
    expect(rows[0].getAttribute('aria-posinset')).toBe('1');
  });

  it('reveals a row the caller makes active', () => {
    const { container, rerender } = renderList(
      <MasterDetailList items={makeEvents()} activeId="event-0" onPick={() => {}} renderRow={renderRow} detail={null} />
    );
    const viewport = viewportOf(container);
    expect(screen.queryByText('Event 600')).toBe(null);
    rerender(<MasterDetailList items={makeEvents()} activeId="event-600" onPick={() => {}} renderRow={renderRow} detail={null} />);
    expect(viewport.scrollTop).toBeGreaterThan(0);
    expect(screen.getByText('Event 600')).toBeTruthy();
  });
});

/**
 * The page opens on a record (the shared active person, a deep link), so the
 * list has to arrive with that row on screen and with Tab able to enter it.
 * Both failed: the rows are taller than the estimate the first scroll aims
 * with, and the tab stop's row was never rendered.
 */
describe('MasterDetailList opened on a record far down the list', () => {
  const TALL = 64;
  let savedScrollTop;
  let savedOffset;
  const scrolls = new WeakMap();

  beforeEach(() => {
    savedScrollTop = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    savedOffset = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    Object.defineProperty(Element.prototype, 'scrollTop', {
      configurable: true,
      get() { return scrolls.get(this) || 0; },
      set(value) {
        scrolls.set(this, value);
        this.dispatchEvent(new Event('scroll'));
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get() { return this.getAttribute('role') === 'button' ? TALL : 0; },
    });
  });

  afterEach(() => {
    Object.defineProperty(Element.prototype, 'scrollTop', savedScrollTop);
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', savedOffset);
  });

  const open = (activeId) => renderList(
    <MasterDetailList items={makeEvents()} activeId={activeId} onPick={() => {}} renderRow={renderRow} detail={null} />
  );
  const row = (name) => screen.getByText(name).closest('[role="button"]');

  it('gives Tab a row to land on', () => {
    const { container } = open('event-700');
    const stops = [...container.querySelectorAll('[role="button"][tabindex="0"]')];
    expect(stops).toEqual([row('Event 700')]);
    act(() => { fireEvent.keyDown(stops[0], { key: 'ArrowDown' }); });
    expect(document.activeElement).toBe(row('Event 701'));
  });

  it('scrolls until the row is really on screen, not where the estimate put it', () => {
    const { container } = open('event-700');
    const viewport = container.querySelector('[data-list-viewport]');
    // Where the row is, from what is laid out above it.
    let top = 0;
    const list = row('Event 700').closest('[role="list"]');
    for (const node of list.children) {
      if (node.contains(row('Event 700'))) break;
      top += node.getAttribute('aria-hidden') ? parseFloat(node.style.height) : TALL;
    }
    expect(top).toBeGreaterThanOrEqual(viewport.scrollTop);
    expect(top + TALL).toBeLessThanOrEqual(viewport.scrollTop + VIEWPORT_H);
  });

  it('leaves the position alone once the user has scrolled', () => {
    const { container } = open('event-700');
    const viewport = container.querySelector('[data-list-viewport]');
    act(() => {
      fireEvent.wheel(viewport);
      viewport.scrollTop = 1200;
    });
    expect(viewport.scrollTop).toBe(1200);
  });
});

describe('MasterDetailList on a phone', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }),
    });
  });

  function Phone({ onPick = () => {} }) {
    const items = useMemo(() => makeEvents(5), []);
    const ids = useMemo(() => items.map((item) => item.id), [items]);
    const selection = useListSelection(ids);
    return (
      <MemoryRouter>
        <MasterDetailList
          title="Events"
          items={items}
          activeId="event-1"
          onPick={onPick}
          renderRow={renderRow}
          detail={<div>detail pane</div>}
          selection={selection}
          bulkBar={<SelectionBar selection={selection} />}
        />
      </MemoryRouter>
    );
  }
  const SelectionBar = ({ selection, onDone }) => <button type="button" onClick={onDone}>{`done with ${selection.count}`}</button>;

  it('shows the list, then the record in its place, and a way back', () => {
    const onPick = vi.fn();
    const { container } = renderList(<Phone onPick={onPick} />);
    expect(screen.queryByText('detail pane')).toBe(null);
    act(() => { fireEvent.click(screen.getByText('Event 3')); });
    expect(onPick).toHaveBeenCalledWith('event-3');
    expect(screen.getByText('detail pane')).toBeTruthy();
    expect(renderedRows(container)).toHaveLength(0);
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Events' })); });
    expect(renderedRows(container)).toHaveLength(5);
  });

  it('has no checkboxes until selecting is turned on, and then a tap selects', () => {
    const { container } = renderList(<Phone />);
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'lists.more' })); });
    act(() => { fireEvent.click(screen.getByRole('menuitem', { name: 'lists.selectMode' })); });
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(5);
    act(() => { fireEvent.click(screen.getByText('Event 3')); });
    expect(screen.queryByText('detail pane')).toBe(null);
    act(() => { fireEvent.click(screen.getByText('done with 1')); });
    expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    expect(screen.queryByText(/done with/)).toBe(null);
  });
});
