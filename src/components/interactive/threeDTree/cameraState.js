/** Remembers where the 3D tree was looked at from, per person and viewpoint. */
import { CAMERA_STATE_STORAGE_KEY, CAMERA_STATE_VERSION } from './constants.js';

export function readCamera({ activeId, mode }) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(CAMERA_STATE_STORAGE_KEY) || 'null');
    if (saved?.version !== CAMERA_STATE_VERSION || saved.activeId !== activeId || saved.mode !== mode) return null;
    // A window of another shape frames the tree anew.
    if (saved.wide !== isWide()) return null;
    return ['x', 'y', 'zoom', 'height', 'turn'].every((key) => Number.isFinite(saved.state?.[key])) ? saved.state : null;
  } catch {
    return null;
  }
}

export function persistCamera({ activeId, mode, state }) {
  try {
    window.localStorage.setItem(CAMERA_STATE_STORAGE_KEY, JSON.stringify({ version: CAMERA_STATE_VERSION, activeId, mode, wide: isWide(), state }));
  } catch {
    // Remembering the view is optional.
  }
}

const isWide = () => window.innerWidth >= window.innerHeight;
