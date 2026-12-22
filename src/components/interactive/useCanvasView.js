/**
 * Pan and zoom for the tree views drawn in SVG: drag, wheel, pinch, buttons,
 * and an opening view that keeps names readable.
 *
 *   bounds       { minX, minY, maxX, maxY } of everything drawn
 *   focus        { x, y } to keep in view when all of it does not fit
 *   legible      the scale below which text is too small to open at
 *   resetKey     changing it frames the drawing again
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const MOVE_TOLERANCE = 5;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** The transform that shows `bounds` in `size`, never smaller than `floor`. */
export function frameView(bounds, size, { floor = 0, max = 1.4, focus = null, padding = 16 } = {}) {
  const width = Math.max(1, bounds.maxX - bounds.minX);
  const height = Math.max(1, bounds.maxY - bounds.minY);
  const fit = Math.min((size.width - padding * 2) / width, (size.height - padding * 2) / height, max);
  const scale = Math.max(fit, floor);
  const place = (length, min, max_, target) => {
    const drawn = (max_ - min) * scale;
    if (drawn <= length - padding * 2 || target == null) return length / 2 - ((min + max_) / 2) * scale;
    return clamp(length / 2 - target * scale, length - padding - max_ * scale, padding - min * scale);
  };
  return {
    scale,
    x: place(size.width, bounds.minX, bounds.maxX, focus?.x),
    y: place(size.height, bounds.minY, bounds.maxY, focus?.y),
  };
}

/** Zoom by `factor` keeping the point (cx, cy) of the canvas where it is. */
export function zoomView(view, factor, cx, cy, min, max) {
  const scale = clamp(view.scale * factor, min, max);
  const ratio = scale / view.scale;
  return { scale, x: cx - (cx - view.x) * ratio, y: cy - (cy - view.y) * ratio };
}

export function useCanvasView({ bounds, focus = null, legible = 0.8, min = 0.1, max = 3, resetKey }) {
  const containerRef = useRef(null);
  const [size, setSize] = useState(null);
  const [view, setView] = useState({ x: 0, y: 0, scale: 1 });
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const moved = useRef(false);
  const [dragging, setDragging] = useState(false);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width > 1 && height > 1) setSize((old) => (old?.width === width && old?.height === height ? old : { width, height }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);

  const frame = useCallback((floor) => {
    if (size) setView(frameView(bounds, size, { floor: Math.max(min, floor), focus }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, bounds.minX, bounds.maxX, bounds.minY, bounds.maxY, focus?.x, focus?.y, min]);

  // Frame the drawing when it changes, not when a panel opens beside it.
  const framed = useRef(null);
  useLayoutEffect(() => {
    const key = `${resetKey}|${bounds.minX}|${bounds.maxX}|${bounds.minY}|${bounds.maxY}`;
    if (!size || framed.current === key) return;
    framed.current = key;
    frame(legible);
  }, [resetKey, size, bounds.minX, bounds.maxX, bounds.minY, bounds.maxY, frame, legible]);

  const zoomAt = useCallback((factor, cx, cy) => {
    setView((current) => zoomView(current, factor, cx, cy, min, max));
  }, [min, max]);

  // React listens to wheel passively, which cannot stop the page scrolling.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;
    const onWheel = (event) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      zoomAt(Math.exp(-clamp(event.deltaY, -120, 120) * 0.0016), event.clientX - rect.left, event.clientY - rect.top);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const startGesture = () => {
    const points = [...pointers.current.values()];
    gesture.current = points.length ? { points, view: viewRef.current } : null;
  };
  const viewRef = useRef(view);
  viewRef.current = view;

  const handlers = {
    onPointerDown(event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (!pointers.current.size) moved.current = false;
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      startGesture();
    },
    onPointerMove(event) {
      if (!pointers.current.has(event.pointerId) || !gesture.current) return;
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const now = [...pointers.current.values()];
      const { points: from, view: origin } = gesture.current;
      const middle = (points) => ({
        x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
        y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
      });
      const a = middle(from);
      const b = middle(now);
      if (!moved.current && now.length === 1 && Math.hypot(b.x - a.x, b.y - a.y) < MOVE_TOLERANCE) return;
      if (!moved.current) {
        moved.current = true;
        setDragging(true);
        // Only now: a captured pointer would send the click to the canvas
        // instead of the person that was pressed.
        try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* the pointer is gone */ }
      }
      const spread = (points) => (points.length < 2 ? 1 : Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y));
      const rect = event.currentTarget.getBoundingClientRect();
      const zoomed = zoomView(origin, spread(now) / Math.max(1, spread(from)), a.x - rect.left, a.y - rect.top, min, max);
      setView({ ...zoomed, x: zoomed.x + b.x - a.x, y: zoomed.y + b.y - a.y });
    },
    onPointerUp(event) {
      pointers.current.delete(event.pointerId);
      startGesture();
      if (!pointers.current.size) setDragging(false);
    },
    /** A drag that ends on a person is not a press on them. */
    onClickCapture(event) {
      if (!moved.current) return;
      moved.current = false;
      event.stopPropagation();
      event.preventDefault();
    },
  };
  handlers.onPointerCancel = handlers.onPointerUp;

  const zoomBy = (factor) => { if (size) zoomAt(factor, size.width / 2, size.height / 2); };
  /** Pan so a point of the drawing is on screen, above `covered` px of sheet. */
  const reveal = useCallback((point, covered = 0) => {
    if (!size || !point) return;
    setView((current) => {
      const x = point.x * current.scale + current.x;
      const y = point.y * current.scale + current.y;
      const free = Math.max(80, size.height - covered);
      const margin = { x: Math.min(110, size.width * 0.25), y: Math.min(80, free * 0.3) };
      if (x >= margin.x && x <= size.width - margin.x && y >= margin.y && y <= free - margin.y) return current;
      return { ...current, x: size.width / 2 - point.x * current.scale, y: free / 2 - point.y * current.scale };
    });
  }, [size]);

  return {
    containerRef,
    size: size || { width: 1, height: 1 },
    ready: Boolean(size),
    view,
    dragging,
    transform: `translate(${view.x} ${view.y}) scale(${view.scale})`,
    handlers,
    zoomBy,
    reveal,
    fit: () => frame(0),
  };
}
