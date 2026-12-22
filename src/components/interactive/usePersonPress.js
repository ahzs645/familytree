import { useCallback, useRef } from 'react';

const DOUBLE_PRESS_MS = 380;
const DOUBLE_PRESS_PX = 10;

/**
 * One press selects a person, two make them the focus of the tree.
 *
 * The second press is matched by time and place rather than by the browser's
 * `dblclick`: selecting opens the details beside the canvas, which can move the
 * person out from under the pointer in between.
 *
 * Returns `press(personId | null, event)`; `null` is the empty canvas.
 */
export function usePersonPress({ onSelect, onFocus }) {
  const last = useRef(null);
  return useCallback((id, event) => {
    event?.stopPropagation?.();
    const now = performance.now();
    const x = event?.clientX ?? 0;
    const y = event?.clientY ?? 0;
    const previous = last.current;
    if (previous?.id && now - previous.now < DOUBLE_PRESS_MS && Math.hypot(x - previous.x, y - previous.y) < DOUBLE_PRESS_PX) {
      last.current = null;
      onFocus?.(previous.id);
      return;
    }
    last.current = { id, now, x, y };
    onSelect?.(id);
  }, [onSelect, onFocus]);
}
