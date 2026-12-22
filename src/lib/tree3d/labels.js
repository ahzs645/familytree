/**
 * Names, titles and photos as textures: every label is painted once into a
 * shared sheet and shown on a small rectangle that lies on the board. The
 * rectangles are moved here in plain arithmetic, so a label can lean towards a
 * low camera and follow its person.
 */
import * as THREE from 'three';
import { Atlas } from './atlas.js';

/**
 * One sheet of rectangles. `items` are { key, width, height, density, ops },
 * width and height in units, `ops(x, y, scale)` returning what to paint.
 */
export class Sheets {
  constructor({ paint, order = 1, anisotropy = 4, size = 2048 }) {
    this.paint = paint;
    this.order = order;
    this.anisotropy = anisotropy;
    this.size = size;
    this.group = new THREE.Group();
    this.pages = [];
    this.quads = new Map();
  }

  build(items) {
    this.clear();
    const atlas = new Atlas(this.size);
    const byPage = [];
    for (const item of items) {
      const place = atlas.add(item.width * item.density, item.height * item.density);
      (byPage[place.page] ||= []).push({ item, place });
    }
    byPage.forEach((entries, index) => {
      const height = atlas.heightOf(index);
      const geometry = new THREE.BufferGeometry();
      const uv = new Float32Array(entries.length * 8);
      const position = new THREE.BufferAttribute(new Float32Array(entries.length * 12), 3);
      const order = [];
      entries.forEach(({ item, place }, at) => {
        const u0 = place.x / this.size;
        const u1 = (place.x + place.width) / this.size;
        const v0 = 1 - place.y / height;
        const v1 = 1 - (place.y + place.height) / height;
        uv.set([u0, v0, u1, v0, u1, v1, u0, v1], at * 8);
        const base = at * 4;
        order.push(base, base + 3, base + 2, base, base + 2, base + 1);
        this.quads.set(item.key, { position, at: base, item, page: index });
      });
      geometry.setAttribute('position', position);
      geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geometry.setIndex(order);
      const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = this.order;
      const page = { mesh, material, geometry, entries, height, texture: null };
      this.pages.push(page);
      this.repaint(page);
      this.group.add(mesh);
    });
  }

  repaint(page) {
    const ops = page.entries.flatMap(({ item, place }) => item.ops(place.x, place.y, item.density));
    const image = this.paint(this.size, page.height, ops);
    page.texture?.dispose();
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.anisotropy;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.needsUpdate = true;
    page.texture = texture;
    page.material.map = texture;
    page.material.needsUpdate = true;
  }

  /**
   * Put a rectangle on the board: the middle of its upper edge at (x, y, z),
   * `scale` times its size, leaning up by `lean` around its lower edge.
   */
  place(key, { x, y, z, scale = 1, lean = 0, dx = 0, dy = 0, lift = 0 }) {
    const quad = this.quads.get(key);
    if (!quad) return;
    const { width, height } = quad.item;
    const w = (width * scale) / 2;
    const h = height * scale;
    const left = x + dx * scale - w;
    const right = x + dx * scale + w;
    const top = y + dy * scale;
    const bottom = top - h;
    const farther = bottom + h * Math.cos(lean);
    const higher = z + lift + h * Math.sin(lean);
    const { array } = quad.position;
    array.set([left, farther, higher, right, farther, higher, right, bottom, z + lift, left, bottom, z + lift], quad.at * 3);
    quad.position.needsUpdate = true;
  }

  opacity(value) {
    for (const { material } of this.pages) material.opacity = value;
  }

  clear() {
    for (const { mesh, geometry, material, texture } of this.pages) {
      this.group.remove(mesh);
      geometry.dispose();
      material.dispose();
      texture?.dispose();
    }
    this.pages = [];
    this.quads.clear();
  }
}

/** Paint list of a label from text.js; pixels from the corner (x, y). */
export function labelOps(label, x, y, scale) {
  const middle = label.align === 'center' ? (label.width / 2) * scale : label.align === 'end' ? label.width * scale - 1 : 1;
  return [
    ...label.rows.map((row) => ({
      type: 'text', text: row.text, x: x + middle, y: y + row.y * scale, size: row.size * scale, weight: row.weight, color: row.color, opacity: row.opacity, align: label.align, ...(row.halo ? { halo: row.halo } : null),
    })),
    ...label.icons.map((icon) => ({
      type: 'icon', path: icon.path, fill: icon.fill, color: icon.color, ground: icon.ground, opacity: icon.opacity ?? 1,
      x: x + middle + icon.x * scale, y: y + icon.y * scale, size: icon.size * scale,
    })),
  ];
}
