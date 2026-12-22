// @vitest-environment jsdom
/** The settings sections, the addresses they are reached by, and the tabs they replaced. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import Settings from './Settings.jsx';
import { SETTINGS_SECTIONS } from '../components/settings/sections.js';
import { ROUTE_MANIFEST } from './manifest.js';
import { PLAUSIBILITY_ANALYZERS } from '../lib/plausibility.js';
import en from '../locales/en.json';

const phone = vi.hoisted(() => ({ on: false }));
vi.mock('../lib/useIsMobile.js', () => ({ useIsMobile: () => phone.on }));
vi.mock('../contexts/LocalizationContext.jsx', () => ({ useTranslation: () => ({ t: (key) => key }) }));
vi.mock('../components/settings/SettingsContext.jsx', () => ({
  SettingsProvider: ({ children }) => children,
  useSettings: () => ({ prefs: {}, mapPrefs: {} }),
}));

const open = (url) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes>
      <Route path="/settings" element={<Settings />}>
        <Route path=":section" element={<p>section page</p>} />
      </Route>
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => { phone.on = false; });
afterEach(cleanup);

describe('settings', () => {
  it('opens the first section beside the list on a wide screen', () => {
    open('/settings');
    expect(screen.getByText('section page')).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(SETTINGS_SECTIONS.length);
  });

  it('is a list on a phone, and a section leads back to it', () => {
    phone.on = true;
    open('/settings');
    expect(screen.queryByText('section page')).toBeNull();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href')))
      .toEqual(SETTINGS_SECTIONS.map(({ path }) => `/settings/${path}`));
    cleanup();
    open('/settings/general');
    expect(screen.getByText('section page')).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('/settings');
  });

  it('has a page for every section, and sends each old tab to one of them', () => {
    const { children } = ROUTE_MANIFEST.find((route) => route.path === 'settings');
    const sections = SETTINGS_SECTIONS.map(({ path }) => path);
    expect(children.filter((child) => child.loader).map((child) => child.path)).toEqual(sections);
    for (const child of children.filter((item) => item.alias)) {
      expect(sections).toContain(child.alias.replace('/settings/', ''));
    }
  });

  it('names every section and every data check', () => {
    for (const { path } of SETTINGS_SECTIONS) expect(en.settingsPage.sections[path]).toMatchObject({ name: expect.any(String), about: expect.any(String) });
    for (const { id, threshold } of PLAUSIBILITY_ANALYZERS) {
      expect(en.settingsPage.checks.rules[id], id).toBeTruthy();
      if (threshold) expect(en.settingsPage.checks.limits[threshold], threshold).toBeTruthy();
    }
  });
});
