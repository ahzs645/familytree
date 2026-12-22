/**
 * Shapes made in code: slabs for the bands, tubes for the lines and the little
 * figures. Everything is modelled here from simple solids; no model files.
 */
import * as THREE from 'three';
import { rgb } from './palette.js';

/** Collects triangles with a colour per corner into one geometry. */
export class MeshBuilder {
  constructor() {
    this.position = [];
    this.normal = [];
    this.color = [];
    this.index = [];
  }

  vertex(x, y, z, nx, ny, nz, color) {
    this.position.push(x, y, z);
    this.normal.push(nx, ny, nz);
    if (color) this.color.push(color.r, color.g, color.b);
    return this.position.length / 3 - 1;
  }

  /** Join two rings of vertices (index arrays of equal length) with a skin. */
  skin(a, b, closed) {
    const count = closed ? a.length : a.length - 1;
    for (let i = 0; i < count; i += 1) {
      const j = (i + 1) % a.length;
      this.index.push(a[i], a[j], b[j], a[i], b[j], b[i]);
    }
  }

  fan(ring) {
    for (let i = 1; i < ring.length - 1; i += 1) this.index.push(ring[0], ring[i], ring[i + 1]);
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    if (this.color.length) geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    geometry.setIndex(this.index);
    return geometry;
  }
}

export const linear = (color) => new THREE.Color().setRGB(...rgb(color), THREE.SRGBColorSpace);

const roundedRing = (minX, minY, maxX, maxY, radius, steps = 7) => {
  const r = Math.max(0.001, Math.min(radius, (maxX - minX) / 2, (maxY - minY) / 2));
  const ring = [];
  for (const [cx, cy, start] of [[maxX - r, maxY - r, 0], [minX + r, maxY - r, 1], [minX + r, minY + r, 2], [maxX - r, minY + r, 3]]) {
    for (let i = 0; i <= steps; i += 1) {
      const angle = ((start + i / steps) * Math.PI) / 2;
      ring.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r, nx: Math.cos(angle), ny: Math.sin(angle) });
    }
  }
  return ring;
};

/**
 * A slab with rounded corners and a soft upper edge. `lip` is how much of its
 * top part keeps the colour of the top; below that it takes the side colour.
 */
export function addSlab(mesh, { minX, minY, maxX, maxY, bottom, top, radius, bevel = 0.02, lip = 0.06, color, side = color }) {
  const height = top - bottom;
  const b = Math.min(bevel, height / 2);
  const upper = linear(color);
  const lower = linear(side);
  const outer = roundedRing(minX, minY, maxX, maxY, radius);
  const ringAt = (inset, z, slope, tint) => outer.map((p) => (
    mesh.vertex(p.x - p.nx * inset, p.y - p.ny * inset, z, p.nx * Math.cos(slope), p.ny * Math.cos(slope), Math.sin(slope), tint)
  ));
  const edge = [];
  for (let i = 0; i <= 3; i += 1) {
    const angle = (i / 3) * (Math.PI / 2);
    edge.push(ringAt(b * (1 - Math.cos(angle)), top - b + b * Math.sin(angle), angle, upper));
  }
  for (let i = 1; i < edge.length; i += 1) mesh.skin(edge[i - 1], edge[i], true);
  const cap = outer.map((p) => mesh.vertex(p.x - p.nx * b, p.y - p.ny * b, top, 0, 0, 1, upper));
  mesh.fan(cap);
  const split = Math.max(bottom, top - Math.max(b, lip));
  const wall = ringAt(0, split, 0, upper);
  mesh.skin(wall, edge[0], true);
  if (split > bottom + 1e-6) {
    const from = ringAt(0, bottom, 0, lower);
    const to = ringAt(0, split, 0, lower);
    mesh.skin(from, to, true);
  }
}

/** Points along a polyline whose corners are turned into arcs. */
export function roundCorners(points, radius) {
  const path = [new THREE.Vector3(points[0].x, points[0].y, points[0].z)];
  for (let i = 1; i < points.length - 1; i += 1) {
    const before = new THREE.Vector3().subVectors(points[i - 1], points[i]);
    const after = new THREE.Vector3().subVectors(points[i + 1], points[i]);
    const a = before.length();
    const b = after.length();
    if (a < 1e-6 || b < 1e-6) continue;
    before.divideScalar(a);
    after.divideScalar(b);
    const corner = new THREE.Vector3(points[i].x, points[i].y, points[i].z);
    if (before.dot(after) < -0.999) { path.push(corner); continue; }
    const r = Math.min(radius, i === 1 ? a : a / 2, i === points.length - 2 ? b : b / 2);
    const start = corner.clone().addScaledVector(before, r);
    const end = corner.clone().addScaledVector(after, r);
    for (let step = 0; step <= 8; step += 1) {
      const t = step / 8;
      // A quarter of a circle for the right angles the lines turn in.
      const s = 1 - Math.sin((t * Math.PI) / 2);
      const c = 1 - Math.cos((t * Math.PI) / 2);
      path.push(new THREE.Vector3(
        corner.x + (start.x - corner.x) * s + (end.x - corner.x) * c,
        corner.y + (start.y - corner.y) * s + (end.y - corner.y) * c,
        corner.z + (start.z - corner.z) * s + (end.z - corner.z) * c,
      ));
    }
  }
  const last = points.at(-1);
  path.push(new THREE.Vector3(last.x, last.y, last.z));
  return path.filter((point, index) => !index || point.distanceToSquared(path[index - 1]) > 1e-10);
}

/** A round tube along a path, with closed ends. */
export function addTube(mesh, path, radius, color, sides = 7) {
  if (path.length < 2) return;
  const tint = linear(color);
  const dir = new THREE.Vector3();
  const up = new THREE.Vector3(0, 0, 1);
  const across = new THREE.Vector3();
  const over = new THREE.Vector3();
  const n = new THREE.Vector3();
  const rings = path.map((point, index) => {
    const a = path[Math.max(0, index - 1)];
    const b = path[Math.min(path.length - 1, index + 1)];
    dir.subVectors(b, a).normalize();
    across.crossVectors(dir, Math.abs(dir.z) > 0.99 ? n.set(0, 1, 0) : up).normalize();
    over.crossVectors(across, dir).normalize();
    const ring = [];
    for (let side = 0; side < sides; side += 1) {
      const angle = (side / sides) * Math.PI * 2;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      n.set(across.x * c + over.x * s, across.y * c + over.y * s, across.z * c + over.z * s);
      ring.push(mesh.vertex(point.x + n.x * radius, point.y + n.y * radius, point.z + n.z * radius, n.x, n.y, n.z, tint));
    }
    return ring;
  });
  for (let i = 1; i < rings.length; i += 1) mesh.skin(rings[i], rings[i - 1], true);
  mesh.fan(rings[0]);
  mesh.fan([...rings.at(-1)].reverse());
}

// --- figures -----------------------------------------------------------------

/** 1 = smooth close up; a crowd is built coarser, see makeFigure. */
let detail = 1;
const round = (count) => Math.max(8, Math.round(count * detail));

/** Merge parts into one geometry; each part is [geometry, x, y, z, rx?]. */
export function join(parts) {
  const mesh = new MeshBuilder();
  const matrix = new THREE.Matrix4();
  const turn = new THREE.Matrix3();
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  for (const [geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0] of parts) {
    matrix.makeRotationFromEuler(new THREE.Euler(rx, ry, 0)).setPosition(x, y, z);
    turn.getNormalMatrix(matrix);
    const { position, normal: normals } = geometry.attributes;
    const base = mesh.position.length / 3;
    for (let i = 0; i < position.count; i += 1) {
      point.fromBufferAttribute(position, i).applyMatrix4(matrix);
      normal.fromBufferAttribute(normals, i).applyMatrix3(turn).normalize();
      mesh.vertex(point.x, point.y, point.z, normal.x, normal.y, normal.z);
    }
    if (geometry.index) for (let i = 0; i < geometry.index.count; i += 1) mesh.index.push(base + geometry.index.getX(i));
    else for (let i = 0; i < position.count; i += 1) mesh.index.push(base + i);
    geometry.dispose();
  }
  return mesh.build();
}

/**
 * A solid standing on z = 0 whose cross-section is a rounded box: `profile` is
 * a list of [z, half width, half depth, squareness]. The bodies are made of it.
 */
export function loft(profile, sides = round(28)) {
  const mesh = new MeshBuilder();
  const at = (ring, side) => {
    const [z, w, d, p = 2.4] = ring;
    const angle = (side / sides) * Math.PI * 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const scale = (Math.abs(c) ** p + Math.abs(s) ** p) ** (-1 / p);
    return new THREE.Vector3(c * scale * w, s * scale * d, z);
  };
  const rings = profile.map((ring, index) => {
    const before = profile[Math.max(0, index - 1)];
    const after = profile[Math.min(profile.length - 1, index + 1)];
    return Array.from({ length: sides }, (_, side) => {
      const here = at(ring, side);
      const along = at(after, side).sub(at(before, side));
      const round = at(ring, side + 0.5).sub(at(ring, side - 0.5));
      const n = round.cross(along).normalize();
      if (!Number.isFinite(n.x) || n.lengthSq() < 0.5) n.set(0, 0, index ? 1 : -1);
      return mesh.vertex(here.x, here.y, here.z, n.x, n.y, n.z);
    });
  });
  for (let i = 1; i < rings.length; i += 1) mesh.skin(rings[i - 1], rings[i], true);
  const [first, last] = [profile[0], profile.at(-1)];
  mesh.fan(Array.from({ length: sides }, (_, side) => { const p = at(first, sides - side); return mesh.vertex(p.x, p.y, p.z, 0, 0, -1); }));
  mesh.fan(Array.from({ length: sides }, (_, side) => { const p = at(last, side); return mesh.vertex(p.x, p.y, p.z, 0, 0, 1); }));
  return mesh.build();
}

const ball = (radius, sx = 1, sy = 1, sz = 1) => {
  const sphere = new THREE.SphereGeometry(radius, round(24), round(18));
  sphere.rotateX(Math.PI / 2).scale(sx, sy, sz);
  sphere.computeVertexNormals();
  return sphere;
};

/** Upper part of a ball, for hair and caps: everything above `from` (0 to 1). */
const cap = (radius, from) => new THREE.SphereGeometry(radius, round(24), round(14), 0, Math.PI * 2, 0, Math.PI * from).rotateX(Math.PI / 2);

const domed = (w, d, z, height, p = 2.6, steps = Math.round(3 + 3 * detail)) => Array.from({ length: steps + 1 }, (_, i) => {
  const t = (i / steps) * (Math.PI / 2);
  return [z + Math.sin(t) * height, Math.max(0.004, w * Math.cos(t) ** 0.72), Math.max(0.004, d * Math.cos(t) ** 0.72), p - 0.5 * (i / steps)];
});

const slabOf = (outline, thickness) => {
  const geometry = new THREE.ExtrudeGeometry(outline, { depth: thickness, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: 18 });
  return geometry;
};

/**
 * The figures of the four styles. Each is up to three solids: `body` takes the
 * colour of the person, `skin` and `hair` keep their own. They stand on z = 0,
 * face the camera (−Y) and are one unit wide places apart; `height` is where
 * the top of the head is and `middle` the height lines arrive at.
 */
export const FIGURES = {
  // A rounded bust: broad square shoulders, narrow sloping ones, or neither.
  simplified: {
    height: 0.74,
    male: () => ({
      body: loft([[0, 0.34, 0.19, 2.7], [0.02, 0.365, 0.215, 2.7], [0.13, 0.37, 0.215, 2.7], ...domed(0.368, 0.212, 0.16, 0.19, 2.7)]),
      skin: ball(0.185).translate(0, -0.01, 0.53),
    }),
    female: () => ({
      body: loft([[0, 0.285, 0.2, 2.2], [0.02, 0.31, 0.22, 2.2], [0.07, 0.31, 0.22, 2.2], [0.16, 0.27, 0.2, 2.2], [0.24, 0.215, 0.17, 2.2], ...domed(0.19, 0.155, 0.28, 0.1, 2.2)]),
      skin: ball(0.175).translate(0, -0.015, 0.54),
    }),
    unknown: () => ({
      body: loft([[0, 0.3, 0.21, 2], [0.02, 0.325, 0.23, 2], [0.13, 0.33, 0.23, 2], ...domed(0.325, 0.225, 0.15, 0.2, 2)]),
      skin: ball(0.178).translate(0, -0.01, 0.52),
    }),
  },
  // The same people with a neck, hair and a larger head.
  cartoon: {
    height: 0.84,
    male: () => ({
      body: loft([[0, 0.29, 0.19, 3], [0.02, 0.31, 0.21, 3], [0.16, 0.315, 0.205, 3], ...domed(0.31, 0.2, 0.18, 0.12, 3)]),
      skin: join([[ball(0.215, 1, 0.95, 1.04), 0, 0, 0.58], [ball(0.05), -0.212, 0.01, 0.57], [ball(0.05), 0.212, 0.01, 0.57], [ball(0.034), 0, -0.21, 0.56]]),
      hair: join([[cap(0.232, 0.42), 0, 0.02, 0.6, -0.3]]),
    }),
    female: () => ({
      body: loft([[0, 0.27, 0.19, 2.2], [0.02, 0.29, 0.21, 2.2], [0.1, 0.275, 0.2, 2.2], ...domed(0.265, 0.19, 0.13, 0.19, 2.2)]),
      skin: join([[ball(0.205, 1, 0.95, 1.04), 0, -0.015, 0.58], [ball(0.03), 0, -0.21, 0.56]]),
      hair: join([[cap(0.226, 0.44), 0, 0.015, 0.6, -0.34], [ball(0.2, 1.12, 0.62, 1.15), 0, 0.12, 0.49]]),
    }),
    unknown: () => ({
      body: loft([[0, 0.28, 0.2, 2], [0.02, 0.3, 0.22, 2], [0.12, 0.3, 0.215, 2], ...domed(0.295, 0.21, 0.14, 0.17, 2)]),
      skin: ball(0.21, 1, 0.95, 1.04).translate(0, 0, 0.58),
    }),
  },
  // Whole people the height of a chess piece: trousers or a dress.
  gender: {
    height: 0.94,
    male: () => ({
      body: join([
        [loft([[0, 0.07, 0.075, 2.4], [0.34, 0.085, 0.09, 2.4]]), -0.095], [loft([[0, 0.07, 0.075, 2.4], [0.34, 0.085, 0.09, 2.4]]), 0.095],
        [loft([[0, 0.17, 0.1, 3], [0.03, 0.185, 0.11, 3], [0.24, 0.22, 0.12, 3], ...domed(0.225, 0.12, 0.27, 0.07, 3)]), 0, 0, 0.3],
        [loft([[0, 0.045, 0.045], [0.3, 0.055, 0.055], ...domed(0.055, 0.055, 0.3, 0.05, 2)]), -0.275, 0, 0.3, 0, 0.06], [loft([[0, 0.045, 0.045], [0.3, 0.055, 0.055], ...domed(0.055, 0.055, 0.3, 0.05, 2)]), 0.275, 0, 0.3, 0, -0.06],
      ]),
      skin: ball(0.135).translate(0, 0, 0.8),
    }),
    female: () => ({
      body: join([
        [loft([[0.06, 0.275, 0.17, 2.1], [0.08, 0.28, 0.175, 2.1], [0.3, 0.18, 0.125, 2.1], [0.42, 0.125, 0.095, 2.1], [0.54, 0.16, 0.1, 2.4], ...domed(0.165, 0.1, 0.56, 0.07, 2.4)])],
        [loft([[0, 0.04, 0.04], [0.26, 0.046, 0.046], ...domed(0.046, 0.046, 0.26, 0.04, 2)]), -0.235, 0, 0.33, 0, 0.22], [loft([[0, 0.04, 0.04], [0.26, 0.046, 0.046], ...domed(0.046, 0.046, 0.26, 0.04, 2)]), 0.235, 0, 0.33, 0, -0.22],
      ]),
      skin: join([[ball(0.13), 0, 0, 0.79], [loft([[0, 0.045, 0.045], [0.1, 0.045, 0.045]]), -0.06], [loft([[0, 0.045, 0.045], [0.1, 0.045, 0.045]]), 0.06]]),
    }),
    unknown: () => ({
      body: loft([[0, 0.17, 0.12, 2], [0.02, 0.19, 0.135, 2], [0.36, 0.2, 0.135, 2], [0.52, 0.215, 0.13, 2.4], ...domed(0.215, 0.13, 0.55, 0.09, 2.4)]),
      skin: ball(0.135).translate(0, 0, 0.8),
    }),
  },
  // Silhouettes lying on the band like tokens of a board game.
  flat: {
    height: 0.1,
    lying: true,
    male: () => flatFigure((shape) => {
      shape.moveTo(-0.34, -0.27);
      shape.lineTo(0.34, -0.27);
      shape.lineTo(0.34, -0.12);
      shape.bezierCurveTo(0.34, 0.03, 0.2, 0.05, 0, 0.05);
      shape.bezierCurveTo(-0.2, 0.05, -0.34, 0.03, -0.34, -0.12);
    }, 0.17),
    female: () => flatFigure((shape) => {
      shape.moveTo(-0.32, -0.27);
      shape.lineTo(0.32, -0.27);
      shape.bezierCurveTo(0.27, -0.06, 0.19, 0.06, 0, 0.06);
      shape.bezierCurveTo(-0.19, 0.06, -0.27, -0.06, -0.32, -0.27);
    }, 0.165, true),
    unknown: () => flatFigure((shape) => {
      shape.absellipse(0, -0.27, 0.32, 0.32, 0, Math.PI, false, 0);
      shape.lineTo(-0.32, -0.27);
    }, 0.165),
  },
};

function flatFigure(draw, radius, bun = false) {
  const outline = new THREE.Shape();
  draw(outline);
  const head = new THREE.Shape();
  head.absarc(0, 0.2, radius, 0, Math.PI * 2);
  const parts = [[slabOf(head, 0.05), 0, 0, 0.015]];
  if (bun) {
    const knot = new THREE.Shape();
    knot.absarc(0, 0.39, 0.065, 0, Math.PI * 2);
    parts.push([slabOf(knot, 0.04), 0, 0, 0.015]);
  }
  return { body: join([[slabOf(outline, 0.06), 0, 0, 0.015]]), skin: join(parts) };
}

export const HAIR = { light: '#6B4A35', dark: '#4A3427' };

/** The solids of one figure: { body, skin, hair? }. */
export function makeFigure(style, gender, smoothness = 1) {
  detail = smoothness;
  try {
    return (FIGURES[style] || FIGURES.simplified)[gender]();
  } finally {
    detail = 1;
  }
}
