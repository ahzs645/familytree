// @vitest-environment jsdom
import React, { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useSheetBehavior } from './useSheetBehavior.js';

function Dialog({ onCancel }) {
  const ref = useRef(null);
  useSheetBehavior(ref, onCancel);
  return (
    <div ref={ref} role="dialog">
      <button type="button">First</button>
      <button type="button" aria-expanded="true">Dropdown</button>
      <button type="button">Last</button>
    </div>
  );
}

afterEach(cleanup);

describe('useSheetBehavior', () => {
  it('moves focus in, keeps Tab inside and gives focus back', () => {
    const opener = document.body.appendChild(document.createElement('button'));
    opener.focus();
    const view = render(<Dialog onCancel={() => {}} />);
    expect(document.activeElement).toBe(screen.getByText('First'));
    fireEvent.keyDown(document.activeElement, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByText('Last'));
    fireEvent.keyDown(document.activeElement, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByText('First'));
    view.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('closes on Escape, but leaves Escape to a dropdown that is open', () => {
    const onCancel = vi.fn();
    render(<Dialog onCancel={onCancel} />);
    fireEvent.keyDown(screen.getByText('Dropdown'), { key: 'Escape' });
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByText('First'), { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
