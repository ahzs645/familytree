// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';

const localization = { locale: 'en', direction: 'ltr' };
vi.mock('../../contexts/LocalizationContext.jsx', () => ({
  useTranslation: () => ({ t: (key) => key, localization }),
}));
vi.mock('../../contexts/ThemeContext.jsx', () => ({ useTheme: () => ({ theme: 'light' }) }));

const mounts = vi.hoisted(() => []);
vi.mock('../interactive/threeDTree/webHost.js', () => ({
  loadImage: vi.fn(), measureText: vi.fn(), paint: vi.fn(),
  mountTree: (_container, create, onGraphics) => {
    const mount = { create, onGraphics, tree: { update: vi.fn(), zoomBy: vi.fn(), fit: vi.fn() }, unmount: vi.fn() };
    create({});
    mounts.push(mount);
    return mount;
  },
}));
const hosts = vi.hoisted(() => []);
vi.mock('../../lib/tree3d/virtual/index.js', () => ({
  COLORINGS: [], SYMBOLS: [], createBlur: vi.fn(), createVirtualTree: (host) => { hosts.push(host); },
}));

const { VirtualTree3D } = await import('./VirtualTree3D.jsx');

const data = { nodes: [{ id: 'p1' }, { id: 'p2' }], connections: [] };
const view = (props) => <VirtualTree3D {...props} />;

describe('VirtualTree3D', () => {
  beforeEach(() => { mounts.length = 0; hosts.length = 0; });
  afterEach(cleanup);

  it('keeps its people when the page around it draws again', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender, unmount } = render(view({ virtualTreeData: null, onPick: first }));
    rerender(view({ virtualTreeData: data, onPick: first }));
    rerender(view({ virtualTreeData: data, onPick: second }));

    expect(mounts).toHaveLength(1);
    expect(mounts[0].tree.update).toHaveBeenCalledTimes(1);
    expect(mounts[0].tree.update.mock.calls[0][0].nodes).toHaveLength(2);
    hosts[0].on.select('p1');
    hosts[0].on.select(null);
    expect(first).not.toHaveBeenCalled();
    expect(second.mock.calls).toEqual([['p1']]);
    unmount();
    expect(mounts[0].unmount).toHaveBeenCalled();
  });

  it('says so when the graphics are missing or lost', () => {
    render(view({ virtualTreeData: data }));
    act(() => mounts[0].onGraphics('lost'));
    expect(screen.getByRole('alert').textContent).toBe('chartText.graphicsLost');
    act(() => mounts[0].onGraphics('missing'));
    expect(screen.getByRole('alert').textContent).toBe('chartText.graphicsMissing');
    act(() => mounts[0].onGraphics('ready'));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
