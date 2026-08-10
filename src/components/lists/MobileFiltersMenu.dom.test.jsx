// @vitest-environment jsdom
/**
 * DOM tests for the phone's list-filters overflow menu.
 *
 * The point of the component is that a list route spends one button of chrome
 * on its controls instead of three or four stacked rows, so what is worth
 * pinning down is the contract that makes that button usable: it names itself,
 * it says it opens a dialog, the dialog can be dismissed the two ways a phone
 * user will try, and the controls inside it share one left edge (jsdom has no
 * layout engine, so that last one is asserted as the class contract).
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MobileFiltersMenu } from './MobileFiltersMenu.jsx';

// The real provider reads stored preferences out of Dexie, which keeps
// resolving after a synchronous test has torn its environment down. This
// component only needs `t`, and a missing key resolves to the caller's
// defaultValue — which is exactly how the untranslated "Filters" label
// reaches the screen today.
vi.mock('../../contexts/LocalizationContext.jsx', () => ({
  useTranslation: () => ({
    t: (key, params = {}) => (params.defaultValue ?? key),
  }),
}));

function renderMenu(props = {}) {
  return render(
    <MobileFiltersMenu {...props}>
      <label className="flex items-center gap-2">
        <span>Smart filter</span>
        <select aria-label="Smart filter"><option>All records</option></select>
      </label>
    </MobileFiltersMenu>,
  );
}

describe('MobileFiltersMenu', () => {
  afterEach(() => cleanup());

  it('is a named button that advertises the dialog it opens', () => {
    renderMenu();
    const trigger = screen.getByRole('button', { name: 'Filters' });
    expect(trigger.getAttribute('aria-haspopup')).toBe('dialog');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('dialog')).toBe(null);

    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const panel = screen.getByRole('dialog', { name: 'Filters' });
    expect(trigger.getAttribute('aria-controls')).toBe(panel.id);
    expect(screen.getByLabelText('Smart filter')).toBeTruthy();
  });

  it('takes a route-specific label', () => {
    renderMenu({ label: 'Place filters' });
    fireEvent.click(screen.getByRole('button', { name: 'Place filters' }));
    expect(screen.getByRole('dialog', { name: 'Place filters' })).toBeTruthy();
  });

  it('moves focus into the panel and hands it back on Escape', () => {
    renderMenu();
    const trigger = screen.getByRole('button', { name: 'Filters' });
    fireEvent.click(trigger);
    expect(document.activeElement).toBe(screen.getByRole('dialog'));

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBe(null);
    expect(document.activeElement).toBe(trigger);
  });

  it('closes on a press outside and stays open on a press inside', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    // The panel is portaled to <body>, so a press inside it also reaches the
    // document listener — AnchoredPopover stops it, which is what keeps the
    // menu open while a control inside is being used.
    fireEvent.mouseDown(screen.getByLabelText('Smart filter'));
    expect(screen.queryByRole('dialog')).not.toBe(null);

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog')).toBe(null);
  });

  it('stacks each caption above its own control so the column has one left edge', () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const stack = screen.getByLabelText('Smart filter').closest('label').parentElement;
    // The controls put their caption beside the control; in this narrow column
    // that left every one of them starting at a different x.
    expect(stack.className).toContain('[&>label]:flex-col');
    expect(stack.className).toContain('[&>label]:items-stretch');
  });

  it('keeps the action buttons out of the control stack', () => {
    render(
      <MobileFiltersMenu actions={<button type="button">Export</button>}>
        <label><span>Group by</span><select aria-label="Group by" /></label>
      </MobileFiltersMenu>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    const exportButton = screen.getByRole('button', { name: 'Export' });
    expect(exportButton.closest('label')).toBe(null);
    expect(screen.getByLabelText('Group by').closest('label').parentElement)
      .not.toBe(exportButton.parentElement);
  });
});
