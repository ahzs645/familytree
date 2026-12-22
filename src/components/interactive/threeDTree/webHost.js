/**
 * What the 3D core (src/lib/tree3d) needs from a browser: a WebGL renderer, a
 * 2D canvas to paint names on, and pictures.
 */
import * as THREE from 'three';
import { getAppDataClient } from '../../../lib/data/AppDataClient.js';
import { mediaAssetSrc } from '../../../lib/mediaPresentation.js';
import { isRtl } from '../../../lib/tree3d/text.js';

const FONT = "'IBM Plex Sans Variable', 'IBM Plex Sans Arabic', system-ui, sans-serif";
const font = (size, weight) => `${weight} ${size}px ${FONT}`;

/** Throws when the browser has no WebGL; the view then offers the flat tree. */
function createRenderer() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'default' });
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
  return renderer;
}

let ruler = null;
export function measureText(text, size, weight) {
  ruler ||= document.createElement('canvas').getContext('2d');
  if (!ruler) return text.length * size * 0.54;
  ruler.font = font(size, weight);
  return ruler.measureText(text).width;
}

/** Paint a list of texts, marks and pictures; see labels.js for the entries. */
export function paint(width, height, ops) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  for (const op of ops) {
    ctx.save();
    ctx.globalAlpha = op.opacity ?? 1;
    if (op.type === 'text') paintText(ctx, op);
    else if (op.type === 'icon') paintIcon(ctx, op);
    else if (op.type === 'image') paintImage(ctx, op);
    ctx.restore();
  }
  return canvas;
}

function paintText(ctx, { text, x, y, size, weight, color, align, halo }) {
  ctx.font = font(size, weight);
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.direction = isRtl(text) ? 'rtl' : 'ltr';
  ctx.textAlign = align === 'center' ? 'center' : align === 'end' ? 'right' : 'left';
  if (halo) {
    ctx.strokeStyle = halo;
    ctx.lineWidth = size * 0.3;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);
  }
  ctx.fillText(text, x, y);
}

function paintIcon(ctx, { path, x, y, size, color, ground, fill, bold }) {
  if (ground) {
    ctx.fillStyle = ground;
    ctx.beginPath();
    ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  const scale = (ground ? size * 0.62 : size) / 24;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-12, -12);
  ctx.lineWidth = bold ? 3.4 : 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  const shape = new Path2D(path);
  if (fill) {
    ctx.fillStyle = color;
    ctx.fill(shape);
  }
  ctx.stroke(shape);
}

/** Fill the frame with the picture, keeping faces: the crop leans to the top. */
function paintImage(ctx, { image, x, y, width, height, radius }) {
  const w = image.naturalWidth || image.width;
  const h = image.naturalHeight || image.height;
  if (!w || !h) return;
  const scale = Math.max(width / w, height / h);
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.clip();
  ctx.drawImage(image, x + (width - w * scale) / 2, y + (height - h * scale) * 0.3, w * scale, h * scale);
}

/** A person's picture from its stored identifier. Rejects when there is none. */
export async function loadImage(identifier) {
  const id = String(identifier);
  const source = /^(data:|blob:|https?:)/.test(id) ? id : mediaAssetSrc(await getAppDataClient().assets.get(id));
  if (!source) throw new Error('no picture');
  const image = new Image();
  if (/^https?:/.test(source)) image.crossOrigin = 'anonymous';
  image.src = source;
  await image.decode();
  return image;
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/**
 * Put a tree of src/lib/tree3d into an element and keep it going: size,
 * gestures, keys, fonts, reduced motion and a graphics context that goes away
 * and comes back. `create(renderer)` returns the tree; `onGraphics` hears
 * 'ready', 'lost' or 'missing'. Returns null without WebGL.
 */
export function mountTree(container, create, onGraphics) {
  let renderer;
  try {
    renderer = createRenderer();
  } catch {
    onGraphics('missing');
    return null;
  }
  const canvas = renderer.domElement;
  container.appendChild(canvas);
  const tree = create(renderer);
  const disconnect = connectElement(canvas, tree);
  const undo = [disconnect];
  const listen = (target, type, listener) => {
    target?.addEventListener?.(type, listener);
    undo.push(() => target?.removeEventListener?.(type, listener));
  };

  const motion = window.matchMedia?.(REDUCED_MOTION);
  const setMotion = () => tree.setReducedMotion(Boolean(motion?.matches));
  setMotion();
  listen(motion, 'change', setMotion);
  // Names painted before their font arrived are painted again.
  listen(document.fonts, 'loadingdone', () => tree.update({}));
  listen(document, 'visibilitychange', () => { if (!document.hidden) tree.invalidate(); });
  listen(canvas, 'webglcontextlost', (event) => { event.preventDefault(); tree.pause(); onGraphics('lost'); });
  listen(canvas, 'webglcontextrestored', () => { onGraphics('ready'); tree.pause(false); });
  listen(window, 'keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const focused = document.activeElement;
    if (focused && focused !== document.body && !container.contains(focused)) return;
    if (tree.key({ key: event.key, shift: event.shiftKey })) event.preventDefault();
  });
  return {
    tree,
    renderer,
    /** What is on screen, as the address of a PNG. */
    picture() {
      tree.render();
      return canvas.toDataURL('image/png');
    },
    unmount() {
      undo.forEach((one) => one());
      tree.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/** Give the core this element's pointers, wheel and size. Returns the undo. */
function connectElement(element, tree) {
  const place = (event) => {
    const rect = element.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const pointer = (type) => (event) => {
    if (type === 'down') element.setPointerCapture?.(event.pointerId);
    tree.pointer({
      type, id: event.pointerId, ...place(event), touch: event.pointerType === 'touch',
      button: event.button, ctrl: event.ctrlKey || event.metaKey, shift: event.shiftKey, time: event.timeStamp,
    });
  };
  const listeners = {
    pointerdown: pointer('down'),
    pointermove: pointer('move'),
    pointerup: pointer('up'),
    pointercancel: pointer('cancel'),
    pointerleave: () => tree.leave(),
    contextmenu: (event) => event.preventDefault(),
    wheel: (event) => {
      event.preventDefault();
      const lines = event.deltaMode === 1 ? 32 : 1;
      tree.wheel({ ...place(event), deltaX: event.deltaX * lines, deltaY: event.deltaY * lines, ctrl: event.ctrlKey, shift: event.shiftKey });
    },
  };
  for (const [name, listener] of Object.entries(listeners)) element.addEventListener(name, listener, { passive: false });
  const resize = () => tree.resize(element.clientWidth, element.clientHeight, window.devicePixelRatio || 1);
  const observer = new ResizeObserver(resize);
  observer.observe(element);
  resize();
  return () => {
    observer.disconnect();
    for (const [name, listener] of Object.entries(listeners)) element.removeEventListener(name, listener);
  };
}
