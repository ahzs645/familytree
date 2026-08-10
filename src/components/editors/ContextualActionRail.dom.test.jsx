// @vitest-environment jsdom
/**
 * The rail's job is the record in front of you, not a second copy of the app's
 * navigation. These assertions pin the tiering: record actions are visible,
 * record-scoped views sit under a heading that says they are scoped, and the
 * chart/report variants — twenty-odd permanently-expanded links before — live
 * behind one closed disclosure.
 */
import 'fake-indexeddb/auto';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LocalizationProvider } from '../../contexts/LocalizationContext.jsx';
import { ContextualActionRail, DuplicateRecordAction } from './ContextualActionRail.jsx';

function renderRail(props) {
  const { container } = render(
    <MemoryRouter>
      <LocalizationProvider>
        <ContextualActionRail {...props} />
      </LocalizationProvider>
    </MemoryRouter>,
  );
  // The same content renders twice — the desktop aside and the phone
  // disclosure. Scope to the aside so counts mean one rail, not two.
  return within(container.querySelector('aside'));
}

describe('ContextualActionRail', () => {
  afterEach(() => cleanup());

  it('leads with the actions that are about this record', () => {
    const rail = renderRail({ personId: 'p1', recordType: 'Person', recordId: 'p1' });
    const buttons = [...rail.queryAllByRole('button')];
    expect(buttons[0].textContent).toBe('Find Duplicates for This Record');
    expect(buttons.slice(0, 3).map((b) => b.textContent)).toEqual([
      'Find Duplicates for This Record',
      'Plausibility',
      'Web Search',
    ]);
  });

  it('labels the views that open focused on this record', () => {
    const rail = renderRail({ personId: 'p1', recordType: 'Person', recordId: 'p1' });
    const heading = rail.getByText('Open This Record In');
    const scoped = [...heading.parentElement.querySelectorAll('button')];
    expect(scoped.map((b) => b.textContent)).toEqual(['Interactive Tree', 'Timeline', 'Map']);
  });

  it('keeps chart and report variants behind one closed overflow', () => {
    const rail = renderRail({ personId: 'p1', recordType: 'Person', recordId: 'p1' });
    const details = rail.getByText('More charts & reports').closest('details');
    expect(details.open).toBe(false);
    // Still reachable — cut from the permanent column, not from the app.
    expect(within(details).getByText('Fan Chart')).toBeTruthy();
    expect(within(details).getByText('Person Report')).toBeTruthy();
    // Nothing outside the overflow duplicates them.
    const alwaysVisible = [...rail.queryAllByRole('button')]
      .filter((button) => !details.contains(button))
      .map((button) => button.textContent);
    expect(alwaysVisible).toHaveLength(6);
  });

  it('navigates through onNavigate so unsaved-change guards still run', () => {
    const onNavigate = vi.fn();
    const rail = renderRail({ personId: 'p1', recordType: 'Person', recordId: 'p1', onNavigate });
    fireEvent.click(rail.getByText('Find Duplicates for This Record'));
    expect(onNavigate).toHaveBeenCalledWith('/duplicates?kind=Person&recordId=p1&auto=1');
  });

  it('renders nothing rather than an empty titled card when there is no record', () => {
    const { container } = render(
      <MemoryRouter>
        <LocalizationProvider>
          <ContextualActionRail />
        </LocalizationProvider>
      </MemoryRouter>,
    );
    expect(container.querySelector('aside')).toBeNull();
  });
});

describe('DuplicateRecordAction', () => {
  afterEach(() => cleanup());

  it('keeps the props Places and Sources pass', () => {
    const onNavigate = vi.fn();
    const { container } = render(
      <MemoryRouter>
        <LocalizationProvider>
          <DuplicateRecordAction recordType="Place" recordId="place-1" onNavigate={onNavigate} />
        </LocalizationProvider>
      </MemoryRouter>,
    );
    const button = within(container).getByRole('button');
    expect(button.textContent).toBe('Find Duplicates for This Record');
    fireEvent.click(button);
    expect(onNavigate).toHaveBeenCalledWith('/duplicates?kind=Place&recordId=place-1&auto=1');
  });

  it('renders nothing without a record id', () => {
    const { container } = render(
      <MemoryRouter>
        <LocalizationProvider>
          <DuplicateRecordAction recordType="Source" recordId="" />
        </LocalizationProvider>
      </MemoryRouter>,
    );
    expect(container.querySelector('button')).toBeNull();
  });
});
