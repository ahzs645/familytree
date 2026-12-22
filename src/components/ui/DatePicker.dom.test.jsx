// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DatePicker } from './DatePicker.jsx';

afterEach(cleanup);

describe('DatePicker', () => {
  it('portals its calendar outside overflow-clipped editor panes', () => {
    render(
      <div data-testid="editor-scrollport" style={{ width: 220, height: 80, overflow: 'hidden' }}>
        <DatePicker value="" onChange={() => {}} ariaLabel="Birth date" />
      </div>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Birth date' }));
    const calendar = screen.getByRole('dialog', { name: 'Choose date' });
    expect(document.body.contains(calendar)).toBe(true);
    expect(screen.getByTestId('editor-scrollport').contains(calendar)).toBe(false);
    expect(calendar.className).toContain('fixed');
  });

  function Controlled({ initial = '' }) {
    const [value, setValue] = React.useState(initial);
    return (
      <>
        <DatePicker value={value} onChange={setValue} ariaLabel="Birth date" />
        <output>{value}</output>
      </>
    );
  }
  const stored = () => screen.getByRole('status').textContent;
  const openPicker = () => fireEvent.click(screen.getByRole('button', { name: 'Birth date' }));

  it('stores a day picked in the Hijri calendar as a Hijri date', () => {
    render(<Controlled initial="1961-02-27" />);
    openPicker();
    fireEvent.click(screen.getByRole('button', { name: 'Hijri' }));
    expect(screen.getByRole('button', { name: 'Month' }).textContent).toContain('Shaban');
    expect(screen.getByRole('textbox', { name: 'Year' }).value).toBe('1380');
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    fireEvent.click(screen.getByRole('button', { name: '12' }));
    expect(stored()).toBe('12 Ramadan 1380 AH');
    expect(screen.getByRole('button', { name: 'Birth date' }).textContent).toBe('12 Ramadan 1380 AH (≈ Feb 27, 1961)');
  });

  it('opens in the calendar the date was recorded in', () => {
    render(<Controlled initial="رمضان ١٣٨٠" />);
    openPicker();
    expect(screen.getByRole('button', { name: 'Hijri' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Whole year' }));
    expect(stored()).toBe('1380 AH');
  });

  it('keeps Gregorian picks as ISO text, and takes whole months and years', () => {
    render(<Controlled initial="1961-02-27" />);
    openPicker();
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(stored()).toBe('1961-02-03');
    openPicker();
    fireEvent.change(screen.getByRole('textbox', { name: 'Year' }), { target: { value: '١٨٩٠' } });
    fireEvent.click(screen.getByRole('button', { name: 'Whole month' }));
    expect(stored()).toBe('1890-02');
    openPicker();
    fireEvent.click(screen.getByRole('button', { name: 'Whole year' }));
    expect(stored()).toBe('1890');
  });

  it('lets a date with spaces be typed', () => {
    render(<Controlled />);
    openPicker();
    const input = screen.getByRole('textbox', { name: 'Type a date' });
    fireEvent.change(input, { target: { value: '12 ' } });
    expect(input.value).toBe('12 ');
    fireEvent.change(input, { target: { value: '12 رمضان 1380' } });
    expect(stored()).toBe('12 رمضان 1380');
    expect(screen.getByText('Reads as 12 Ramadan 1380 AH (≈ Feb 27, 1961)')).toBeTruthy();
  });

  it('offers a Hijri reading of a bare year without applying it', () => {
    render(<Controlled initial="1380" />);
    openPicker();
    expect(stored()).toBe('1380');
    fireEvent.click(screen.getByRole('button', { name: 'Is this a Hijri date? Change to 1380 AH (1960–1961)' }));
    expect(stored()).toBe('1380 AH');
    expect(screen.queryByRole('button', { name: /Is this a Hijri date/ })).toBeNull();
  });

  it('switches between the two ends of a range', () => {
    render(<Controlled initial="BET 1950 AND 1955" />);
    openPicker();
    fireEvent.click(screen.getByRole('button', { name: '1955' }));
    expect(screen.getByRole('textbox', { name: 'Year' }).value).toBe('1955');
    fireEvent.click(screen.getByRole('button', { name: 'Hijri' }));
    fireEvent.click(screen.getByRole('button', { name: 'Whole year' }));
    expect(stored()).toBe('BET 1950 AND 1374 AH');
  });
});
