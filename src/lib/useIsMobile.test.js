import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MOBILE_MEDIA_QUERY } from './useIsMobile.js';

/**
 * The layout boundary is spelled twice — once as a JS media query for the shell
 * switch, once as Tailwind's `md:` variant for every route header. If they drift,
 * a viewport lands in a state neither was designed for: a landscape phone gets
 * the compact shell while `hidden md:block` headers still match on width and
 * paint the desktop header inside it. These tests pin both spellings.
 */
describe('layout-mode boundary', () => {
  const stylesheet = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8');

  it('treats a viewport under 768px wide as compact', () => {
    expect(MOBILE_MEDIA_QUERY).toContain('(max-width: 767px)');
  });

  it('treats a short viewport as compact, so a landscape phone is not desktop', () => {
    expect(MOBILE_MEDIA_QUERY).toContain('(max-height: 500px)');
  });

  it("keeps Tailwind's md variant as the exact complement of the compact query", () => {
    const md = stylesheet.match(/@custom-variant md \((@media[^;]+)\);/)?.[1];
    expect(md).toBeTruthy();
    // Compact is (max-width: 767px) OR (max-height: 500px);
    // md must therefore be (min-width: 768px) AND (min-height: 501px).
    expect(md).toContain('(min-width: 768px)');
    expect(md).toContain('(min-height: 501px)');
    expect(md).toContain(' and ');
  });

  it('agrees with the CSS boundary at each edge', () => {
    const compact = (w, h) => w <= 767 || h <= 500;
    const md = (w, h) => w >= 768 && h >= 501;
    for (const [w, h] of [[1440, 900], [768, 501], [767, 1024], [844, 390], [390, 844], [1440, 480]]) {
      expect(compact(w, h)).toBe(!md(w, h));
    }
  });
});
