// @vitest-environment jsdom
/**
 * Retired route spellings still resolve — with their query string and hash.
 *
 * Each of these six paths used to be a second `loader` in routes/manifest.js
 * for a component the canonical path already loaded, so one screen answered two
 * URLs as two independent instances. The duplicate loader is gone and the old
 * URL redirects; the regression to guard is the redirect *mechanism*, because
 * the manifest's `alias` shortcut renders a bare `<Navigate to="…">` that
 * silently drops everything after the path. `/family-search` cannot survive
 * that — FamilySearch.jsx reads `?pane=` and the `?code=`/`?state=` OAuth
 * callback out of the query — and any of these URLs may have been bookmarked or
 * shared with search params or a fragment.
 *
 * navigationConfig.test.js checks the pure `retiredPathTarget` mapping against
 * the manifest; this file drives the component through a real router so the
 * assertion covers what a visitor's browser actually ends up at.
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import RetiredPath, { RETIRED_PATHS, retiredPathTarget } from './RetiredPaths.jsx';

/** Reports wherever the router settled, query string and fragment included. */
function Landing() {
  const { pathname, search, hash } = useLocation();
  return <div data-testid="landed">{`${pathname}${search}${hash}`}</div>;
}

// Reads this render's own container — RTL's screen queries are bound to
// document.body, so a test that visits two URLs would find both landings.
function visit(url) {
  const { container } = render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        {RETIRED_PATHS.map((path) => (
          <Route key={path} path={path} element={<RetiredPath />} />
        ))}
        <Route path="*" element={<Landing />} />
      </Routes>
    </MemoryRouter>,
  );
  return container.querySelector('[data-testid="landed"]')?.textContent;
}

afterEach(cleanup);

describe('retired route spellings', () => {
  it.each(RETIRED_PATHS)('%s redirects to its canonical screen', (path) => {
    const landed = visit(path);
    expect(landed).toBe(retiredPathTarget(path));
    expect(landed).not.toBe(path);
  });

  it.each(RETIRED_PATHS)('%s arrives with its query string and hash intact', (path) => {
    expect(visit(`${path}?a=1&b=2#frag`)).toBe(`${retiredPathTarget(path)}?a=1&b=2#frag`);
  });

  it('keeps a FamilySearch deep link and its OAuth callback whole', () => {
    expect(visit('/family-search?pane=statistics')).toBe('/familysearch?pane=statistics');
    expect(visit('/family-search?code=abc123&state=xyz')).toBe('/familysearch?code=abc123&state=xyz');
  });

  it('preserves a row anchor on a list deep link', () => {
    expect(visit('/marriage-list?scope=fam1#row-7')).toBe('/marriages?scope=fam1#row-7');
  });
});
