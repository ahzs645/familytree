/** What the interface asks of the browser. Mirrors `system.ts`. */
export const keyboardBehavior = undefined;

export const downloadsAreRestricted = true;

export function setSystemDirection(_rtl: boolean) {}

export function setSystemTheme(_theme: 'system' | 'light' | 'dark') {}

/** React Native for Web resolves `start` and `end` from this attribute, not from the style. */
export const rootProps = (rtl: boolean): object => ({ dir: rtl ? 'rtl' : 'ltr' });

export const keyboardPress = (press: () => void): object => ({
  tabIndex: 0,
  onKeyDown: (event: { key: string; preventDefault: () => void; stopPropagation: () => void }) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    press();
  },
});

export const dragSurface: object = { touchAction: 'none', userSelect: 'none', cursor: 'grab' };
