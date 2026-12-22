/**
 * Fingers, mouse, wheel and keys, in plain numbers. The host hands over
 * { type: 'down' | 'move' | 'up' | 'cancel', id, x, y, touch, button, ctrl, shift, time }
 * with x and y in pixels from the top left of the view.
 *
 *   one finger or the main button      moves the board (and lets go with a glide)
 *   two fingers                        zoom, turn and move it
 *   another button, or Ctrl/Shift      turn and tilt it
 *   tap, double tap, long press        reported to the owner
 */
const TOLERANCE = { touch: 9, mouse: 4 };
const DOUBLE = { time: 380, distance: 32 };
export const LONG_PRESS = 520;

export function createInput({ camera, onMove, onTap, onDoubleTap, onMenu, onHover, onGlide, onStart, canTurn = () => true, later = setTimeout, never = clearTimeout }) {
  const pointers = new Map();
  let gesture = null;
  let lastTap = null;
  let hold = 0;
  let held = false;
  const trail = [];

  const start = () => {
    const [a, b] = [...pointers.values()];
    gesture = a ? { a: { ...a }, b: b ? { ...b } : null, turned: 0, turning: false } : null;
  };
  const release = () => { never(hold); hold = 0; };

  const drag = (pointer, from) => {
    const dx = pointer.x - from.x;
    const dy = pointer.y - from.y;
    if (pointer.turns && canTurn()) camera.set({ turn: camera.state.turn - dx * 0.3, height: camera.state.height + dy * 0.25 });
    else camera.panBy(dx, dy);
  };

  const pinch = (a, b) => {
    const from = gesture;
    const before = Math.hypot(from.a.x - from.b.x, from.a.y - from.b.y) || 1;
    const now = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    let turn = (Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(from.b.y - from.a.y, from.b.x - from.a.x)) * (180 / Math.PI);
    turn = ((turn + 540) % 360) - 180;
    from.turned += turn;
    // Fingers never move perfectly straight: a small twist is not a turn.
    if (!from.turning && Math.abs(from.turned) > 12 && canTurn()) from.turning = true;
    const old = { x: (from.a.x + from.b.x) / 2, y: (from.a.y + from.b.y) / 2 };
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    camera.panBy(middle.x - old.x, middle.y - old.y);
    camera.about(middle.x, middle.y, { zoom: camera.state.zoom * (now / before), ...(from.turning ? { turn: camera.state.turn + turn } : null) });
    from.a = { ...a };
    from.b = { ...b };
  };

  return {
    pointer(event) {
      const { type, id = 1, x, y, touch = false, time = Date.now() } = event;
      if (type === 'down') {
        onStart?.();
        const turns = !touch && (event.button > 0 || event.ctrl || event.shift);
        pointers.set(id, { x, y, startX: x, startY: y, touch, turns, moved: false, time, button: event.button || 0 });
        trail.length = 0;
        held = false;
        release();
        if (pointers.size === 1 && touch) {
          hold = later(() => {
            const pointer = pointers.get(id);
            if (!pointer || pointer.moved || pointers.size > 1) return;
            held = true;
            onMenu?.({ x: pointer.x, y: pointer.y });
          }, LONG_PRESS);
        }
        start();
        return;
      }
      const pointer = pointers.get(id);
      if (type === 'move') {
        if (!pointer) {
          if (!touch) onHover?.({ x, y });
          return;
        }
        const from = { x: pointer.x, y: pointer.y };
        pointer.x = x;
        pointer.y = y;
        if (!pointer.moved && Math.hypot(x - pointer.startX, y - pointer.startY) <= (touch ? TOLERANCE.touch : TOLERANCE.mouse)) {
          if (pointers.size === 1) { pointer.x = from.x; pointer.y = from.y; return; }
        } else {
          pointer.moved = true;
          release();
        }
        if (pointers.size >= 2 && gesture?.b) {
          const [a, b] = [...pointers.values()];
          pinch(a, b);
        } else {
          drag(pointer, from);
          if (!pointer.turns) {
            trail.push({ dx: x - from.x, dy: y - from.y, time });
            if (trail.length > 6) trail.shift();
          }
        }
        onMove?.();
        return;
      }
      if (!pointer) return;
      release();
      pointers.delete(id);
      start();
      if (type === 'cancel' || held) return;
      if (pointer.moved || pointers.size) {
        const recent = trail.filter((step) => time - step.time < 90);
        if (pointer.moved && !pointers.size && recent.length > 1) {
          const span = Math.max(16, time - recent[0].time);
          onGlide?.({
            dx: recent.reduce((sum, step) => sum + step.dx, 0) / span,
            dy: recent.reduce((sum, step) => sum + step.dy, 0) / span,
          });
        }
        return;
      }
      if (pointer.button === 2) {
        onMenu?.({ x: pointer.x, y: pointer.y });
        return;
      }
      const tap = { x: pointer.x, y: pointer.y, time };
      const twice = lastTap && time - lastTap.time < DOUBLE.time && Math.hypot(x - lastTap.x, y - lastTap.y) < DOUBLE.distance;
      lastTap = twice ? null : tap;
      if (twice) onDoubleTap?.(tap);
      else onTap?.(tap);
    },

    /** Wheel: zooms at the pointer. A trackpad's pinch arrives the same way with `ctrl`. */
    wheel({ x, y, deltaX = 0, deltaY = 0, ctrl = false, shift = false }) {
      onStart?.();
      if (shift) {
        camera.panBy(-(deltaX || deltaY), 0);
      } else {
        const step = Math.min(120, Math.max(-120, deltaY)) * (ctrl ? 0.01 : 0.0016);
        camera.about(x, y, { zoom: camera.state.zoom * Math.exp(-step) });
      }
      onMove?.();
    },

    leave() { onHover?.(null); },
    get dragging() { return [...pointers.values()].some((pointer) => pointer.moved); },
    dispose() { release(); pointers.clear(); },
  };
}
