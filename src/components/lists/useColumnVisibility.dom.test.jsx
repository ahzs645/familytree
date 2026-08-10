// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useColumnVisibility } from './useColumnVisibility.js';

const COLUMNS = [
  { key: 'name', label: 'Name', alwaysVisible: true },
  { key: 'lifespan', label: 'Lifespan' },
  { key: 'lineage', label: 'Lineage', defaultVisible: false },
];

describe('useColumnVisibility', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('follows defaultVisible when the user has chosen nothing', () => {
    const { result } = renderHook(() => useColumnVisibility('t', COLUMNS));
    expect(result.current.isVisible('lifespan')).toBe(true);
    expect(result.current.isVisible('lineage')).toBe(false);
    expect(result.current.isVisible('name')).toBe(true);
  });

  it('stores nothing until the user actually toggles something', () => {
    renderHook(() => useColumnVisibility('t', COLUMNS));
    expect(localStorage.getItem('list:columns:v2:t')).toBe(null);
  });

  // The bug this hook used to have: a first visit persisted the whole computed
  // map, so a later change to a column's default never reached a returning user.
  it('lets a changed default reach a user who never chose anything', () => {
    const first = renderHook(() => useColumnVisibility('t', COLUMNS));
    expect(first.result.current.isVisible('lifespan')).toBe(true);
    cleanup();

    const changed = COLUMNS.map((c) => (c.key === 'lifespan' ? { ...c, defaultVisible: false } : c));
    const second = renderHook(() => useColumnVisibility('t', changed));
    expect(second.result.current.isVisible('lifespan')).toBe(false);
  });

  it('keeps an explicit choice across remounts', () => {
    const first = renderHook(() => useColumnVisibility('t', COLUMNS));
    act(() => first.result.current.toggle('lineage'));
    expect(first.result.current.isVisible('lineage')).toBe(true);
    cleanup();

    const second = renderHook(() => useColumnVisibility('t', COLUMNS));
    expect(second.result.current.isVisible('lineage')).toBe(true);
  });

  it('drops the override when a toggle lands back on the default', () => {
    const { result } = renderHook(() => useColumnVisibility('t', COLUMNS));
    act(() => result.current.toggle('lifespan'));
    act(() => result.current.toggle('lifespan'));
    expect(result.current.isVisible('lifespan')).toBe(true);
    expect(localStorage.getItem('list:columns:v2:t')).toBe(null);
  });

  it('ignores alwaysVisible columns', () => {
    const { result } = renderHook(() => useColumnVisibility('t', COLUMNS));
    act(() => result.current.toggle('name'));
    expect(result.current.isVisible('name')).toBe(true);
  });

  it('resets to defaults and discards overrides', () => {
    const { result } = renderHook(() => useColumnVisibility('t', COLUMNS));
    act(() => result.current.toggle('lineage'));
    act(() => result.current.resetToDefaults());
    expect(result.current.isVisible('lineage')).toBe(false);
    expect(localStorage.getItem('list:columns:v2:t')).toBe(null);
  });

  it('discards ambiguous v1 state instead of misreading it as a choice', () => {
    localStorage.setItem('list:columns:t', JSON.stringify({ lifespan: true, lineage: true }));
    const { result } = renderHook(() => useColumnVisibility('t', COLUMNS));
    expect(result.current.isVisible('lineage')).toBe(false);
    expect(localStorage.getItem('list:columns:t')).toBe(null);
  });
});
