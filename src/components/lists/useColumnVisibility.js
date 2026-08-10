import { useCallback, useEffect, useMemo, useState } from 'react';

/**
 * useColumnVisibility — per-list column visibility, with the user's explicit
 * choices persisted in localStorage (`list:columns:v2:<listId>`).
 *
 * columns: [{ key, label, alwaysVisible?, defaultVisible? }] — alwaysVisible
 * columns can't be hidden (usually the name/title column).
 *
 * Only OVERRIDES are stored, not the whole map. The previous version wrote the
 * full computed map in a mount effect, which made a first visit indistinguish-
 * able from a deliberate choice: from the second visit on, the stored map
 * shadowed `defaultVisible` forever, so changing a column's default had no
 * effect on anyone who had already opened the list. Storing only what the user
 * actually toggled keeps defaults live — which matters, because at least one
 * default is now derived per tree rather than fixed (the Arabic patrilineal
 * name column in the Persons list).
 *
 * The key is versioned because the old full-map entries are ambiguous — there
 * is no way to tell "the user turned this on" from "the old code saved the
 * default" — so v1 state is dropped rather than misread.
 */
const LEGACY_PREFIX = 'list:columns:';
const STORAGE_PREFIX = 'list:columns:v2:';

export function useColumnVisibility(listId, columns, defaults) {
  const storageKey = `${STORAGE_PREFIX}${listId}`;

  const [overrides, setOverrides] = useState(() => readOverrides(storageKey, `${LEGACY_PREFIX}${listId}`));

  const defaultMap = useMemo(
    () => ({ ...columnsToDefaultMap(columns), ...(defaults || {}) }),
    [columns, defaults],
  );

  useEffect(() => {
    if (typeof localStorage === 'undefined') return;
    try {
      if (Object.keys(overrides).length === 0) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify(overrides));
    } catch { /* private mode */ }
  }, [storageKey, overrides]);

  const isVisible = useCallback((key) => {
    const col = columns.find((c) => c.key === key);
    if (col?.alwaysVisible) return true;
    if (Object.prototype.hasOwnProperty.call(overrides, key)) return overrides[key] !== false;
    return defaultMap[key] !== false;
  }, [columns, overrides, defaultMap]);

  const toggle = useCallback((key) => {
    const col = columns.find((c) => c.key === key);
    if (col?.alwaysVisible) return;
    setOverrides((prev) => {
      const current = Object.prototype.hasOwnProperty.call(prev, key)
        ? prev[key] !== false
        : defaultMap[key] !== false;
      const next = { ...prev, [key]: !current };
      // Back at the default? Drop the override so the column follows the
      // default again if it later changes.
      if (next[key] === (defaultMap[key] !== false)) delete next[key];
      return next;
    });
  }, [columns, defaultMap]);

  const resetToDefaults = useCallback(() => setOverrides({}), []);

  const visibleColumns = useMemo(() => columns.filter((c) => isVisible(c.key)), [columns, isVisible]);

  return { isVisible, toggle, resetToDefaults, visibleColumns };
}

function readOverrides(storageKey, legacyKey) {
  if (typeof localStorage === 'undefined') return {};
  try {
    localStorage.removeItem(legacyKey);
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function columnsToDefaultMap(columns) {
  const out = {};
  for (const col of columns) out[col.key] = col.defaultVisible !== false;
  return out;
}
