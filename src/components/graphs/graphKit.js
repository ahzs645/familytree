/**
 * graph-kit draws every data graph of the app. It is fetched when the first
 * graph is shown, never with the start of the app.
 */
import { useEffect, useMemo, useState } from 'react';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { graphSpec } from '../../lib/graphs/spec.js';
import { GRAPH_THEMES, tokenToHex } from '../../lib/graphs/theme.js';

let kit = null;
let loading = null;

export function loadGraphKit() {
  loading ||= import('@ahzs645/graph-kit/report').then(
    (module) => { kit = module; return module; },
    (error) => { loading = null; throw error; },
  );
  return loading;
}

/** `{ kit, failed }`. `kit` is null until it has arrived. */
export function useGraphKit() {
  const [state, setState] = useState({ kit, failed: false });
  useEffect(() => {
    if (state.kit) return undefined;
    let cancelled = false;
    loadGraphKit().then(
      (module) => { if (!cancelled) setState({ kit: module, failed: false }); },
      () => { if (!cancelled) setState({ kit: null, failed: true }); },
    );
    return () => { cancelled = true; };
  }, [state.kit]);
  return state;
}

/** The graph colours of the app's theme, with the accent the user has chosen. */
export function useGraphTheme() {
  const { theme } = useTheme();
  return useMemo(() => {
    const base = GRAPH_THEMES[theme] || GRAPH_THEMES.light;
    const accent = tokenToHex(getComputedStyle(document.documentElement).getPropertyValue('--primary'));
    return accent ? { ...base, colors: { ...base.colors, accent } } : base;
  }, [theme]);
}

/**
 * Draw a plain graph (lib/graphs/spec.js) once the kit is here. Null when the
 * kit refuses it, so that one odd value cannot take the page down.
 */
export function useGraphArtwork(module, graph, options) {
  const { theme, localization, width, height, rowHeight, textSize, heading, shape, transparent } = options;
  return useMemo(
    () => {
      if (!module || !graph || !width) return null;
      try {
        return module.figureArtwork(graphSpec(graph, { theme, localization, width, height, rowHeight, textSize, heading, shape, transparent }));
      } catch (error) {
        console.error(error);
        return null;
      }
    },
    [module, graph, theme, localization, width, height, rowHeight, textSize, heading, shape, transparent],
  );
}
