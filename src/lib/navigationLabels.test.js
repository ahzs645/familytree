import { describe, expect, it } from 'vitest';
import { functionLabelKey, routeFallbackLabel, routeLabelKey } from './navigationLabels.js';
import { APP_FUNCTIONS } from './functionCatalog.js';
import { NAV_GROUPS, NAV_PINNED } from './navigationConfig.js';
import { translate } from './translate.js';

/** The shell's page-name resolution (see usePageTitle in AppShell.jsx). */
function pageTitle(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  const key = routeLabelKey(path) || routeLabelKey(`/${path.split('/')[1] || ''}`);
  const fallback = routeFallbackLabel(path);
  return key ? translate(key, { defaultValue: fallback }) : fallback;
}

const navLinks = [...NAV_PINNED, ...NAV_GROUPS.flatMap((group) => group.links)];

describe('page names', () => {
  it('names the record editors and the wizard instead of showing their slug', () => {
    expect(pageTitle('/person/p1')).toBe('Person');
    expect(pageTitle('/person/new')).toBe('New Person');
    expect(pageTitle('/family/f1')).toBe('Family');
    expect(pageTitle('/welcome')).toBe('Welcome');
  });

  it('keeps the labelled routes on their catalog names', () => {
    expect(pageTitle('/')).toBe('Home');
    expect(pageTitle('/persons')).toBe('Persons');
    expect(pageTitle('/views/family-quiz')).toBe('Family Quiz');
    // Sub-routes are named by their section unless the exact path is listed.
    expect(pageTitle('/settings/edit-controllers')).toBe('Settings');
  });

  it('title-cases the slug of an unlabelled route rather than printing a URL', () => {
    expect(pageTitle('/some-future-route')).toBe('Some Future Route');
    expect(pageTitle('/some-future-route/42')).toBe('Some Future Route');
  });
});

describe('routeLabelKey', () => {
  it('never hands back a key the catalog cannot resolve', () => {
    const routes = [...navLinks.map((link) => link.to), ...APP_FUNCTIONS.map((fn) => fn.to)];
    for (const route of routes) {
      const key = routeLabelKey(route);
      if (key) expect(translate(key)).not.toBe(key);
    }
  });

  it('leaves nav and palette labels readable', () => {
    // Both call sites resolve `routeLabelKey(to) || own label`, so neither may
    // end up rendering a raw "nav.*" key.
    for (const link of navLinks) {
      expect(translate(routeLabelKey(link.to) || link.label, { defaultValue: link.label })).not.toMatch(/^nav\./);
    }
    for (const fn of APP_FUNCTIONS) {
      expect(translate(routeLabelKey(fn.to) || fn.label)).not.toMatch(/^nav\./);
    }
  });

  // The palette lists destinations as actions, so it resolves through
  // `functionLabelKey`. `/person/new` is the one route whose action label
  // ("Add Person") differs from its page name ("New Person"); reading the
  // page-title key here would put the wrong words in the palette.
  it('keeps the command palette entry for /person/new on its catalog label', () => {
    const addPerson = APP_FUNCTIONS.find((fn) => fn.to === '/person/new');
    expect(translate(functionLabelKey(addPerson.to) || addPerson.label)).toBe('Add Person');
    expect(pageTitle('/person/new')).toBe('New Person');
  });
});
