/**
 * The interactive 3D tree as one object that any app can host.
 *
 * It knows nothing about pages: the host gives it a three.js renderer, the size
 * of the view, pointer and key events as plain numbers, and — where there is a
 * 2D canvas — a function that paints text. See README.md in this folder.
 */
import { CAMERA_ANGLES, MAX_ZOOM, TreeCamera } from './camera.js';
import { createInput } from './input.js';
import { birthYears, layoutTree, yearIn } from './layout.js';
import { LAYOUT_KEYS, LOOK } from './look.js';
import { makeColors, personColor } from './palette.js';
import { TreeStage } from './stage.js';
import { FOCUS, PIXELS_PER_UNIT, TEXT } from './units.js';

const MAX_PIXEL_RATIO = 2;
const ease = (t) => 1 - (1 - t) ** 3;
const smooth = (t) => t * t * (3 - 2 * t);

export function createTree3D(host) {
  const now = host.now || (() => (globalThis.performance ? globalThis.performance.now() : Date.now()));
  const requestFrame = host.requestFrame || globalThis.requestAnimationFrame?.bind(globalThis);
  const cancelFrame = host.cancelFrame || globalThis.cancelAnimationFrame?.bind(globalThis);
  const { renderer } = host;
  const on = host.on || {};
  const view = new TreeCamera();
  const stage = new TreeStage({ host, shadowSize: host.shadowSize });
  stage.onChange = () => { paintNames(); invalidate(); };

  let look = { ...LOOK };
  let data = null;
  let layout = null;
  let layoutKey = '';
  let lookKey = '';
  let selectedId = null;
  let hoveredId = null;
  let covered = 0;
  let pixelRatio = 1;
  let reducedMotion = false;
  let frame = 0;
  let disposed = false;
  let paused = false;
  let framed = null;
  const tweens = new Map();

  if (renderer.shadowMap) renderer.shadowMap.enabled = true;

  // --- drawing only when something changed ------------------------------------

  const invalidate = () => {
    if (!frame && !disposed && !paused) frame = requestFrame(draw);
  };

  function draw() {
    frame = 0;
    if (disposed || paused) return;
    const time = now();
    for (const [name, tween] of [...tweens]) {
      if (tween.start == null) tween.start = time;
      const t = tween.length > 0 ? Math.min(1, (time - tween.start) / tween.length) : 1;
      tween.step(tween.ease(t), time);
      if (t >= 1 && tweens.get(name) === tween) {
        tweens.delete(name);
        tween.done?.();
      }
    }
    renderNow();
    if (tweens.size) invalidate();
  }

  function renderNow() {
    const { x, y, zoom } = view.state;
    const reach = view.reach();
    stage.floor.follow(x, y, reach + 30);
    // Whole steps, so that shadows do not shimmer while zooming.
    stage.lights.follow(x, y, 2 ** (Math.ceil(Math.log2(Math.max(4, reach + 1)) * 4) / 4));
    if (layout) stage.placeTitles(titleView, look.keepTitlesInView);
    if (stage.names) stage.names.group.visible = zoom * PIXELS_PER_UNIT * TEXT.name > 2.5;
    renderer.render(stage.scene, view.camera);
    on.labels?.(labels());
    on.render?.(info());
  }

  /** From where to where a band can be seen, along x. */
  const titleView = (band) => {
    const { width } = view.size;
    const margin = 10;
    const middle = band.title.y + band.title.height / 2;
    const across = Math.cos((view.state.turn * Math.PI) / 180);
    const at = view.project((band.minX + band.maxX) / 2, middle);
    const scale = view.state.zoom * PIXELS_PER_UNIT * Math.max(0.2, Math.abs(across));
    const centre = (band.minX + band.maxX) / 2;
    return [centre + (margin - at.x) / scale, centre + (width - margin - at.x) / scale];
  };

  const animate = (name, seconds, step, { done, easing = ease } = {}) => {
    const length = reducedMotion || !look.motion || !requestFrame ? 0 : seconds * look.motion * 1000;
    if (!length) {
      tweens.delete(name);
      step(1);
      done?.();
      invalidate();
      return;
    }
    tweens.set(name, { start: null, length, step, done, ease: easing });
    invalidate();
  };

  // --- names are painted as sharp as the zoom needs ---------------------------------

  let sharpen = 0;
  const wantedDensity = () => Math.min(480, Math.max(110, view.state.zoom * PIXELS_PER_UNIT * pixelRatio * 1.05));
  const inView = (person, margin = 60) => {
    const at = view.project(person.x, person.y - 0.4);
    return at.x > -margin && at.y > -margin && at.x < view.size.width + margin && at.y < view.size.height + margin;
  };
  function paintNames() {
    if (!layout || !stage.names) return;
    const sharp = wantedDensity();
    const rough = Math.min(sharp, layout.people.length > 400 ? 90 : 120);
    stage.paintNames((person) => (!person || inView(person, 240) ? sharp : rough));
    stage.paintedAt = sharp;
  }
  const settle = () => {
    clearTimeout(sharpen);
    sharpen = setTimeout(() => {
      if (disposed || !layout || !stage.names) return;
      const sharp = wantedDensity();
      const blurred = layout.people.some((person) => inView(person, 0) && (stage.density.get(person.id) ?? sharp) < sharp * 0.72);
      if (!blurred) return;
      paintNames();
      invalidate();
    }, 160);
  };

  const cameraChanged = () => {
    if (layout) view.confine(layout.bounds);
    stage.setLean(view.state.height);
    settle();
    on.camera?.({ ...view.state, zoomPercent: Math.round(view.state.zoom * 100) });
    invalidate();
  };

  const flyTo = (target, seconds = 0.6, done) => {
    const from = { ...view.state };
    const turn = ((target.turn ?? from.turn) - from.turn + 540) % 360 - 180;
    animate('camera', seconds, (t) => {
      const mixed = (key) => from[key] + ((target[key] ?? from[key]) - from[key]) * t;
      view.set({
        x: mixed('x'), y: mixed('y'), height: mixed('height'), turn: from.turn + turn * t,
        zoom: from.zoom * ((target.zoom ?? from.zoom) / from.zoom) ** t,
      });
      cameraChanged();
    }, { done, easing: smooth });
  };

  const angles = (mode) => {
    const [height, turn] = CAMERA_ANGLES[mode] || CAMERA_ANGLES.topDownSlight;
    return { height, turn: look.rtl ? -turn : turn };
  };

  // --- content ------------------------------------------------------------------------

  /**
   * Show a tree. Give any of:
   *   graph, focusId   the family graph and who it is drawn around
   *   look             settings, see look.js
   *   describe(person) { name, details: [], marks: [{ path, color }], photo, living, ordinance }
   *   title(band)      { years, name } from { generation, years: { from, to } | null, count }
   *   expandedIds, selectedId, camera (a saved state)
   *   inset            pixels along the lower edge under the host's own buttons
   */
  function update(next) {
    if (next.look) look = { ...look, ...next.look };
    data = { ...(data || {}), ...next };
    if (next.selectedId !== undefined) selectedId = next.selectedId || null;
    if (next.inset !== undefined) view.inset = next.inset;
    if (!data.graph) return;

    const key = JSON.stringify([data.focusId, LAYOUT_KEYS.map((name) => look[name])]);
    const moved = !layout || key !== layoutKey || next.graph !== undefined;
    const before = layout;
    const previous = before && new Map(before.people.map((person) => [person.id, { ...stage.poses.get(person.id) }]));
    if (moved) layout = layoutTree(data.graph, data.focusId || data.graph.rootId, { ...look, labels: look.names, expandedIds: data.expandedIds });
    layoutKey = key;
    const hash = JSON.stringify(look);
    const turned = lookKey && lookKey !== hash && next.look?.camera !== undefined && JSON.parse(lookKey).camera !== look.camera;
    lookKey = hash;

    const colors = makeColors({
      dark: look.dark, bandColors: look.bandColors, bandCustom: look.bandCustom, lineColors: look.lineColors, lineCustom: look.lineCustom,
      ground: look.groundColor, groundCustom: look.groundCustom, lighting: look.lighting, bandStrength: look.bandStrength,
    });
    const sides = look.personColor === 'byPedigree' ? parentSides(data.graph, layout.rootId) : null;
    stage.build({
      layout,
      colors,
      look: { ...look, expandedIds: data.expandedIds },
      describe: (person) => {
        const text = data.describe?.(person) || { name: person.person?.fullName };
        const partnerSide = !person.blood && look.fadePartnerAncestors && person.generation < 0;
        return {
          ...text,
          color: personColor(person, colors, {
            mode: look.personColor, custom: look.personCustom, saturation: look.personSaturation * (partnerSide ? 0.4 : 1),
            side: sides?.get(person.id), born: yearIn(person.person?.birthDate), died: yearIn(person.person?.deathDate),
          }),
        };
      },
      titleOf: (band) => {
        const members = layout.people.filter((person) => person.generation === band.generation);
        const years = birthYears(members);
        return data.title?.({ generation: band.generation, years, count: members.length })
          || { years: years ? (years.from === years.to ? `${years.from}` : `${years.from} – ${years.to}`) : '', name: '' };
      },
    });
    tweens.delete('hover');
    if (hoveredId && !stage.byId.has(hoveredId)) {
      hoveredId = null;
      on.hover?.(null);
    }
    stage.setSelection(selectedId, hoveredId);
    view.fit(layout.bounds, view.state);

    const anchor = data.focusId || data.graph.rootId;
    if (framed == null) {
      const saved = data.camera;
      const opening = view.opening(layout.bounds, layout.people.find((person) => person.focus), angles(look.camera), data.legibleZoom);
      view.set(saved && Number.isFinite(saved.x) ? saved : opening);
    } else if (moved && before) {
      rearrange(previous, framed !== anchor);
    } else if (turned) {
      flyTo({ ...angles(look.camera) });
    }
    framed = anchor;
    data.camera = null;
    paintNames();
    cameraChanged();
  }

  /**
   * People who stay walk to their new places, new ones grow in, and lines and
   * bands come back when everybody has arrived.
   */
  function rearrange(previous, refocused) {
    const goals = new Map(layout.people.map((person) => [person.id, { ...stage.poses.get(person.id) }]));
    const focus = layout.people.find((person) => person.focus);
    const old = refocused ? previous.get(focus?.id) : null;
    // The new tree is laid out around the new focus person. Shift the view so
    // that this person does not jump, and let it travel from there.
    if (old && focus) {
      for (const pose of previous.values()) { pose.x += focus.x - old.x; pose.y += focus.y - old.y; }
      view.set({ x: view.state.x + focus.x - old.x, y: view.state.y + focus.y - old.y });
    }
    animate('people', 0.55, (t) => {
      for (const [id, goal] of goals) {
        const pose = stage.poses.get(id);
        if (!pose) continue;
        const from = previous.get(id);
        if (from) {
          pose.x = from.x + (goal.x - from.x) * t;
          pose.y = from.y + (goal.y - from.y) * t;
          pose.z = from.z + (goal.z - from.z) * t;
          pose.scale = 1;
        } else {
          pose.scale = Math.max(0.001, t);
        }
      }
      stage.pose();
      stage.fade(Math.max(0, t * 2 - 1));
      stage.glow.visible = t >= 1;
    }, { easing: smooth });
    if (refocused) {
      flyTo({ ...view.opening(layout.bounds, focus, { height: view.state.height, turn: view.state.turn }, Math.max(view.state.zoom, data.legibleZoom || 0)) }, 0.7);
    }
  }

  // --- who is where ----------------------------------------------------------------------

  /** { type: 'person' | 'pin', id } under a pixel, or null. */
  function pick(px, py) {
    if (!layout) return null;
    const unit = view.state.zoom * PIXELS_PER_UNIT;
    // A finger needs about 44 pixels whatever the zoom is.
    const slack = Math.max(0, 22 / unit - 0.2);
    let best = null;
    let bestDistance = Infinity;
    for (const pin of stage.pins) {
      const at = view.project(pin.x, pin.y, pin.z);
      const distance = Math.hypot(at.x - px, at.y - py) / unit;
      if (distance < 0.13 + Math.min(slack, 0.1) && distance < bestDistance) { best = { type: 'pin', id: pin.id, closes: pin.closes }; bestDistance = distance; }
    }
    if (best) return best;
    for (const person of layout.people) {
      const base = (stage.topOf.get(person.id) || 0) + (person.focus ? FOCUS.height : 0);
      const { m } = person;
      const low = view.unproject(px, py, base);
      const dx = low.x - person.x;
      const dy = low.y - person.y;
      const label = look.names && Math.abs(dx) <= person.labelWidth / 2 && dy <= -0.3 * m && dy >= -person.down;
      const plate = person.focus && person.plate && Math.hypot(dx, dy - person.plate.shift) <= person.plate.radius;
      let distance = label || plate ? 0.2 : Infinity;
      for (const height of [0.1, 0.32, 0.55]) {
        const hit = view.unproject(px, py, base + height * m);
        const d = Math.hypot((hit.x - person.x) / look.personWidth, (hit.y - person.y) * 1.2);
        if (d <= 0.36 * m + slack) distance = Math.min(distance, d / m);
      }
      if (distance < bestDistance) { best = { type: 'person', id: person.id }; bestDistance = distance; }
    }
    return best;
  }

  /** Where a person is drawn, in pixels, for a menu or a card beside them. */
  function locate(id) {
    const person = stage.byId?.get(id);
    if (!person) return null;
    const at = view.project(person.x, person.y, stage.topOf.get(id) || 0);
    return { ...at, size: person.m * view.state.zoom * PIXELS_PER_UNIT };
  }

  /**
   * Names and titles as screen positions, for hosts that cannot paint textures
   * and draw them as native text instead. Sizes are pixels.
   */
  function labels() {
    if (!layout || stage.names) return [];
    const unit = view.state.zoom * PIXELS_PER_UNIT;
    const found = [];
    const push = (label, key, x, y, z, opacity = 1) => {
      const at = view.project(x, y, z);
      const width = label.width * unit;
      if (at.x + width / 2 < 0 || at.x - width / 2 > view.size.width || at.y > view.size.height || at.y + label.height * unit < 0) return;
      found.push({
        key, kind: label.kind, x: at.x, y: at.y, width, turn: view.state.turn, opacity,
        rows: label.rows.map((row) => ({ text: row.text, y: row.y * unit, size: row.size * unit, weight: row.weight, color: row.color, opacity: row.opacity })),
      });
    };
    for (const person of layout.people) {
      const label = stage.labels.get(person.id);
      if (!label) continue;
      const pose = stage.poses.get(person.id);
      push(label, person.id, pose.x, pose.y - TEXT.top * person.m, pose.z + (person.focus ? FOCUS.height : 0), pose.scale);
    }
    for (const place of stage.titlePlaces || []) {
      push(place.label, `title:${place.generation}`, place.x + place.width / 2, place.y + place.height, stage.heights.get(place.generation) || 0);
    }
    return found;
  }

  // --- pointer, wheel, keys -----------------------------------------------------------------

  const hover = (at) => {
    const hit = at ? pick(at.x, at.y) : null;
    const id = hit?.type === 'person' ? hit.id : null;
    host.setCursor?.(hit ? 'pointer' : 'grab');
    if (id === hoveredId) {
      if (id) on.hover?.({ id, ...at });
      return;
    }
    const before = hoveredId;
    hoveredId = id;
    stage.setSelection(selectedId, hoveredId);
    const changed = new Set([before, id].filter(Boolean));
    const starts = new Map([...changed].map((one) => [one, { ...stage.poses.get(one) }]));
    animate('hover', 0.16, (t) => {
      for (const one of changed) {
        const pose = stage.poses.get(one);
        const from = starts.get(one);
        if (!pose || !from) continue;
        const up = one === id;
        pose.lift = from.lift + ((up && look.liftOnHover ? 0.16 : 0) - from.lift) * t;
        pose.grow = from.grow + ((up && look.liftOnHover ? 1.1 : 1) - from.grow) * t;
        pose.enlarge = (from.enlarge || 1) + ((up && look.enlargeNameOnHover ? 1.16 : 1) - (from.enlarge || 1)) * t;
      }
      stage.pose(changed);
    });
    on.hover?.(id ? { id, ...at } : null);
  };

  let tapped = null;
  const input = createInput({
    camera: view,
    onStart: () => { tweens.delete('glide'); tweens.delete('camera'); },
    onMove: () => {
      if (input.dragging) host.setCursor?.('grabbing');
      cameraChanged();
    },
    onHover: hover,
    onTap: ({ x, y }) => {
      const hit = pick(x, y);
      tapped = hit;
      if (hit?.type === 'pin') on.expand?.(hit.id);
      else on.select?.(hit?.id || null);
    },
    onDoubleTap: ({ x, y }) => {
      // Selecting may have moved the view: the first tap says who was meant.
      const hit = tapped;
      if (hit?.type === 'person') on.focus?.(hit.id);
      else if (!hit) {
        const held = view.unproject(x, y);
        const zoom = Math.min(MAX_ZOOM, view.state.zoom * 1.6);
        const k = 1 - view.state.zoom / zoom;
        flyTo({ x: view.state.x + (held.x - view.state.x) * k, y: view.state.y + (held.y - view.state.y) * k, zoom }, 0.3);
      }
    },
    onMenu: ({ x, y }) => {
      const hit = pick(x, y);
      if (hit?.type === 'person') on.menu?.({ id: hit.id, x, y });
    },
    onGlide: ({ dx, dy }) => {
      const speed = Math.hypot(dx, dy);
      if (speed < 0.12) return;
      const cap = Math.min(1, 3 / speed);
      let last = 0;
      const reach = 220;
      animate('glide', 0.9 / (look.motion || 1), (t) => {
        view.panBy(dx * cap * reach * (t - last), dy * cap * reach * (t - last));
        last = t;
        cameraChanged();
      });
    },
  });

  const STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  /** Returns true when the key was for the tree. */
  function key({ key: name, shift = false }) {
    if (!layout) return false;
    if (name === 'Enter') {
      if (!selectedId || selectedId === layout.rootId) return false;
      on.focus?.(selectedId);
      return true;
    }
    if (name === '+' || name === '=') { zoomBy(1.25); return true; }
    if (name === '-' || name === '_') { zoomBy(0.8); return true; }
    if (name === '0') { fit(); return true; }
    const step = STEPS[name];
    if (!step) return false;
    if (shift) {
      view.panBy(-step[0] * 80, -step[1] * 80);
      cameraChanged();
      return true;
    }
    const current = stage.byId.get(selectedId) || layout.people.find((person) => person.focus);
    const from = view.project(current.x, current.y);
    let best = null;
    let bestScore = Infinity;
    for (const person of layout.people) {
      if (person === current) continue;
      const at = view.project(person.x, person.y);
      const along = (at.x - from.x) * step[0] + (at.y - from.y) * step[1];
      const aside = Math.abs((at.x - from.x) * step[1] - (at.y - from.y) * step[0]);
      if (along <= 4) continue;
      const score = along + aside * 2.5;
      if (score < bestScore) { bestScore = score; best = person; }
    }
    if (best) on.select?.(best.id);
    return true;
  }

  // --- what the host calls ---------------------------------------------------------------------

  function resize(width, height, ratio = 1) {
    const first = view.size.width <= 1;
    pixelRatio = Math.min(MAX_PIXEL_RATIO, Math.max(1, ratio));
    renderer.setPixelRatio?.(pixelRatio);
    renderer.setSize?.(width, height, false);
    view.resize(width, height);
    if (layout) {
      view.fit(layout.bounds, view.state);
      if (first) reset(0);
    }
    settle();
    invalidate();
  }

  function zoomBy(factor) {
    const { width, height } = view.size;
    const target = Math.min(MAX_ZOOM, Math.max(view.minZoom, view.state.zoom * factor));
    let last = 0;
    const from = view.state.zoom;
    animate('camera', 0.18, (t) => {
      if (t === last) return;
      last = t;
      view.about(width / 2, height / 2, { zoom: from * (target / from) ** t });
      cameraChanged();
    });
  }

  /** Show the whole tree. */
  const fit = () => { if (layout) flyTo(view.fit(layout.bounds, view.state)); };
  /** Back to how it opened. */
  const reset = (seconds = 0.6) => {
    if (layout) flyTo(view.opening(layout.bounds, layout.people.find((person) => person.focus), angles(look.camera), data?.legibleZoom), seconds);
  };

  function select(id, { reveal = look.revealSelected, coveredBottom } = {}) {
    if (coveredBottom !== undefined) covered = coveredBottom;
    selectedId = id || null;
    stage.setSelection(selectedId, hoveredId);
    const person = stage.byId?.get(selectedId);
    const target = person && reveal ? view.reveal(person, covered) : null;
    if (target) flyTo(target, 0.45);
    invalidate();
  }

  function info() {
    const { render = {}, memory = {} } = renderer.info || {};
    return { calls: render.calls, triangles: render.triangles, textures: memory.textures, geometries: memory.geometries, people: layout?.people.length || 0 };
  }

  return {
    update,
    resize,
    pointer: (event) => input.pointer(event),
    wheel: (event) => input.wheel(event),
    leave: () => input.leave(),
    key,
    select,
    zoomBy,
    fit,
    reset: () => reset(),
    pick,
    locate,
    labels,
    info,
    invalidate,
    /** Draw this instant, for a picture of the view. */
    render: () => { if (!disposed) renderNow(); },
    setReducedMotion: (value) => { reducedMotion = Boolean(value); },
    /** Stop drawing while hidden or while the graphics context is lost. */
    pause: (value = true) => {
      paused = value;
      if (!paused) invalidate();
      else if (frame) { cancelFrame?.(frame); frame = 0; }
    },
    camera: () => ({ ...view.state }),
    get layout() { return layout; },
    dispose() {
      disposed = true;
      if (frame) cancelFrame?.(frame);
      clearTimeout(sharpen);
      tweens.clear();
      input.dispose();
      stage.dispose();
    },
  };
}

/** Which parent of the focus person each ancestor descends to. */
function parentSides(graph, rootId) {
  const sides = new Map();
  const above = (id, side) => {
    if (sides.has(id)) return;
    sides.set(id, side);
    for (const family of graph.families || []) if (family.children.includes(id)) family.parents.forEach((parent) => above(parent, side));
  };
  for (const family of graph.families || []) {
    if (!family.children.includes(rootId)) continue;
    family.parents.forEach((parent, index) => above(parent, index ? 'mother' : 'father'));
  }
  return sides;
}
