/** The app's own typefaces, by the names a Word file and a PDF know them by. */
export const LATIN_FAMILY = 'IBM Plex Sans';
export const ARABIC_FAMILY = 'IBM Plex Sans Arabic';

export function documentFontFor(locale = '') {
  return /^(ar|fa|ur|ckb)\b/.test(locale) ? ARABIC_FAMILY : LATIN_FAMILY;
}
