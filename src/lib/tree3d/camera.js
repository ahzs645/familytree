/**
 * The camera of the interactive tree. It never shows perspective: it looks at a
 * point of the board from a height angle and a turn, and `zoom` is how large a
 * unit is drawn (1 = 100 pixels). Plain numbers, no DOM.
 */
import * as THREE from 'three';
import { PIXELS_PER_UNIT } from './units.js';

/** Height above the horizon and turn around the tree, in degrees. */
export const CAMERA_ANGLES = {
  topDown: [89.8, 0], topDownSlight: [63, 0], topDownTilted: [49.5, 0], front: [31.5, 0], frontLeft: [31.5, -13.5], frontRight: [31.5, 13.5],
  topLeft: [45, -13.5], topRight: [45, 13.5], isoLeft: [36, -45], isoRight: [36, 45],
};

export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4;
/** "Show everything" does not enlarge a small tree beyond this. */
export const FIT_MAX_ZOOM = 1.6;
/** Names are comfortable to read from here on; the tree never opens smaller. */
export const LEGIBLE_ZOOM = 0.9;

const DISTANCE = 300;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const radians = (degrees) => (degrees * Math.PI) / 180;

export class TreeCamera {
  constructor() {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, DISTANCE * 3);
    this.camera.up.set(0, 0, 1);
    this.size = { width: 1, height: 1 };
    this.state = { x: 0, y: 0, zoom: 1, height: 63, turn: 0 };
    /** Smallest zoom; a tree that needs less to be seen whole lowers it. */
    this.minZoom = MIN_ZOOM;
    /** Pixels along the upper and lower edge that lie under the host's buttons. */
    this.insetTop = 0;
    this.inset = 0;
    this.apply();
  }

  resize(width, height) {
    this.size = { width: Math.max(1, width), height: Math.max(1, height) };
    this.apply();
  }

  /** Change some of { x, y, zoom, height, turn }. */
  set(patch) {
    const next = { ...this.state, ...patch };
    next.zoom = clamp(next.zoom, this.minZoom, MAX_ZOOM);
    next.height = clamp(next.height, 20, 89.8);
    next.turn = ((((next.turn + 180) % 360) + 360) % 360) - 180;
    this.state = next;
    this.apply();
  }

  apply() {
    const { x, y, zoom, height, turn } = this.state;
    const el = radians(height);
    const az = radians(turn);
    const { camera } = this;
    const scale = zoom * PIXELS_PER_UNIT;
    camera.left = -this.size.width / 2 / scale;
    camera.right = -camera.left;
    camera.top = this.size.height / 2 / scale;
    camera.bottom = -camera.top;
    camera.position.set(
      x + DISTANCE * Math.cos(el) * Math.sin(az),
      y - DISTANCE * Math.cos(el) * Math.cos(az),
      DISTANCE * Math.sin(el),
    );
    camera.lookAt(x, y, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  /** Board coordinates to pixels from the top left of the view. */
  project(x, y, z = 0) {
    const { width, height } = this.size;
    const { turn, height: elevation, zoom } = this.state;
    const az = radians(turn);
    const el = radians(elevation);
    const dx = x - this.state.x;
    const dy = y - this.state.y;
    const across = dx * Math.cos(az) + dy * Math.sin(az);
    const away = -dx * Math.sin(az) + dy * Math.cos(az);
    const scale = zoom * PIXELS_PER_UNIT;
    return { x: width / 2 + across * scale, y: height / 2 - (away * Math.sin(el) + z * Math.cos(el)) * scale };
  }

  /** The point of the level `z` that is drawn at a pixel. */
  unproject(px, py, z = 0, state = this.state) {
    const { width, height } = this.size;
    const az = radians(state.turn);
    const el = radians(state.height);
    const scale = state.zoom * PIXELS_PER_UNIT;
    const across = (px - width / 2) / scale;
    const away = ((height / 2 - py) / scale - z * Math.cos(el)) / Math.sin(el);
    return { x: state.x + across * Math.cos(az) - away * Math.sin(az), y: state.y + across * Math.sin(az) + away * Math.cos(az) };
  }

  /** Zoom (and turn) while the board point under a pixel stays where it is. */
  about(px, py, patch) {
    const held = this.unproject(px, py);
    this.set(patch);
    const now = this.unproject(px, py);
    this.set({ x: this.state.x + held.x - now.x, y: this.state.y + held.y - now.y });
  }

  /** Move so that the board follows a finger by this many pixels. */
  panBy(dx, dy) {
    const { width, height } = this.size;
    const a = this.unproject(width / 2, height / 2);
    const b = this.unproject(width / 2 + dx, height / 2 + dy);
    this.set({ x: this.state.x + a.x - b.x, y: this.state.y + a.y - b.y });
  }

  /** Keep at least part of the drawing on screen. */
  confine(bounds) {
    this.set({ x: clamp(this.state.x, bounds.minX, bounds.maxX), y: clamp(this.state.y, bounds.minY, bounds.maxY) });
  }

  /** Extent of some board points on the screen, in units, for given angles. */
  extent(bounds, height, turn, rise = 0.6) {
    const az = radians(turn);
    const el = radians(height);
    let minA = Infinity; let maxA = -Infinity; let minB = Infinity; let maxB = -Infinity;
    for (const x of [bounds.minX, bounds.maxX]) {
      for (const y of [bounds.minY, bounds.maxY]) {
        const a = x * Math.cos(az) + y * Math.sin(az);
        const b = (-x * Math.sin(az) + y * Math.cos(az)) * Math.sin(el);
        minA = Math.min(minA, a); maxA = Math.max(maxA, a); minB = Math.min(minB, b); maxB = Math.max(maxB, b);
      }
    }
    maxB += rise * Math.cos(el);
    const a = (minA + maxA) / 2;
    const b = (minB + maxB) / 2 / Math.sin(el);
    return { width: maxA - minA, height: maxB - minB, x: a * Math.cos(az) - b * Math.sin(az), y: a * Math.sin(az) + b * Math.cos(az) };
  }

  /** The state that shows everything in the part of the view that is free. */
  fit(bounds, { height, turn } = this.state, margin = 0.94) {
    const box = this.extent(bounds, height, turn);
    const zoom = Math.min(this.size.width / box.width, (this.size.height - this.insetTop - this.inset) / box.height) * margin / PIXELS_PER_UNIT;
    this.minZoom = Math.min(MIN_ZOOM, zoom);
    const state = { x: box.x, y: box.y, zoom: Math.min(FIT_MAX_ZOOM, zoom), height, turn };
    // The middle of the free part, not of the whole view.
    const az = radians(turn);
    const down = (this.inset - this.insetTop) / 2 / (state.zoom * PIXELS_PER_UNIT) / Math.sin(radians(height));
    return { ...state, x: state.x + down * Math.sin(az), y: state.y - down * Math.cos(az) };
  }

  /**
   * How a tree opens: all of it when names can be read then, otherwise at the
   * smallest readable size around the focus person, a little below the middle
   * so that parents and grandparents are in view as well.
   */
  opening(bounds, focus, angles, legible = LEGIBLE_ZOOM) {
    const whole = this.fit(bounds, angles);
    if (whole.zoom >= legible || !focus) return whole;
    const { height, turn } = whole;
    const scale = legible * PIXELS_PER_UNIT;
    const halfWidth = this.size.width / scale / 2;
    const halfHeight = this.size.height / scale / Math.sin(radians(height)) / 2;
    if (turn) {
      // Seen from a corner the drawing has no edges to line up with: leave more
      // room on the side with more generations.
      const older = bounds.maxY - focus.y;
      const younger = focus.y - bounds.minY;
      const shift = halfHeight * 0.4 * ((older - younger) / Math.max(1, older + younger));
      const az = radians(turn);
      return { x: focus.x - shift * Math.sin(az), y: focus.y + shift * Math.cos(az), zoom: legible, height, turn };
    }
    const under = (pixels) => pixels / scale / Math.sin(radians(height));
    const within = (value, min, max, half) => (max - min <= half * 2 ? (min + max) / 2 : clamp(value, min + half, max - half));
    return {
      x: within(focus.x, bounds.minX - 0.15, bounds.maxX + 0.15, halfWidth),
      y: within(focus.y + halfHeight * 0.35, bounds.minY - 0.15 - under(this.inset), bounds.maxY + 0.45 + under(this.insetTop), halfHeight),
      zoom: legible, height, turn,
    };
  }

  /** The state with a person in the free part of the view, or null if they are. */
  reveal(point, coveredBottom = 0) {
    const { width, height } = this.size;
    const top = this.insetTop;
    const free = Math.max(80, height - top - coveredBottom);
    const at = this.project(point.x, point.y);
    const marginX = Math.min(90, width * 0.25);
    const marginY = Math.min(90, free * 0.3);
    if (at.x >= marginX && at.x <= width - marginX && at.y >= top + marginY && at.y <= top + free - marginY) return null;
    const middle = this.unproject(width / 2, height / 2);
    const wanted = this.unproject(at.x, at.y + height / 2 - top - free / 2);
    return { ...this.state, x: this.state.x + wanted.x - middle.x, y: this.state.y + wanted.y - middle.y };
  }

  /** Half the side of a square on the board that covers the view. */
  reach() {
    const scale = this.state.zoom * PIXELS_PER_UNIT;
    const el = radians(this.state.height);
    return Math.hypot(this.size.width / scale, this.size.height / scale / Math.sin(el)) / 2 + 1.5;
  }
}
