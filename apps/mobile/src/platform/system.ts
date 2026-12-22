/** What the interface asks of iOS and Android themselves. */
import { Appearance, I18nManager, Platform } from 'react-native';

/** How the page makes room for the on-screen keyboard. Android resizes the window itself. */
export const keyboardBehavior = Platform.OS === 'ios' ? 'padding' as const : undefined;

/** Browsers may only download from sites that allow it. */
export const downloadsAreRestricted = false;

/**
 * The interface mirrors at once through styles. This makes the parts drawn by
 * the system (text selection menus, native transitions) follow at next launch.
 */
export function setSystemDirection(rtl: boolean) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(rtl);
}

export function setSystemTheme(theme: 'system' | 'light' | 'dark') {
  Appearance.setColorScheme(theme === 'system' ? 'unspecified' : theme);
}

/** Extra props for the root view. */
export const rootProps = (_rtl: boolean): object => ({});

/** Extra props that let a view be focused and pressed from a keyboard. */
export const keyboardPress = (_press: () => void): object => ({});

/** Extra style of a surface that handles every drag itself. */
export const dragSurface: object = {};
