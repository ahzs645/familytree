/**
 * Draws only when something changed, and runs movements by name: starting one
 * replaces the running one of the same name.
 */
export const easeOut = (t) => 1 - (1 - t) ** 3;
export const easeBoth = (t) => t * t * (3 - 2 * t);

export function createLoop(host, render) {
  const now = host.now || (() => (globalThis.performance ? globalThis.performance.now() : Date.now()));
  const requestFrame = host.requestFrame || globalThis.requestAnimationFrame?.bind(globalThis);
  const cancelFrame = host.cancelFrame || globalThis.cancelAnimationFrame?.bind(globalThis);
  const tweens = new Map();
  let frame = 0;
  let paused = false;
  let disposed = false;

  const loop = {
    /** Length of every movement: 0 = none, 1 = as designed. */
    motion: 1,
    get disposed() { return disposed; },
    invalidate() {
      if (!frame && !disposed && !paused && requestFrame) frame = requestFrame(draw);
    },
    /** `step(t)` runs from 0 to 1 in `seconds`, or once with 1 when nothing may move. */
    animate(name, seconds, step, { done, easing = easeOut } = {}) {
      const length = requestFrame ? seconds * loop.motion * 1000 : 0;
      if (!length) {
        tweens.delete(name);
        step(1);
        done?.();
        loop.invalidate();
        return;
      }
      tweens.set(name, { start: null, length, step, done, easing });
      loop.invalidate();
    },
    stop(name) { tweens.delete(name); },
    pause(value = true) {
      paused = value;
      if (!paused) loop.invalidate();
      else if (frame) { cancelFrame?.(frame); frame = 0; }
    },
    dispose() {
      disposed = true;
      if (frame) cancelFrame?.(frame);
      tweens.clear();
    },
  };

  function draw() {
    frame = 0;
    if (disposed || paused) return;
    const time = now();
    for (const [name, tween] of [...tweens]) {
      tween.start ??= time;
      const t = Math.min(1, (time - tween.start) / tween.length);
      tween.step(tween.easing(t));
      if (t >= 1 && tweens.get(name) === tween) {
        tweens.delete(name);
        tween.done?.();
      }
    }
    render();
    if (tweens.size) loop.invalidate();
  }
  return loop;
}
