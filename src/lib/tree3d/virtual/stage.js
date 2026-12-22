/** The objects of the virtual tree: people, rings, lines, bands and light. */
import * as THREE from 'three';
import { HAIR, MeshBuilder, addSlab, join, linear, loft, makeFigure } from '../mesh.js';
import { generationColor, hex, hsv, makeColors, mix, personColor } from '../palette.js';
import { MIDDLE } from './layout.js';

const UP = new THREE.Vector3(0, 1, 0);
const CARD = { width: 0.72, height: 0.88 };
const LINE = { light: '#86CDCB', dark: '#4F9C9E' };
const GOLD = { light: '#B49A4C', dark: '#C9AE5C' };
const PATH = { light: '#E0A21B', dark: '#FFD166' };

export const SYMBOLS = ['sphere', 'rounded', 'circle', 'photo'];
export const COLORINGS = ['gender', 'generation', 'lastName', 'uniform'];

const lastName = (name) => {
  let hash = 0;
  for (const char of String(name || '').trim().split(/\s+/).at(-1) || '') hash = (hash * 31 + char.codePointAt(0)) % 360;
  return hash / 360;
};

function colorOf(node, coloring, colors) {
  if (coloring === 'uniform') return colors.unknown;
  if (coloring === 'generation') return hex(mix(generationColor(node.generation), colors.dark ? '#101215' : '#ffffff', 0.25));
  if (coloring === 'lastName') return hex(hsv(lastName(node.name), 0.45, colors.dark ? 0.82 : 0.93));
  return personColor({ person: { gender: node.gender } }, colors);
}

/** The figures of mesh.js stand on the XY plane; here Y is up. */
const upright = (geometry) => geometry.rotateX(-Math.PI / 2);

export class VirtualStage {
  constructor({ host, shadowSize = 2048 }) {
    this.host = host;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color();
    this.scene.fog = new THREE.Fog('#ffffff', 10, 100);
    this.sky = new THREE.HemisphereLight('#ffffff', '#ffffff', 2);
    this.lamp = new THREE.DirectionalLight('#ffffff', 1.4);
    this.lamp.castShadow = true;
    this.lamp.shadow.mapSize.set(shadowSize, shadowSize);
    this.lamp.shadow.bias = -0.0008;
    this.lamp.shadow.normalBias = 0.02;
    this.lamp.shadow.radius = 5;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.16 }));
    this.ground.receiveShadow = true;
    this.people = new THREE.Group();
    this.lines = new THREE.Group();
    this.bands = new THREE.Group();
    this.halo = new THREE.Group();
    this.scene.add(this.sky, this.lamp, this.lamp.target, this.ground, this.bands, this.lines, this.people, this.halo);
    this.images = new Map();
    this.pictures = new Map();
    this.yaw = 0;
  }

  build({ layout, symbol, coloring, dark, showBands, path }) {
    this.layout = layout;
    this.options = { symbol, coloring, dark };
    this.colors = makeColors({ dark });
    this.tone = dark ? 'dark' : 'light';
    const background = linear(dark ? '#17191D' : '#FFFFFF');
    this.scene.background.copy(background);
    this.scene.fog.color.copy(background);
    this.sky.color.set('#ffffff');
    this.sky.groundColor.copy(linear(dark ? '#8C93A0' : '#D9DCE2'));
    this.ground.material.opacity = dark ? 0.4 : 0.16;
    this.setPath(path);
    this.buildBands(showBands);
    this.buildPeople();
  }

  setPath(path = []) {
    this.path = new Set(path);
    this.buildLines();
    this.buildHalo();
  }

  // --- people ----------------------------------------------------------------------

  buildPeople() {
    this.clear(this.people);
    for (const texture of this.pictures.values()) texture.dispose();
    this.pictures.clear();
    this.parts = [];
    const { layout, colors } = this;
    const { symbol, coloring } = this.options;
    const smoothness = layout.nodes.length > 200 ? 0.4 : layout.nodes.length > 40 ? 0.6 : 1;
    const tint = (node) => linear(colorOf(node, coloring, colors));
    const shiny = (options) => new THREE.MeshPhongMaterial({ shininess: 24, specular: new THREE.Color(0.08, 0.08, 0.08), ...options });
    const instanced = (geometry, material, nodes, tinted = true) => {
      const mesh = new THREE.InstancedMesh(geometry, material, nodes.length);
      if (tinted) nodes.forEach((node, index) => mesh.setColorAt(index, tint(node)));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.people.add(mesh);
      this.parts.push({ mesh, nodes });
    };

    if (symbol === 'photo') {
      const pictured = [];
      const figures = { male: [], female: [], unknown: [] };
      for (const node of layout.nodes) {
        if (this.imageOf(node.photo)) pictured.push(node);
        else figures[node.gender === 0 ? 'male' : node.gender === 1 ? 'female' : 'unknown'].push(node);
      }
      for (const [gender, nodes] of Object.entries(figures)) {
        if (!nodes.length) continue;
        const solids = makeFigure('cartoon', gender, smoothness);
        instanced(upright(solids.body), shiny(), nodes);
        instanced(upright(solids.skin), shiny({ color: linear(colors.skin) }), nodes, false);
        if (solids.hair) instanced(upright(solids.hair), shiny({ color: linear(HAIR[this.tone]) }), nodes, false);
      }
      if (pictured.length) {
        const plinth = new MeshBuilder();
        addSlab(plinth, { minX: -0.5, maxX: 0.5, minY: -0.17, maxY: 0.17, bottom: 0, top: 0.13, radius: 0.02, bevel: 0.012, color: '#ffffff' });
        plinth.color.length = 0;
        instanced(upright(plinth.build()), shiny(), pictured);
        for (const node of pictured) this.addPicture(node);
      }
    } else if (symbol === 'rounded') {
      const box = new MeshBuilder();
      addSlab(box, { minX: -0.36, maxX: 0.36, minY: -0.36, maxY: 0.36, bottom: -0.2, top: 0.2, radius: 0.16, bevel: 0.06, color: '#ffffff' });
      box.color.length = 0;
      instanced(box.build().translate(0, MIDDLE, 0), shiny(), layout.nodes);
    } else if (symbol === 'circle') {
      instanced(loft([[-0.05, 0.38, 0.38, 2], [0.04, 0.38, 0.38, 2], [0.05, 0.365, 0.365, 2]], 40).translate(0, MIDDLE, 0), shiny(), layout.nodes);
    } else {
      instanced(new THREE.SphereGeometry(0.37, Math.round(28 * smoothness), Math.round(20 * smoothness)).translate(0, MIDDLE, 0), shiny(), layout.nodes);
    }
    this.pose();
  }

  /** The picture stands on its plinth, a little to the back of it. */
  addPicture(node) {
    const image = this.imageOf(node.photo);
    let texture = this.pictures.get(node.photo);
    if (!texture) {
      texture = new THREE.Texture(image);
      texture.colorSpace = THREE.SRGBColorSpace;
      // Fill the card, leaning to the upper part where faces are.
      const w = image.naturalWidth || image.width || 1;
      const h = image.naturalHeight || image.height || 1;
      const wanted = CARD.width / CARD.height;
      if (w / h > wanted) {
        texture.repeat.set(wanted / (w / h), 1);
        texture.offset.set((1 - texture.repeat.x) / 2, 0);
      } else {
        texture.repeat.set(1, w / h / wanted);
        texture.offset.set(0, (1 - texture.repeat.y) * 0.7);
      }
      texture.needsUpdate = true;
      this.pictures.set(node.photo, texture);
    }
    const front = new THREE.MeshBasicMaterial({ map: texture });
    const card = new THREE.Mesh(new THREE.PlaneGeometry(CARD.width, CARD.height).translate(0, 0.13 + CARD.height / 2, 0), front);
    card.material.side = THREE.DoubleSide;
    card.castShadow = true;
    this.people.add(card);
    this.parts.push({ card, nodes: [node] });
  }

  imageOf(url) {
    if (!url) return null;
    if (!this.images.has(url) && this.host.loadImage) {
      this.images.set(url, null);
      this.host.loadImage(url).then((image) => {
        this.images.set(url, image);
        if (this.disposed || this.timer) return;
        // Pictures come in one by one; show them in batches.
        this.timer = setTimeout(() => {
          this.timer = 0;
          if (this.disposed || !this.layout) return;
          this.buildPeople();
          this.onChange?.();
        }, 120);
      }).catch(() => {});
    }
    return this.images.get(url) || null;
  }

  /** Everybody turns to the viewer, whichever side one walks to. */
  face(turn) {
    const yaw = (turn * Math.PI) / 180;
    if (Math.abs(yaw - this.yaw) < 0.02) return;
    this.yaw = yaw;
    this.pose();
  }

  pose() {
    this.shadowsChanged = true;
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion().setFromAxisAngle(UP, this.yaw);
    const one = new THREE.Vector3(1, 1, 1);
    const at = new THREE.Vector3();
    for (const { mesh, card, nodes } of this.parts || []) {
      if (card) {
        card.position.set(nodes[0].x, nodes[0].y, nodes[0].z);
        card.quaternion.copy(turn);
        continue;
      }
      nodes.forEach((node, index) => mesh.setMatrixAt(index, matrix.compose(at.set(node.x, node.y, node.z), turn, one)));
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  // --- rings and lines ----------------------------------------------------------------

  buildLines() {
    this.clear(this.lines);
    const { layout, tone } = this;
    const plain = [];
    const lit = [];
    const rings = { plain: [], lit: [] };
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    const line = (list, a, b, trimA, trimB, radius) => {
      from.set(a.x, a.y, a.z);
      to.set(b.x, b.y, b.z);
      const way = to.clone().sub(from);
      const length = way.length();
      if (length <= trimA + trimB + 0.05) return;
      way.divideScalar(length);
      list.push({ from: from.clone().addScaledVector(way, trimA), to: to.clone().addScaledVector(way, -trimB), radius });
    };
    const middle = (node) => ({ x: node.x, y: node.y + MIDDLE, z: node.z });
    for (const union of layout.unions) {
      const parents = union.parents.map((id) => layout.byId.get(id));
      const parentsLit = union.parents.filter((id) => this.path.has(id));
      const childLit = union.children.some((id) => this.path.has(id));
      const hub = union.ring || middle(parents[0]);
      if (union.ring) {
        (parentsLit.length && (parentsLit.length > 1 || childLit) ? rings.lit : rings.plain).push(union.ring);
        for (const parent of parents) {
          const on = this.path.has(parent.id) && (parentsLit.length > 1 || childLit);
          line(on ? lit : plain, hub, middle(parent), 0.31, 0.4, on ? 0.045 : 0.032);
        }
      }
      for (const id of union.children) {
        const on = this.path.has(id) && parentsLit.length > 0;
        line(on ? lit : plain, hub, middle(layout.byId.get(id)), union.ring ? 0.38 : 0.62, 0.66, on ? 0.045 : 0.028);
      }
    }
    const tube = (list, color) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8), new THREE.MeshLambertMaterial({ color: linear(color) }), list.length);
      const matrix = new THREE.Matrix4();
      const turn = new THREE.Quaternion();
      list.forEach((piece, index) => {
        const way = piece.to.clone().sub(piece.from);
        const length = way.length();
        turn.setFromUnitVectors(UP, way.divideScalar(length));
        matrix.compose(piece.from.clone().add(piece.to).multiplyScalar(0.5), turn, new THREE.Vector3(piece.radius, length, piece.radius));
        mesh.setMatrixAt(index, matrix);
      });
      this.place(this.lines, mesh);
    };
    tube(plain, LINE[tone]);
    tube(lit, PATH[tone]);
    for (const [kind, list] of Object.entries(rings)) {
      if (!list.length) continue;
      const color = kind === 'lit' ? PATH[tone] : GOLD[tone];
      const mesh = new THREE.InstancedMesh(
        new THREE.TorusGeometry(0.27, 0.045, 12, 40).rotateY(0.5),
        new THREE.MeshPhongMaterial({ color: linear(color), shininess: 70, specular: new THREE.Color(0.5, 0.45, 0.3) }), list.length,
      );
      const matrix = new THREE.Matrix4();
      list.forEach((ring, index) => mesh.setMatrixAt(index, matrix.makeTranslation(ring.x, ring.y, ring.z)));
      this.place(this.lines, mesh);
    }
  }

  /** Discs under the people on the shown path and under the selected one. */
  buildHalo(selectedId = this.selectedId) {
    this.selectedId = selectedId;
    this.clear(this.halo);
    const nodes = [...new Set([...this.path, selectedId])].map((id) => this.layout?.byId.get(id)).filter(Boolean);
    if (!nodes.length) return;
    const mesh = new THREE.InstancedMesh(
      join([[new THREE.TorusGeometry(0.6, 0.03, 8, 48).rotateX(Math.PI / 2)]]), new THREE.MeshLambertMaterial(), nodes.length,
    );
    const matrix = new THREE.Matrix4();
    nodes.forEach((node, index) => {
      mesh.setMatrixAt(index, matrix.makeTranslation(node.x, node.y + 0.02, node.z));
      mesh.setColorAt(index, linear(this.path.has(node.id) ? PATH[this.tone] : this.colors.accent));
    });
    this.place(this.halo, mesh);
  }

  /** A pane of glass under each generation. */
  buildBands(show) {
    this.clear(this.bands);
    if (!show) return;
    const standing = this.layout.orientation === 'horizontal';
    for (const band of this.layout.bands) {
      const [width, height, depth] = [band.maxX - band.minX + 0.6, band.maxY - band.minY + 0.6, band.maxZ - band.minZ + 0.6];
      const glass = new THREE.Mesh(
        standing ? new THREE.BoxGeometry(0.04, height, depth) : new THREE.BoxGeometry(width, 0.04, depth),
        new THREE.MeshBasicMaterial({ color: linear(this.colors.band(band.generation)), transparent: true, opacity: this.colors.dark ? 0.45 : 0.6, depthWrite: false }),
      );
      const [x, y, z] = [(band.minX + band.maxX) / 2, (band.minY + band.maxY) / 2, (band.minZ + band.maxZ) / 2];
      glass.position.set(standing ? band.minX - 0.1 : x, standing ? y : band.minY - 0.04, z);
      this.bands.add(glass);
    }
  }

  // --- light ------------------------------------------------------------------------------

  /** Spend the shadow map and the haze on what is being looked at. */
  follow({ x, z }, distance, height) {
    const { bounds } = this.layout;
    const floor = bounds.minY - 1.1;
    const size = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ, 8);
    this.ground.position.set((bounds.minX + bounds.maxX) / 2, floor, (bounds.minZ + bounds.maxZ) / 2);
    this.ground.scale.set(size * 4, 1, size * 4);
    this.ground.visible = height > 0;
    const wanted = Math.min(size * 0.75 + 4, distance * 0.9 + 6);
    const { camera } = this.lamp.shadow;
    const reach = Math.abs(camera.right - wanted) > camera.right * 0.2 ? wanted : camera.right;
    const step = (value) => Math.round(value / (reach * 0.3)) * reach * 0.3;
    const tall = bounds.maxY - floor;
    const { lamp } = this;
    const before = lamp.target.position.clone();
    lamp.target.position.set(Math.min(bounds.maxX, Math.max(bounds.minX, step(x))), floor, Math.min(bounds.maxZ, Math.max(bounds.minZ, step(z))));
    lamp.position.copy(lamp.target.position).add(new THREE.Vector3(tall * 0.12 + 1, tall + 12, tall * 0.18 + 2));
    if (!before.equals(lamp.target.position)) this.shadowsChanged = true;
    if (camera.right !== reach || camera.far !== tall * 1.2 + 24) {
      this.shadowsChanged = true;
      camera.left = -reach;
      camera.right = reach;
      camera.top = reach;
      camera.bottom = -reach;
      camera.near = 1;
      camera.far = tall * 1.2 + 24;
      camera.updateProjectionMatrix();
    }
    this.scene.fog.near = distance * 1.1;
    this.scene.fog.far = distance * 2.4 + size * 0.8;
  }

  // --- housekeeping -------------------------------------------------------------------------

  place(group, mesh) {
    this.shadowsChanged = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  clear(group) {
    for (const child of [...group.children]) {
      group.remove(child);
      child.geometry?.dispose();
      child.material?.dispose();
      child.dispose?.();
    }
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
    for (const group of [this.people, this.lines, this.bands, this.halo]) this.clear(group);
    for (const texture of this.pictures.values()) texture.dispose();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.lamp.shadow.map?.dispose?.();
    this.lamp.dispose();
    this.images.clear();
  }
}
