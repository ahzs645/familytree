import { useEffect, useRef, type RefObject } from 'react';
import type { WheelMove } from './wheel';

/**
 * A mouse wheel turns in large steps along one axis and zooms, as on a map. A
 * trackpad scrolls in small steps both ways and pans; pinching it arrives as a
 * wheel with Control held, and zooms.
 */
export function useWheel(view: RefObject<unknown>, onMove: (move: WheelMove) => void) {
  const latest = useRef(onMove);
  useEffect(() => {
    latest.current = onMove;
  });
  useEffect(() => {
    const element = view.current as HTMLElement | null;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element!.getBoundingClientRect();
      const stepped = event.deltaMode !== 0 || (event.deltaX === 0 && Math.abs(event.deltaY) >= 50 && Number.isInteger(event.deltaY));
      const pinched = event.ctrlKey || event.metaKey;
      const zooms = pinched || (stepped && !event.shiftKey);
      const speed = stepped ? Math.sign(event.deltaY) * 0.18 : event.deltaY * 0.006;
      latest.current({
        dx: zooms ? 0 : event.shiftKey ? event.deltaY || event.deltaX : event.deltaX,
        dy: zooms || event.shiftKey ? 0 : event.deltaY,
        zoom: zooms ? Math.exp(-speed) : 1,
        x: event.clientX - box.left,
        y: event.clientY - box.top,
      });
    };
    element?.addEventListener('wheel', wheel, { passive: false });
    return () => element?.removeEventListener('wheel', wheel);
  }, [view]);
}
