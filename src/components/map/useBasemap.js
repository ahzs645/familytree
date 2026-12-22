/**
 * The background a map asks for, and whether it arrived.
 *
 * geo-toolkit swaps in `fallbackStyles` when the style itself cannot be
 * fetched. A style that did load can still have a tile host that is out of
 * reach, which MapLibre only reports as single errors: a run of them, with no
 * tile ever arriving, counts as failed too. One failed tile does not.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { basemapKey, basemapStyle, offlineStyle } from './basemap.js';

const TILE_ERROR_WINDOW_MS = 8000;
const TILE_ERROR_LIMIT = 4;

/** Sources this app draws itself say nothing about the background's host. */
function isOwnSource(map, id) {
  return map.getSource(id)?.type === 'geojson';
}

/** status: 'ok' · 'failed' (background out of reach) · 'unavailable' (no WebGL). */
export function useBasemap({ theme, preferences, mapType, forceDark }) {
  const key = basemapKey({ theme, preferences, mapType, forceDark });
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState('ok');
  const mapRef = useRef(null);
  const tiles = useRef({ arrived: false, errors: [], failed: false });

  const styles = useMemo(() => {
    const style = basemapStyle(key, attempt);
    return { light: style, dark: style };
  }, [key, attempt]);
  const fallbackStyles = useMemo(() => {
    const style = offlineStyle(!/^(positron|voyager)/.test(key));
    return { light: style, dark: style };
  }, [key]);

  // A new background starts with a clean slate.
  useEffect(() => {
    tiles.current = { arrived: false, errors: [], failed: false };
    setStatus((current) => (current === 'unavailable' ? current : 'ok'));
  }, [styles]);

  const onMapCreate = useCallback((map) => {
    mapRef.current = map;
    const onError = (event) => {
      const watch = tiles.current;
      if (!event?.sourceId || watch.arrived || watch.failed || isOwnSource(map, event.sourceId)) return;
      const now = Date.now();
      watch.errors = [...watch.errors.filter((at) => now - at <= TILE_ERROR_WINDOW_MS), now];
      if (watch.errors.length < TILE_ERROR_LIMIT) return;
      watch.failed = true;
      setStatus('failed');
    };
    const onData = (event) => {
      if (event?.dataType !== 'source' || !event.tile || isOwnSource(map, event.sourceId)) return;
      const watch = tiles.current;
      if (watch.failed) setStatus('ok');
      tiles.current = { arrived: true, errors: [], failed: false };
    };
    map.on('error', onError);
    map.on('data', onData);
    return () => { mapRef.current = null; };
  }, []);

  const retry = useCallback(() => {
    const map = mapRef.current;
    if (!map || !tiles.current.failed) {
      setAttempt((count) => count + 1);
      return;
    }
    // The style is there and only its tiles are missing.
    tiles.current = { arrived: false, errors: [], failed: false };
    setStatus('ok');
    for (const id of Object.keys(map.getStyle()?.sources || {})) {
      if (!isOwnSource(map, id)) map.refreshTiles(id);
    }
  }, []);

  useEffect(() => {
    if (status !== 'failed') return undefined;
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [status, retry]);

  return {
    key,
    status,
    retry,
    mapProps: {
      styles,
      fallbackStyles,
      onStyleFallback: () => setStatus('failed'),
      onCreateError: () => setStatus('unavailable'),
      onMapCreate,
    },
  };
}
