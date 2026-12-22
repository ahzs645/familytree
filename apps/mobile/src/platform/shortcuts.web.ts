import { useEffect, useRef } from 'react';
import type { Shortcuts } from './shortcuts';

interface Layer {
  keys: { current: Shortcuts };
  modal: boolean;
}

const layers: Layer[] = [];

function handle(event: KeyboardEvent) {
  if (event.isComposing || event.defaultPrevented || event.altKey) return;
  const target = event.target instanceof HTMLElement ? event.target : null;
  const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
  const mod = event.metaKey || event.ctrlKey;
  if (event.key === 'Enter' && !mod && target?.tagName !== 'INPUT') return;
  if (typing && !mod && event.key.length === 1) return;
  const name = `${mod ? 'Mod+' : ''}${event.key.length === 1 ? event.key.toLowerCase() : event.key}`;
  const modal = layers.filter((layer) => layer.modal).at(-1);
  const run = modal ? modal.keys.current[name] : [...layers].reverse().find((layer) => layer.keys.current[name])?.keys.current[name];
  if (!run) return;
  event.preventDefault();
  run();
}

export function useShortcuts(keys: Shortcuts, { enabled = true, modal = false }: { enabled?: boolean; modal?: boolean } = {}) {
  const latest = useRef(keys);
  useEffect(() => {
    latest.current = keys;
  });
  useEffect(() => {
    if (!enabled) return undefined;
    const layer: Layer = { keys: latest, modal };
    if (!layers.length) window.addEventListener('keydown', handle);
    layers.push(layer);
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      if (!layers.length) window.removeEventListener('keydown', handle);
    };
  }, [enabled, modal]);
}
