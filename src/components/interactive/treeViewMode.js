export const TREE_VIEW_MODE_STORAGE_KEY = 'cloudtreeweb:interactive-tree-view-mode';
export const TREE_VIEW_MODE_STORAGE_VERSION = 2;

/** The views offered first; the others are under "More views". */
export const PRIMARY_VIEW_MODES = ['three', 'family', 'flat'];
export const MORE_VIEW_MODES = ['sun', 'canvas', 'details'];
export const TREE_VIEW_MODES = [...PRIMARY_VIEW_MODES, ...MORE_VIEW_MODES];

/** Views drawn from the family graph, which have a number of generations. */
export const GRAPH_VIEW_MODES = ['three', 'flat', 'canvas'];

export function normalizeTreeViewMode(value, fallback = 'three') {
  return TREE_VIEW_MODES.includes(value) ? value : fallback;
}

export function readInitialTreeViewMode(searchParams) {
  const requested = normalizeTreeViewMode(searchParams?.get?.('view'), null);
  if (requested) return requested;
  if (typeof window === 'undefined') return 'three';
  try {
    const parsed = JSON.parse(window.localStorage.getItem(TREE_VIEW_MODE_STORAGE_KEY) || 'null');
    if (parsed?.version !== TREE_VIEW_MODE_STORAGE_VERSION) return 'three';
    return normalizeTreeViewMode(parsed.viewMode);
  } catch {
    return 'three';
  }
}

export function persistTreeViewMode(viewMode) {
  if (typeof window === 'undefined') return;
  const normalized = normalizeTreeViewMode(viewMode, null);
  if (!normalized) return;
  try {
    window.localStorage.setItem(TREE_VIEW_MODE_STORAGE_KEY, JSON.stringify({
      version: TREE_VIEW_MODE_STORAGE_VERSION,
      viewMode: normalized,
    }));
  } catch {
    // Persisting view preference is optional.
  }
}
