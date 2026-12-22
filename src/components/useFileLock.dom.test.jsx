// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LocalizationProvider } from '../contexts/LocalizationContext.jsx';
import { useFileLock } from './useFileLock.jsx';

afterEach(cleanup);

function setup() {
  const onSave = vi.fn();
  function Page() {
    const lock = useFileLock();
    return <>{lock.field}<button type="button" onClick={() => { if (lock.check()) onSave(lock.password); }}>Save</button></>;
  }
  render(<LocalizationProvider><Page /></LocalizationProvider>);
  return onSave;
}

it('saves without a password while the switch is off', () => {
  const onSave = setup();
  fireEvent.click(screen.getByText('Save'));
  expect(onSave).toHaveBeenCalledWith('');
});

it('refuses a short password and says so, then passes a good one on', () => {
  const onSave = setup();
  fireEvent.click(screen.getByLabelText('Lock with a password'));
  expect(screen.getByText(/cannot be recovered/)).toBeTruthy();
  const field = screen.getByLabelText(/^Password/);
  fireEvent.change(field, { target: { value: 'short' } });
  fireEvent.click(screen.getByText('Save'));
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByRole('alert').textContent).toBe('Use at least 8 characters.');
  fireEvent.change(field, { target: { value: 'olive press 7' } });
  fireEvent.click(screen.getByText('Save'));
  expect(onSave).toHaveBeenCalledWith('olive press 7');
});
