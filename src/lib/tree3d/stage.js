/**
 * The scene of the interactive tree: turns a layout (layout.js) into three.js
 * objects. Whatever there are many of is one object: all bands, all lines, all
 * heads, all names. A tree of 800 people is a few dozen draw calls.
 */
import * as THREE from 'three';
import { makeFloor, makeLights } from './floor.js';
import { ICONS } from './icons.js';
import { Sheets, labelOps } from './labels.js';
import { HAIR, MeshBuilder, addSlab, addTube, join, linear, loft, makeFigure, roundCorners } from './mesh.js';
import { luminance, mix } from './palette.js';
import { PIN, pinsOf } from './pins.js';
import { guessWidth, personLabel, titleLabel } from './text.js';
import { FOCUS, TEXT } from './units.js';

const LINE_RADIUS = 0.022;
/** Height of the lines above the band they run over. */
const LINE_LEVEL = 0.15;
const GENDERS = ['male', 'female', 'unknown'];
const genderOf = (person) => (person.person?.gender === 0 ? 'male' : person.person?.gender === 1 ? 'female' : 'unknown');
const PHOTO = { rectangle: { w: 0.62, h: 0.76, radius: 0.09 }, round: { w: 0.7, h: 0.7, radius: 0.35 } };

/** How high the top of a band is above the ground. */
export function bandHeight(style, generation, blood) {
  const level = Math.abs(generation);
  switch (style) {
    case 'none': return 0;
    case 'flat': return 0.02;
    case 'raised': return 0.12;
    case 'raisedProminent': return blood ? 0.25 : 0.12;
    case 'pedestal': return 0.15;
    case 'smallStairs': return 0.15 + level * 0.15;
    case 'smallStairsProminent': return 0.15 + level * (blood ? 0.15 : 0.06);
    case 'largeStairs': return 0.3 + level * 0.3;
    case 'largeStairsProminent': return 0.3 + level * (blood ? 0.3 : 0.12);
    default: return blood ? 0.3 : 0.15;
  }
}

export class TreeStage {
  constructor({ host, shadowSize }) {
    this.host = host;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color();
    this.floor = makeFloor();
    this.lights = makeLights({ shadowSize });
    this.scene.add(this.floor.mesh, this.lights.group);
    this.measure = host.measureText ? (text, size, weight) => host.measureText(text, size * 100, weight) / 100 : guessWidth;
    const paint = host.paint || null;
    this.names = paint ? new Sheets({ paint, order: 3 }) : null;
    this.titles = paint ? new Sheets({ paint, order: 2 }) : null;
    this.photos = paint ? new Sheets({ paint, order: 1 }) : null;
    for (const sheets of [this.titles, this.photos, this.names]) if (sheets) this.scene.add(sheets.group);
    this.solid = new THREE.Group();
    this.people = new THREE.Group();
    this.marks = new THREE.Group();
    this.glow = new THREE.Group();
    this.scene.add(this.solid, this.people, this.marks, this.glow);
    this.images = new Map();
    this.poses = new Map();
    this.pins = [];
    this.lean = 0;
    this.fadeMaterials = [];
  }

  // --- everything that depends on the layout and the look -------------------------

  build({ layout, look, colors, describe, titleOf }) {
    this.layout = layout;
    this.look = look;
    this.colors = colors;
    this.byId = new Map(layout.people.map((person) => [person.id, person]));
    this.describe = new Map(layout.people.map((person) => [person.id, describe(person)]));
    this.scene.background.copy(linear(colors.background));
    this.floor.set({ kind: look.ground, colors });
    this.lights.set({ colors, flat: look.lighting === 'flat', strength: look.lightStrength, shadowStrength: look.shadowStrength, shadowRadius: look.shadowRadius, shadowDistance: look.shadowDistance, shadowAngle: look.shadowAngle });

    this.heights = new Map(layout.bands.map((band) => [band.generation, bandHeight(look.bandStyle, band.generation, band.blood)]));
    this.topOf = new Map();
    for (const band of layout.bands) {
      for (const part of band.segments) {
        const top = bandHeight(look.bandStyle, band.generation, part.blood);
        for (const id of part.people) this.topOf.set(id, top);
      }
    }
    // The signs belong to the people of the previous tree.
    this.pins = [];
    this.pinParts = null;
    this.clearGroup(this.marks);
    this.clearGroup(this.solid);
    this.fadeMaterials = [];
    this.buildBands();
    this.solid.add(this.lineMesh(layout.lines.filter((line) => line.kind !== 'link'), 1));
    this.buildCoupleMarks();

    this.poses = new Map(layout.people.map((person) => [person.id, { x: person.x, y: person.y, z: this.topOf.get(person.id) || 0, scale: 1, lift: 0, grow: 1 }]));
    this.buildPeople();
    this.labels = new Map(layout.people.map((person) => [person.id, look.names ? personLabel(person, this.describe.get(person.id), colors, this.measure) : null]));
    this.titleLabels = layout.bands.filter((band) => band.title).map((band) => ({
      band, label: titleLabel(band.title, titleOf(band), colors.title(band.generation, band.blood), layout.options.rtl, this.measure),
    }));
    this.pickPins();
  }

  material(options, fades = true) {
    const material = new THREE.MeshLambertMaterial(options);
    if (fades) this.fadeMaterials.push(material);
    return material;
  }

  add(group, mesh, { cast = true, receive = true } = {}) {
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }

  buildBands() {
    const { layout, look, colors } = this;
    if (look.bandStyle === 'none') return;
    const mesh = new MeshBuilder();
    const floating = look.bandStyle.startsWith('raised');
    for (const band of layout.bands) {
      for (const part of band.segments) {
        const top = bandHeight(look.bandStyle, band.generation, part.blood);
        const blood = part.blood || !look.fadePartnerAncestors;
        const w = part.maxX - part.minX;
        const h = part.maxY - part.minY;
        addSlab(mesh, {
          ...part, top, bottom: floating ? top - 0.06 : 0, radius: Math.min(w / 6, h / 6, 0.25), bevel: 0.0175,
          color: colors.band(band.generation, blood), side: colors.bandSide(band.generation, blood),
        });
      }
    }
    this.add(this.solid, new THREE.Mesh(mesh.build(), this.material({ vertexColors: true })));
  }

  /** Height of the lines above the ground on one generation. */
  lineLevel(row) {
    const known = this.heights.get(row);
    if (known != null) return known + LINE_LEVEL;
    const nearest = [...this.heights.keys()].sort((a, b) => Math.abs(a - row) - Math.abs(b - row))[0];
    return (this.heights.get(nearest) || 0) + LINE_LEVEL;
  }

  lineMesh(lines, thicker, colorOf = null) {
    const { look, colors, layout } = this;
    const mesh = new MeshBuilder();
    const radius = Math.min(0.08, LINE_RADIUS * look.lineThickness * thicker);
    for (const line of lines) {
      const blood = line.people.every((id) => this.byId.get(id)?.blood) || line.people.some((id) => id === layout.rootId);
      const points = line.points.map(({ x, y, row }) => ({ x, y, z: this.lineLevel(row) }));
      addTube(mesh, roundCorners(points, line.kind === 'couple' ? 0.05 : 0.26), radius, colorOf || colors.line(line.row, line.childRow, blood));
    }
    const tubes = new THREE.Mesh(mesh.build(), this.material({ vertexColors: true }));
    tubes.castShadow = true;
    tubes.frustumCulled = false;
    return tubes;
  }

  /** Two linked rings above the bar of every couple. */
  buildCoupleMarks() {
    const { layout, colors, look } = this;
    const couples = layout.lines.filter((line) => line.mark);
    if (!couples.length || !look.coupleMarks) return;
    const ring = (x, y, z) => [new THREE.TorusGeometry(0.052, 0.011, 8, 28), x, y, z];
    const geometry = join([ring(-0.032, 0.018, 0.014), ring(0.032, -0.018, 0.024)]);
    const mesh = new THREE.InstancedMesh(geometry, this.material({ color: linear(colors.dark ? '#E8E3D6' : '#55585E') }), couples.length);
    const matrix = new THREE.Matrix4();
    couples.forEach((line, index) => {
      const m = Math.min(1, ...line.people.map((id) => this.byId.get(id)?.m ?? 1)) * 0.4 + 0.6;
      matrix.makeScale(m, m, m).setPosition(line.mark.x, line.mark.y, (this.heights.get(line.row) || 0) + 0.02);
      mesh.setMatrixAt(index, matrix);
    });
    this.add(this.solid, mesh);
  }

  // --- people ------------------------------------------------------------------------

  photoOf(person) {
    if (this.look.pictures === 'none') return null;
    const url = this.describe.get(person.id)?.photo;
    const entry = url ? this.images.get(url) : null;
    if (url && !entry) this.loadPhoto(url);
    return entry?.image ? entry : null;
  }

  loadPhoto(url) {
    if (!this.host.loadImage) return;
    this.images.set(url, { image: null });
    this.host.loadImage(url).then((image) => {
      this.images.set(url, { image });
      if (this.disposed || this.photoTimer) return;
      // Pictures come in one by one; show them in batches.
      this.photoTimer = setTimeout(() => {
        this.photoTimer = 0;
        if (this.disposed || !this.layout) return;
        this.buildPeople();
        this.onChange?.();
      }, 120);
    }).catch(() => {});
  }

  buildPeople() {
    const { layout, look, colors, describe } = this;
    this.clearGroup(this.people);
    this.parts = [];
    const smoothness = layout.people.length > 250 ? 0.5 : 1;
    const pictured = [];
    const figures = { male: [], female: [], unknown: [] };
    if (look.people) {
      for (const person of layout.people) {
        const photo = this.photoOf(person);
        if (photo) pictured.push({ person, photo });
        else figures[genderOf(person)].push(person);
      }
    }

    const instanced = (geometry, material, list, tint, pose) => {
      if (!list.length) { geometry.dispose(); material.dispose(); return; }
      const mesh = this.add(this.people, new THREE.InstancedMesh(geometry, material, list.length));
      if (tint) list.forEach((person, index) => mesh.setColorAt(index, linear(tint(person))));
      this.parts.push({ mesh, list, pose });
    };
    const shiny = (options) => new THREE.MeshPhongMaterial({ shininess: 28, specular: new THREE.Color(0.09, 0.09, 0.09), ...options });
    const personTint = (person) => describe.get(person.id).color;

    const plate = layout.people.filter((person) => person.focus && person.plate);
    if (plate.length) {
      const [person] = plate;
      const disc = loft([[0, 1, 1, 2], [0.7, 1, 1, 2], [1, 0.985, 0.985, 2]], 72);
      instanced(disc, new THREE.MeshLambertMaterial(), plate, () => (
        luminance(personTint(person)) > 0.9 ? '#ffffff' : colors.dark ? mix(personTint(person), '#101215', 0.68) : mix(personTint(person), '#ffffff', 0.8)
      ), 'plate');
    }
    for (const gender of GENDERS) {
      if (!figures[gender].length) continue;
      const solids = makeFigure(look.figure, gender, smoothness);
      instanced(solids.body, shiny(), figures[gender], personTint, 'figure');
      instanced(solids.skin, shiny({ color: linear(colors.skin) }), figures[gender], null, 'figure');
      if (solids.hair) instanced(solids.hair, shiny({ color: linear(HAIR[colors.dark ? 'dark' : 'light']) }), figures[gender], null, 'figure');
    }
    if (pictured.length) {
      const shape = PHOTO[look.pictures.startsWith('round') ? 'round' : 'rectangle'];
      const thick = look.pictures.endsWith('Raised') ? 0.16 : 0.07;
      const slab = new MeshBuilder();
      addSlab(slab, { minX: -shape.w / 2, maxX: shape.w / 2, minY: 0, maxY: shape.h, bottom: 0, top: thick, radius: shape.radius, bevel: 0.02, color: '#ffffff' });
      slab.color.length = 0;
      instanced(slab.build(), shiny(), pictured.map(({ person }) => person), personTint, 'photo');
      this.photoShape = { ...shape, thick, raised: look.pictures.endsWith('Raised') };
      const count = pictured.length;
      const density = Math.min(320, Math.max(96, Math.sqrt((3 * 2048 * 2048) / count) / 0.8));
      const border = 0.035;
      this.photos?.build(pictured.map(({ person, photo }) => {
        const width = shape.w - border * 2;
        const height = shape.h - border * 2;
        return {
          key: person.id, width, height, density,
          ops: (x, y, scale) => [{ type: 'image', image: photo.image, x, y, width: width * scale, height: height * scale, radius: Math.max(0.01, shape.radius - border) * scale }],
        };
      }));
    } else {
      this.photos?.clear();
    }
    const alive = look.highlightLiving ? layout.people.filter((person) => describe.get(person.id).living) : [];
    const halo = (color, list, size) => instanced(new THREE.TorusGeometry(size, 0.02, 8, 56), new THREE.MeshLambertMaterial({ color: linear(color) }), list, null, 'halo');
    halo(colors.dark ? '#5FD38D' : '#3DBE74', alive, 0.4);
    halo('#D9A93F', layout.people.filter((person) => describe.get(person.id).ordinance), 0.435);
    this.posed = false;
    this.pose();
  }

  /** Photos and names lean towards a camera that looks from low down. */
  setLean(cameraHeight) {
    const lean = (Math.max(0, 58 - cameraHeight) * 0.85 * Math.PI) / 180;
    if (Math.abs(lean - this.lean) < 0.01) return;
    this.lean = lean;
    this.pose();
  }

  /**
   * A picture must cover the line that ends under it, however small it is:
   * raised ones become as deep as that takes, thin ones float above it.
   */
  photoDepth(s) {
    const { thick, raised } = this.photoShape;
    const least = LINE_LEVEL + 0.05;
    return raised ? { depth: Math.max(s, least / thick), raise: 0 } : { depth: s, raise: Math.max(0, least - thick * s) };
  }

  /** Write everybody's place into the instances and labels. */
  pose(ids = null) {
    if (!this.layout) return;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const at = new THREE.Vector3();
    const size = new THREE.Vector3();
    const { look } = this;
    for (const { mesh, list, pose } of this.parts) {
      let touched = false;
      list.forEach((person, index) => {
        if (ids && !ids.has(person.id)) return;
        touched = true;
        const p = this.poses.get(person.id);
        const s = person.m * p.scale * p.grow;
        turn.identity();
        const base = p.z + (person.focus ? FOCUS.height : 0);
        if (pose === 'plate') {
          at.set(p.x, p.y + person.plate.shift, p.z);
          size.set(person.plate.radius * p.scale, person.plate.radius * p.scale, FOCUS.height);
        } else if (pose === 'halo') {
          at.set(p.x, p.y + 0.03 * s, base + 0.012);
          size.set(s, s, s);
        } else if (pose === 'photo') {
          turn.setFromAxisAngle(X, this.lean);
          const { depth, raise } = this.photoDepth(s);
          at.set(p.x, p.y + (0.02 - this.photoShape.h / 2) * s, base + p.lift + raise);
          size.set(s * look.personWidth, s, depth);
        } else {
          at.set(p.x, p.y - 0.04 * s, base + p.lift);
          size.set(s * look.personWidth, s, s);
        }
        matrix.compose(at, turn, size);
        mesh.setMatrixAt(index, matrix);
      });
      if (touched) mesh.instanceMatrix.needsUpdate = true;
    }
    for (const person of this.layout.people) {
      if (ids && !ids.has(person.id)) continue;
      const p = this.poses.get(person.id);
      const base = p.z + (person.focus ? FOCUS.height : 0);
      if (this.photos?.quads.has(person.id)) {
        const s = person.m * p.scale * p.grow;
        const { h } = this.photoShape;
        const { depth, raise } = this.photoDepth(s);
        const thick = this.photoShape.thick * depth;
        const inset = 0.035 * s;
        // The picture lies on the upper face of the slab, which leans with it.
        const foot = p.y + (0.02 - h / 2) * s;
        const y = foot + inset * Math.cos(this.lean) - (thick + 0.004) * Math.sin(this.lean);
        const z = base + p.lift + raise + inset * Math.sin(this.lean) + (thick + 0.004) * Math.cos(this.lean);
        this.photos.place(person.id, { x: p.x, y: y + (h - 0.07) * s, z, scale: s, lean: this.lean });
      }
      this.names?.place(person.id, { x: p.x, y: p.y - TEXT.top * person.m * p.scale, z: base + 0.008, scale: p.scale * (p.enlarge || 1), lean: this.lean });
    }
    if (!ids || this.pins.some((pin) => ids.has(pin.id))) this.placePins();
  }

  // --- names ------------------------------------------------------------------------------

  /**
   * Paint the names. `wanted(label)` is how many pixels a unit of it needs;
   * names on screen get what the zoom asks for, the rest a rough version.
   */
  paintNames(wanted) {
    if (!this.names) return;
    const items = [];
    this.density = new Map();
    for (const person of this.layout.people) {
      const label = this.labels.get(person.id);
      if (!label?.rows.length && !label?.icons.length) continue;
      const density = wanted(person);
      this.density.set(person.id, density);
      items.push({ key: person.id, width: label.width, height: label.height, density, ops: (x, y, scale) => labelOps(label, x, y, scale) });
    }
    const { colors } = this;
    for (const [key, icon] of [['pin:more', ICONS.more], ['pin:less', ICONS.less]]) {
      if (!this.pins.some((pin) => pin.key.startsWith(key))) continue;
      for (const pin of this.pins.filter((candidate) => candidate.key.startsWith(key))) {
        items.push({
          key: pin.key, width: 0.15, height: 0.15, density: Math.max(120, wanted(this.byId.get(pin.id))),
          ops: (x, y, scale) => [{ type: 'icon', path: icon, color: '#ffffff', x: x + 0.075 * scale, y: y + 0.075 * scale, size: 0.13 * scale, opacity: 1, bold: true }],
        });
      }
    }
    this.names.build(items);
    this.titles.build(this.titleLabels.map(({ band, label }) => ({
      key: band.generation, width: label.width, height: label.height, density: Math.max(140, wanted(null)),
      ops: (x, y, scale) => labelOps({ ...label, rows: label.rows.map((row) => ({ ...row, color: colors.title(band.generation, band.blood) })) }, x, y, scale),
    })));
    this.pose();
  }

  /** Slide the names of the generations along so that they stay in view. */
  placeTitles(view, keep) {
    const { rtl } = this.layout.options;
    this.titlePlaces = this.titleLabels.map(({ band, label }) => {
      const { title } = band;
      let x = rtl ? title.x + title.width - label.width : title.x;
      let moved = false;
      if (keep && title.slots.length) {
        const [from, to] = view(band);
        const inView = (slot) => {
          const min = Math.max(slot.min, from);
          const max = Math.min(slot.max, to);
          return max - min >= label.width ? (rtl ? max - label.width : min) : null;
        };
        if (x < from - 1e-3 || x + label.width > to + 1e-3) {
          const places = title.slots.map(inView).filter((place) => place != null);
          if (places.length) {
            x = rtl ? Math.max(...places) : Math.min(...places);
            moved = true;
          }
        }
      }
      const place = { generation: band.generation, x, y: title.y, width: label.width, height: label.height, moved, label };
      this.titles?.place(band.generation, { x: x + label.width / 2, y: title.y + label.height, z: (this.heights.get(band.generation) || 0) + 0.006 });
      return place;
    });
  }

  // --- marks: selection, further relatives, lit lines ------------------------------------------

  /** Little signs that somebody has relatives who are not drawn. */
  pickPins() {
    const { layout, look } = this;
    this.pins = [];
    if (look.furtherPeople) {
      const { older } = layout;
      const taken = new Set(layout.lines.filter((line) => line.kind === 'trunk' && line.people.length === 1).map((line) => line.people[0]));
      for (const person of layout.people) {
        const { older: parents, younger } = pinsOf(person, look.expandedIds?.has(person.id));
        const add = (key, sign, distance, aside = 0) => this.pins.push({
          key: `pin:${key}:${person.id}:${sign > 0 ? 'older' : 'younger'}`, id: person.id, closes: key === 'less', sign,
          dx: older.x * sign * distance + (older.x ? 0 : aside), dy: older.y * sign * distance + (older.x ? aside : 0),
          stem: Math.min(0.2, distance),
        });
        // Beside the text, not over it: past the end of whatever lies that way.
        const away = (sign) => {
          const { x, y } = { x: older.x * sign, y: older.y * sign };
          if (x) return person.half + 0.16;
          return y > 0 ? (person.focus ? person.plate.radius + person.plate.shift : 0.42 * person.m) + 0.16 : person.down + PIN.away;
        };
        if (parents) add('more', 1, away(1));
        if (younger) add(younger, -1, away(-1), younger === 'less' || taken.has(person.id) ? 0.26 : 0);
      }
    }
    this.buildPins();
  }

  buildPins() {
    this.clearGroup(this.marks);
    this.pinParts = null;
    if (!this.pins.length) return;
    const tint = (pin) => linear(mix(this.describe.get(pin.id).color, '#000000', this.colors.dark ? 0.15 : 0.42));
    const disc = new THREE.InstancedMesh(loft([[0, 0.095, 0.095, 2], [0.03, 0.1, 0.1, 2], [0.05, 0.09, 0.09, 2]], 28), this.material({}), this.pins.length);
    const stem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 8), this.material({}), this.pins.length);
    this.pins.forEach((pin, index) => { disc.setColorAt(index, tint(pin)); stem.setColorAt(index, tint(pin)); });
    this.pinParts = { disc: this.add(this.marks, disc), stem: this.add(this.marks, stem) };
    this.placePins();
  }

  placePins() {
    if (!this.pinParts) return;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    this.pins.forEach((pin, index) => {
      const p = this.poses.get(pin.id);
      const person = this.byId.get(pin.id);
      const z = p.z + 0.08;
      const s = p.scale;
      pin.x = p.x + pin.dx * s;
      pin.y = p.y + pin.dy * s;
      pin.z = z;
      const size = Math.max(0.8, person.m) * s;
      matrix.compose(new THREE.Vector3(pin.x, pin.y, z), turn.identity(), new THREE.Vector3(size, size, size));
      this.pinParts.disc.setMatrixAt(index, matrix);
      const length = Math.hypot(pin.dx, pin.dy) || 1;
      const back = pin.stem * s;
      const from = new THREE.Vector3(pin.x - (pin.dx / length) * back * 0.5, pin.y - (pin.dy / length) * back * 0.5, z + 0.02);
      turn.setFromUnitVectors(Y, new THREE.Vector3(pin.dx / length, pin.dy / length, 0));
      matrix.compose(from, turn, new THREE.Vector3(1, back, 1));
      this.pinParts.stem.setMatrixAt(index, matrix);
      this.names?.place(pin.key, { x: pin.x, y: pin.y + 0.075 * size, z: z + 0.052 * size, scale: size });
    });
    this.pinParts.disc.instanceMatrix.needsUpdate = true;
    this.pinParts.stem.instanceMatrix.needsUpdate = true;
  }

  /** A ring of dots around the selected person, and their lines lit up. */
  setSelection(selectedId, hoveredId) {
    this.clearGroup(this.glow);
    const person = this.byId?.get(selectedId);
    if (person) {
      const p = this.poses.get(person.id);
      const radius = person.focus ? person.plate.radius - 0.07 : Math.max(0.56 * person.m, (0.42 * person.m + person.down) / 2 + 0.06);
      const middle = person.focus ? person.plate.shift : 0.42 * person.m - radius + 0.02;
      const count = Math.max(18, Math.round(radius * 44));
      const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 12, 8), new THREE.MeshLambertMaterial({ color: linear(this.colors.accent) }), count);
      const matrix = new THREE.Matrix4();
      for (let index = 0; index < count; index += 1) {
        const angle = (index / count) * Math.PI * 2;
        matrix.makeTranslation(p.x + Math.cos(angle) * radius, p.y + middle + Math.sin(angle) * radius, p.z + (person.focus ? FOCUS.height : 0) + 0.03);
        dots.setMatrixAt(index, matrix);
      }
      this.add(this.glow, dots, { cast: false });
    }
    const lit = [selectedId, hoveredId].filter((id) => id && id !== this.layout?.rootId && this.byId?.has(id));
    if (!lit.length || !this.look.litLines) return;
    const lines = this.layout.lines.filter((line) => (
      (line.kind === 'link' && lit.includes(line.child)) || ((line.kind === 'couple' || line.kind === 'trunk') && line.people.some((id) => lit.includes(id)))
    ));
    if (lines.length) this.glow.add(this.lineMesh(lines, 1.7));
  }

  /** 0 = nothing but people, 1 = everything; used while the tree rearranges. */
  fade(amount) {
    for (const material of this.fadeMaterials) {
      material.transparent = amount < 1;
      material.opacity = amount;
      material.depthWrite = amount > 0.5;
    }
    this.titles?.opacity(amount);
    // What cannot be seen yet throws no shadow.
    for (const group of [this.solid, this.marks]) for (const part of group.children) part.castShadow = amount > 0.5;
  }

  // --- housekeeping -----------------------------------------------------------------------------

  clearGroup(group) {
    for (const child of [...group.children]) {
      group.remove(child);
      child.geometry?.dispose();
      child.dispose?.();
      child.material?.dispose();
      const index = this.fadeMaterials?.indexOf(child.material) ?? -1;
      if (index >= 0) this.fadeMaterials.splice(index, 1);
    }
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.photoTimer);
    for (const group of [this.solid, this.people, this.marks, this.glow]) this.clearGroup(group);
    for (const sheets of [this.names, this.titles, this.photos]) sheets?.clear();
    this.floor.dispose();
    this.lights.dispose();
    this.images.clear();
  }
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
