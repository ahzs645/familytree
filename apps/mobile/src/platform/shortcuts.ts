/**
 * Keyboard shortcuts. Phones and tablets have none; a macOS or Windows target
 * adds its own version of this file next to `shortcuts.web.ts`.
 *
 * Keys are named as in the browser ('Escape', 'Enter', '+'), with 'Mod+' in
 * front for Command or Control. 'Enter' only counts in a single-line field.
 */
export type Shortcuts = Record<string, () => void>;

/** `modal` keeps shortcuts of the page underneath from firing. */
export function useShortcuts(_keys: Shortcuts, _options: { enabled?: boolean; modal?: boolean } = {}) {}
