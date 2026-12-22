/**
 * The virtual tree as one object that any app can host, in the same manner as
 * the interactive tree (../tree3d.js, README.md).
 */
import * as THREE from 'three';
import { createInput } from '../input.js';
import { Sheets, labelOps } from '../labels.js';
import { createLoop, easeBoth } from '../loop.js';
import { guessWidth, wrapName } from '../text.js';
import { VIEWS, VirtualCamera } from './camera.js';
import { MIDDLE, layoutVirtualTree } from './layout.js';
import { VirtualStage } from './stage.js';

const NAME = { size: 15, width: 132, line: 18, smallest: 10, largest: 20, share: 0.24 };
const MOST_NAMES = 90;

export function createVirtualTree(host) {
  const { renderer } = host;
  const on = host.on || {};
  const view = new VirtualCamera();
  const stage = new VirtualStage({ host, shadowSize: host.shadowSize });
  const loop = createLoop(host, () => renderNow());
  const { invalidate, animate } = loop;
  stage.onChange = invalidate;
  if (renderer.shadowMap) {
    // The shadows are drawn again only when they changed, not when one looks around.
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
  }

  // Names lie on a sheet of their own in front of the picture, in pixels: they
  // stay upright and sharp whatever the blur does.
  const overlay = new THREE.Scene();
  const flat = new THREE.OrthographicCamera(0, 1, 0, -1, -10, 10);
  const names = host.paint ? new Sheets({ paint: host.paint, order: 3 }) : null;
  if (names) overlay.add(names.group);

  let options = { symbol: 'photo', coloring: 'gender', dark: false, rtl: false, showBands: false, orientation: 'vertical', hSpacing: 24, vSpacing: 110, dof: null, path: [], view: 'iso' };
  let data = null;
  let layout = null;
  let layoutKey = '';
  let labels = new Map();
  let shown = [];
  let selectedId = null;
  let pixelRatio = 1;
  let blur = null;
  let framed = null;

  // --- drawing ------------------------------------------------------------------------

  function renderNow() {
    if (!layout) return;
    const distance = view.distance();
    stage.follow(view.state, distance, view.state.height);
    stage.face(view.state.turn);
    if (renderer.shadowMap && stage.shadowsChanged) renderer.shadowMap.needsUpdate = true;
    stage.shadowsChanged = false;
    placeNames();
    if (options.dof?.enabled && host.createBlur) {
      blur ||= host.createBlur({ renderer, scene: stage.scene, camera: view.camera });
      blur.render({ ...view.size, pixelRatio, distance, dof: options.dof });
    } else {
      blur?.dispose();
      blur = null;
      renderer.render(stage.scene, view.camera);
    }
    if (names) {
      const before = renderer.autoClear;
      renderer.autoClear = false;
      renderer.clearDepth?.();
      renderer.render(overlay, flat);
      renderer.autoClear = before;
    }
    on.labels?.(names ? [] : shown);
    on.render?.();
  }

  /** The names that can be read and do not cover each other, nearest first. */
  function placeNames() {
    const { width, height } = view.size;
    const first = new Set([layout.rootId, selectedId, ...options.path]);
    const wanted = [];
    for (const node of layout.nodes) {
      const at = view.project(node.x, node.y + MIDDLE * 2 + 0.1, node.z);
      const size = Math.min(NAME.largest, at.scale * NAME.share);
      const important = first.has(node.id);
      if (size < NAME.smallest && !(important && at.scale)) continue;
      if (at.x < -60 || at.x > width + 60 || at.y < -10 || at.y > height + 40) continue;
      wanted.push({ node, at, scale: Math.max(NAME.smallest, size) / NAME.size, rank: at.away - (important ? 1e4 : 0) });
    }
    wanted.sort((a, b) => a.rank - b.rank);
    const boxes = [];
    shown = [];
    for (const { node, at, scale } of wanted) {
      if (shown.length >= MOST_NAMES) break;
      const label = labels.get(node.id);
      if (!label?.rows.length) continue;
      const box = { left: at.x - (label.width * scale) / 2, right: at.x + (label.width * scale) / 2, top: at.y - label.height * scale, bottom: at.y };
      if (boxes.some((other) => box.left < other.right && other.left < box.right && box.top < other.bottom && other.top < box.bottom)) continue;
      boxes.push(box);
      shown.push({
        key: node.id, kind: 'person', x: at.x, y: box.top, width: label.width * scale, turn: 0, opacity: 1, scale,
        rows: label.rows.map((row) => ({ ...row, y: row.y * scale, size: row.size * scale })),
      });
    }
    for (const band of options.showBands ? layout.bands : []) {
      const label = labels.get(`band:${band.generation}`);
      if (!label) continue;
      const point = layout.orientation === 'horizontal' ? [band.minX, layout.bounds.maxY + 0.5, band.maxZ] : [layout.bounds.minX - 0.5, band.minY, layout.bounds.maxZ + 0.2];
      const at = view.project(...point);
      if (!at.scale) continue;
      const x = Math.min(width - label.width / 2 - 10, Math.max(label.width / 2 + 10, at.x));
      if (at.y < 10 || at.y > height - 10) continue;
      shown.push({ key: `band:${band.generation}`, kind: 'title', x, y: at.y - label.height, width: label.width, turn: 0, opacity: 1, scale: 1, rows: label.rows });
    }
    if (!names) return;
    const visible = new Map(shown.map((label) => [label.key, label]));
    for (const key of names.quads.keys()) {
      const label = visible.get(key);
      names.place(key, label ? { x: label.x, y: -label.y, z: 0, scale: label.scale } : { x: 0, y: 0, z: 0, scale: 0 });
    }
  }

  function paintNames() {
    const measure = host.measureText || guessWidth;
    const { text, background, muted } = { text: stage.colors.text, muted: stage.colors.text, background: options.dark ? '#17191D' : '#FFFFFF' };
    const make = (words, look) => {
      const { lines, size } = wrapName(words, { width: look.width, size: look.size, lines: look.lines, measure, weight: look.weight });
      const rows = lines.map((line, index) => ({ text: line, y: (index + 0.5) * NAME.line + 2, size, weight: look.weight, color: look.color, opacity: look.opacity, halo: background }));
      return { rows, icons: [], align: 'center', width: Math.max(1, ...rows.map((row) => measure(row.text, row.size, row.weight))) + 10, height: rows.length * NAME.line + 6 };
    };
    labels = new Map(layout.nodes.map((node) => [node.id, make(node.name, { width: NAME.width, size: NAME.size, lines: 2, weight: 500, color: text, opacity: 0.86 })]));
    if (options.showBands) {
      for (const band of layout.bands) {
        const title = options.title?.(band);
        if (title) labels.set(`band:${band.generation}`, make(title, { width: 260, size: 13, lines: 1, weight: 600, color: muted, opacity: 0.7 }));
      }
    }
    names?.build([...labels].filter(([, label]) => label.rows.length).map(([key, label]) => ({
      key, width: label.width, height: label.height, density: layout.nodes.length > 400 ? 1.4 : pixelRatio * 1.35, ops: (x, y, scale) => labelOps(label, x, y, scale),
    })));
  }

  // --- content --------------------------------------------------------------------------

  /**
   * Show a tree. Give any of:
   *   nodes, connections   as built by chartData/virtualTreeBuilder.js; a node may have a `photo`
   *   options              symbol, coloring, dark, rtl, showBands, orientation, hSpacing, vSpacing,
   *                        dof { enabled, focus, aperture, maxblur }, path [ids], title(band)
   */
  function update({ nodes, connections, options: next = {} }) {
    options = { ...options, ...next };
    if (nodes) data = { nodes, connections: connections || [] };
    if (!data) return;
    const key = JSON.stringify([options.orientation, options.hSpacing, options.vSpacing, options.rtl]);
    const moved = Boolean(nodes) || key !== layoutKey;
    if (moved) layout = layoutVirtualTree(data.nodes, data.connections, options);
    layoutKey = key;
    if (!layout.byId.has(selectedId)) selectedId = null;
    stage.selectedId = selectedId;
    stage.build({ layout, ...options });
    paintNames();
    const frameKey = `${layout.rootId}:${key}:${layout.nodes.length}`;
    if (framed !== frameKey && layout.nodes.length) {
      framed = frameKey;
      view.set(opening());
    }
    changed();
  }

  const changed = () => {
    on.camera?.({ ...view.state, zoomPercent: Math.round(view.state.zoom * 100) });
    invalidate();
  };

  const corners = () => layout.nodes.flatMap((node) => [
    { x: node.x - 0.8, y: node.y - 0.2, z: node.z }, { x: node.x + 0.8, y: node.y + 1.3, z: node.z },
  ]);
  const angles = (name) => {
    const [height, turn] = VIEWS[name] || VIEWS.iso;
    return { height, turn: options.rtl ? -turn : turn };
  };
  /** The whole tree, or as much around its root as leaves the people recognisable. */
  const opening = (name = options.view) => {
    const whole = view.fit(corners(), angles(name));
    const least = 0.5;
    if (whole.zoom >= least) return whole;
    const root = layout.byId.get(layout.rootId);
    const reach = (view.size.height / (least * 100)) * 0.22;
    const older = layout.bounds.maxY - root.y;
    const younger = root.y - layout.bounds.minY;
    const shift = layout.orientation === 'horizontal' ? 0 : reach * ((older - younger) / Math.max(1, older + younger));
    return { x: root.x, y: root.y + MIDDLE + shift, z: root.z, zoom: least, ...angles(name) };
  };

  function flyTo(target, seconds = 0.8) {
    const from = { ...view.state };
    const turn = (((target.turn ?? from.turn) - from.turn + 540) % 360) - 180;
    animate('camera', seconds, (t) => {
      const mixed = (key) => from[key] + ((target[key] ?? from[key]) - from[key]) * t;
      view.set({
        x: mixed('x'), y: mixed('y'), z: mixed('z'), height: mixed('height'), turn: from.turn + turn * t,
        zoom: from.zoom * ((target.zoom ?? from.zoom) / from.zoom) ** t,
      });
      changed();
    }, { easing: easeBoth });
  }

  // --- pointing -----------------------------------------------------------------------------

  /** The id of the person under a pixel, or null. */
  function pick(x, y) {
    if (!layout) return null;
    const label = shown.find((one) => one.kind === 'person' && Math.abs(x - one.x) <= one.width / 2 && y >= one.y && y <= one.y + one.rows.length * NAME.line * one.scale);
    if (label) return label.key;
    let best = null;
    let nearest = Infinity;
    for (const node of layout.nodes) {
      const at = view.project(node.x, node.y + MIDDLE, node.z);
      if (!at.scale || at.away >= nearest) continue;
      const reach = Math.max(12, at.scale * 0.5);
      if (Math.hypot(at.x - x, at.y - y) <= reach) { best = node.id; nearest = at.away; }
    }
    return best;
  }

  let tapped = null;
  let hovered = null;
  const input = createInput({
    camera: view,
    onStart: () => { loop.stop('glide'); loop.stop('camera'); },
    onMove: changed,
    onHover: (at) => {
      const id = at ? pick(at.x, at.y) : null;
      if (id === hovered) return;
      hovered = id;
      host.setCursor?.(id ? 'pointer' : 'grab');
      on.hover?.(id ? { id, ...at } : null);
    },
    onTap: ({ x, y }) => {
      tapped = pick(x, y);
      select(tapped);
      on.select?.(tapped);
    },
    /** Walk up to somebody. */
    onDoubleTap: ({ x, y }) => {
      const node = layout?.byId.get(tapped);
      if (node) flyTo({ x: node.x, y: node.y + MIDDLE, z: node.z, zoom: Math.max(1.4, view.state.zoom) });
      else zoomBy(1.6, x, y);
    },
    onGlide: ({ dx, dy }) => {
      const speed = Math.hypot(dx, dy);
      if (speed < 0.12) return;
      const cap = Math.min(1, 3 / speed) * 220;
      let last = 0;
      animate('glide', 0.9, (t) => {
        view.panBy(dx * cap * (t - last), dy * cap * (t - last));
        last = t;
        changed();
      });
    },
  });

  function zoomBy(factor, x = view.size.width / 2, y = view.size.height / 2) {
    const from = view.state.zoom;
    const target = Math.min(view.maxZoom, Math.max(view.minZoom, from * factor));
    animate('camera', 0.2, (t) => { view.about(x, y, { zoom: from * (target / from) ** t }); changed(); });
  }

  function select(id) {
    selectedId = id && layout?.byId.has(id) ? id : null;
    stage.buildHalo(selectedId);
    invalidate();
  }

  const STEPS = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

  return {
    update,
    resize(width, height, ratio = 1) {
      const first = view.size.width <= 1;
      pixelRatio = Math.min(2, Math.max(1, ratio));
      renderer.setPixelRatio?.(pixelRatio);
      renderer.setSize?.(width, height, false);
      view.resize(width, height);
      flat.right = width;
      flat.bottom = -height;
      flat.updateProjectionMatrix();
      if (first && layout?.nodes.length) view.set(opening());
      invalidate();
    },
    pointer: (event) => input.pointer(event),
    wheel: (event) => input.wheel(event),
    leave: () => input.leave(),
    /** Arrows move, with Shift they walk around the tree; + - 0 zoom. */
    key({ key, shift = false }) {
      if (key === '+' || key === '=') zoomBy(1.25);
      else if (key === '-' || key === '_') zoomBy(0.8);
      else if (key === '0') this.fit();
      else if (STEPS[key]) {
        const [x, y] = STEPS[key];
        if (shift) view.set({ turn: view.state.turn - x * 10, height: view.state.height + y * 6 });
        else view.panBy(x * 80, y * 80);
        changed();
      } else return false;
      return true;
    },
    select,
    zoomBy: (factor) => zoomBy(factor),
    fit: () => { if (layout?.nodes.length) flyTo(view.fit(corners())); },
    /** Look from 'iso', 'front', 'top', 'left' or 'right'. */
    lookFrom: (name) => { if (layout?.nodes.length) flyTo(opening(name)); },
    turnBy: (degrees) => flyTo({ turn: view.state.turn + degrees }, 0.4),
    pick,
    labels: () => shown,
    invalidate,
    render: () => { if (!loop.disposed) renderNow(); },
    pause(value = true) {
      stage.shadowsChanged = true;
      loop.pause(value);
    },
    setReducedMotion: (value) => { loop.motion = value ? 0 : 1; },
    camera: () => ({ ...view.state }),
    get layout() { return layout; },
    dispose() {
      loop.dispose();
      input.dispose();
      blur?.dispose();
      names?.clear();
      stage.dispose();
    },
  };
}
