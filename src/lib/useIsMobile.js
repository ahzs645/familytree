import { useEffect, useState } from 'react';

/**
 * Layout-mode boundary: the compact overlay shell, or the desktop drawer.
 *
 * The desktop layout needs BOTH dimensions, which is why this is not a width
 * query. It used to be `(max-width: 767px)` alone, and a phone held sideways is
 * 844x390 — wide enough to qualify as desktop, 390px tall to spend on a shell
 * that assumes it has room. Measured on /persons at 844x390 with the reference
 * tree loaded: the first of 836 rows started at y=486 in a 390px viewport, so
 * the list rendered zero rows. The route header alone was taller than the
 * screen.
 *
 * `MOBILE_MEDIA_QUERY` and Tailwind's `md:` screen (see tailwind.config.js) are
 * two spellings of one boundary and MUST stay in step. If only this one moved,
 * a landscape phone would get the compact shell from JS while every
 * `hidden md:block` route header still matched on width and painted the desktop
 * header inside it.
 *
 * The height half is deliberately not qualified by width, so a desktop window
 * shorter than 500px also gets the compact shell. That is a real behaviour
 * change for anyone who squashes a browser window, and it is the better
 * outcome: measured at 1440x480, the compact shell puts the first row at
 * y=211 against the desktop shell's y=323. Scoping it to narrow viewports
 * would need `or` inside a media query, which is Media Queries Level 4 and not
 * safe on older Safari.
 *
 * NOTE: this is distinct from the `sm:` (640px) breakpoint used for form-grid
 * stacking — do not conflate them.
 */
export const MOBILE_MEDIA_QUERY = '(max-width: 767px), (max-height: 500px)';

export function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
  });
  useEffect(() => {
    const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
    const update = () => setIsMobile(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);
  return isMobile;
}

export default useIsMobile;
