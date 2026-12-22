/**
 * The camera of the virtual tree. It circles around a point in space with
 * perspective. `zoom`, `turn`, `height`, `panBy` and `about` mean the same as
 * for the interactive tree, so both are moved by the same gestures.
 */
import * as THREE from 'three';
import { PIXELS_PER_UNIT } from '../units.js';

const LENS = 34;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const radians = (degrees) => (degrees * Math.PI) / 180;

/** [height above the horizon, turn], in degrees. */
export const VIEWS = { iso: [16, 30], front: [4, 0], top: [78, 0], left: [12, -62], right: [12, 62] };

export class VirtualCamera {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(LENS, 1, 0.1, 1000);
    this.size = { width: 1, height: 1 };
    this.state = { x: 0, y: 0, z: 0, zoom: 1, height: 16, turn: 30 };
    this.minZoom = 0.05;
    this.maxZoom = 5;
    this.apply();
  }

  resize(width, height) {
    this.size = { width: Math.max(1, width), height: Math.max(1, height) };
    this.apply();
  }

  set(patch) {
    const next = { ...this.state, ...patch };
    next.zoom = clamp(next.zoom, this.minZoom, this.maxZoom);
    next.height = clamp(next.height, -12, 85);
    next.turn = ((((next.turn + 180) % 360) + 360) % 360) - 180;
    this.state = next;
    this.apply();
  }

  /** Distance at which a unit at the point looked at is `zoom` × 100 pixels. */
  distance(zoom = this.state.zoom) {
    return this.size.height / 2 / Math.tan(radians(LENS / 2)) / (zoom * PIXELS_PER_UNIT);
  }

  /** The camera's own right, up and backward directions. */
  axes({ height, turn } = this.state) {
    const el = radians(height);
    const az = radians(turn);
    return {
      right: { x: Math.cos(az), y: 0, z: -Math.sin(az) },
      up: { x: -Math.sin(az) * Math.sin(el), y: Math.cos(el), z: -Math.cos(az) * Math.sin(el) },
      back: { x: Math.sin(az) * Math.cos(el), y: Math.sin(el), z: Math.cos(az) * Math.cos(el) },
    };
  }

  apply() {
    const { x, y, z } = this.state;
    const { back } = this.axes();
    const distance = this.distance();
    const { camera } = this;
    camera.aspect = this.size.width / this.size.height;
    camera.near = Math.max(0.05, distance / 60);
    camera.far = distance * 4 + 200;
    camera.position.set(x + back.x * distance, y + back.y * distance, z + back.z * distance);
    camera.up.set(0, 1, 0);
    camera.lookAt(x, y, z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  /** A point in pixels, with the size of a unit there; `scale` is 0 behind the camera. */
  project(px, py, pz) {
    const { right, up, back } = this.axes();
    const d = { x: px - this.state.x, y: py - this.state.y, z: pz - this.state.z };
    const dot = (axis) => d.x * axis.x + d.y * axis.y + d.z * axis.z;
    const distance = this.distance();
    const away = distance - dot(back);
    if (away <= this.camera.near) return { x: -1e6, y: -1e6, scale: 0, away };
    const scale = (this.state.zoom * PIXELS_PER_UNIT * distance) / away;
    return { x: this.size.width / 2 + dot(right) * scale, y: this.size.height / 2 - dot(up) * scale, scale, away };
  }

  move(across, upwards) {
    const { right, up } = this.axes();
    const { x, y, z } = this.state;
    this.set({ x: x + right.x * across + up.x * upwards, y: y + right.y * across + up.y * upwards, z: z + right.z * across + up.z * upwards });
  }

  panBy(dx, dy) {
    const unit = this.state.zoom * PIXELS_PER_UNIT;
    this.move(-dx / unit, dy / unit);
  }

  /** Zoom and turn while what is under a pixel (at the depth looked at) stays there. */
  about(px, py, patch) {
    const across = px - this.size.width / 2;
    const down = py - this.size.height / 2;
    const before = this.state.zoom * PIXELS_PER_UNIT;
    this.set(patch);
    const after = this.state.zoom * PIXELS_PER_UNIT;
    this.move(across / before - across / after, -(down / before - down / after));
  }

  /** The state from which every point is seen, looking the given way. */
  fit(points, { height, turn } = this.state, margin = 0.9) {
    if (!points.length) return { ...this.state, height, turn };
    const { right, up, back } = this.axes({ height, turn });
    const dot = (p, axis) => p.x * axis.x + p.y * axis.y + p.z * axis.z;
    const seen = points.map((p) => ({ r: dot(p, right), u: dot(p, up), b: dot(p, back) }));
    const middle = (key) => (Math.min(...seen.map((p) => p[key])) + Math.max(...seen.map((p) => p[key]))) / 2;
    const r = middle('r');
    const u = middle('u');
    const b = middle('b');
    const lensY = Math.tan(radians(LENS / 2)) * margin;
    const lensX = lensY * (this.size.width / this.size.height);
    const distance = Math.max(...seen.map((p) => Math.max(Math.abs(p.r - r) / lensX, Math.abs(p.u - u) / lensY) + p.b - b));
    const zoom = Math.min(1.5, this.distance(1) / Math.max(0.1, distance));
    this.minZoom = Math.min(0.2, zoom * 0.8);
    const at = (key) => right[key] * r + up[key] * u + back[key] * b;
    return { x: at('x'), y: at('y'), z: at('z'), zoom, height, turn };
  }
}
