import * as THREE from 'three';

/** The app's fonts, spelled out because a canvas cannot read `--font-sans`. */
export const CANVAS_FONT = '"IBM Plex Sans Variable", "IBM Plex Sans Arabic", system-ui, sans-serif';

/** Resolves once text drawn into a texture will use the app's fonts. */
export function canvasFontsReady() {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve(false);
  return Promise.all([
    document.fonts.load('600 16px "IBM Plex Sans Variable"', 'Aa'),
    document.fonts.load('600 16px "IBM Plex Sans Arabic"', 'اب'),
    document.fonts.load('400 16px "IBM Plex Sans Arabic"', 'اب'),
  ]).then(() => true, () => false);
}

export function clearGroup(group) {
  while (group.children.length > 0) {
    const child = group.children.pop();
    disposeObject(child);
  }
}

export function disposeObject(object) {
  object.traverse?.((child) => {
    // Figures of the same kind share one geometry (see referenceModels.js).
    if (child.geometry && !child.geometry.userData.shared) child.geometry.dispose();
    if (child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        if (material.map) material.map.dispose();
        material.dispose();
      }
    }
  });
}

export function makePlaneFromTexture(texture, width, height) {
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  plane.renderOrder = 5;
  return plane;
}

/** Text that always faces the reader, whatever the camera's tilt. */
export function makeSprite(texture, width, height) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
  // Every sprite shares three.js's one quad.
  sprite.geometry.userData.shared = true;
  sprite.scale.set(width, height, 1);
  return sprite;
}

export function makeCanvasTexture(width, height, draw, options = {}) {
  const canvas = document.createElement('canvas');
  // Text-heavy textures (person labels, featured card) supersample at a higher
  // factor so they stay crisp when the camera zooms in close. Large fills
  // (bands, ground) keep the cheaper 2× to bound texture memory.
  const scale = options.scale || 2;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = options.anisotropy || 16;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function roundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}
