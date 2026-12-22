import {
  CalendarDays, Map, MoonStar, Palette, Plug, Printer, ShieldCheck, SlidersHorizontal, SquareCheckBig,
} from 'lucide-react';

/**
 * The settings sections, in order. `path` is the URL under /settings and the
 * key of the section's name and description (`settingsPage.sections.*`).
 * routes/manifest.js registers a page for each and redirects the URLs of the
 * seventeen tabs these replaced.
 */
export const SETTINGS_SECTIONS = [
  { path: 'general', icon: SlidersHorizontal },
  { path: 'names-dates', icon: CalendarDays },
  { path: 'appearance', icon: Palette },
  { path: 'arabic-islamic', icon: MoonStar },
  { path: 'charts-reports', icon: Printer },
  { path: 'maps-media', icon: Map },
  { path: 'privacy-sharing', icon: ShieldCheck },
  { path: 'data-checks', icon: SquareCheckBig },
  { path: 'connections', icon: Plug },
];
