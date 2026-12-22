/**
 * The ground under the tree, and the light on it. The pattern is computed in
 * the shader, so it needs no picture files and stays sharp at every zoom.
 */
import * as THREE from 'three';
import { linear } from './mesh.js';

/** Pattern ids: [kind, size of one cell in units]. */
export const GROUNDS = {
  plain: [0, 1], grid: [1, 0.5], smallGrid: [1, 0.25], largeGrid: [1, 1], checker: [2, 0.5], smallChecker: [2, 0.25], largeChecker: [2, 1],
  dots: [3, 0.5], smallDots: [3, 0.25], largeDots: [3, 1], smallPlaid: [4, 0.6], largePlaid: [4, 1.4], smallRectangles: [5, 0.4], largeRectangles: [5, 1],
  wood: [6, 0.7], concrete: [7, 1], marble: [8, 1],
};

const PATTERN = /* glsl */ `
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise2(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float cloud(vec2 p) { return noise2(p) * 0.5 + noise2(p * 2.1 + 7.0) * 0.27 + noise2(p * 4.3 + 3.0) * 0.15 + noise2(p * 9.1) * 0.08; }
float lineAt(float v, float width) { float w = fwidth(v); float d = abs(fract(v - 0.5) - 0.5); return (1.0 - smoothstep(width, width + w, d)) * clamp(1.0 - w * 2.0, 0.0, 1.0); }
float pattern(vec2 p) {
  vec2 q = p / uCell;
  float fine = clamp(1.0 - max(fwidth(q.x), fwidth(q.y)) * 1.6, 0.0, 1.0);
  if (uKind == 1) return max(lineAt(q.x, 0.012), lineAt(q.y, 0.012)) * 0.7;
  if (uKind == 2) { vec2 c = floor(q); return mod(c.x + c.y, 2.0) * 0.45 * fine; }
  if (uKind == 3) { vec2 c = fract(q) - 0.5; float w = fwidth(q.x) + 0.01; return (1.0 - smoothstep(0.08, 0.08 + w, length(c))) * fine; }
  if (uKind == 4) { vec2 s = step(0.5, fract(q)); vec2 t = step(0.86, fract(q)); return ((s.x + s.y) * 0.2 + (t.x + t.y) * 0.18) * fine; }
  if (uKind == 5) { vec2 r = vec2(q.x * 0.5 + 0.5 * mod(floor(q.y), 2.0), q.y); return max(lineAt(r.x, 0.01), lineAt(r.y, 0.02)) * 0.8; }
  if (uKind == 6) { float board = floor(q.y); float shade = hash21(vec2(board, 3.0)); float grain = cloud(vec2(p.x * 0.9 + shade * 30.0, p.y * 11.0));
    float seam = lineAt(q.y, 0.012) + lineAt(p.x * 0.28 + shade * 7.0, 0.002); return clamp(shade * 0.35 + grain * 0.55 + seam * 0.6, 0.0, 1.2); }
  if (uKind == 7) return cloud(p * 1.7) * 0.75 + (hash21(floor(p * 60.0)) - 0.5) * 0.12 * fine;
  if (uKind == 8) { float v = cloud(p * 0.7); float vein = 1.0 - smoothstep(0.0, 0.05, abs(fract(v * 3.0 + p.x * 0.12) - 0.5)); return vein * 0.7 + v * 0.3; }
  return 0.0;
}
`;

export function makeFloor() {
  const uniforms = { uKind: { value: 0 }, uCell: { value: 1 }, uInk: { value: new THREE.Color() } };
  const material = new THREE.MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFloor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = (modelMatrix * vec4(position, 1.0)).xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vFloor;\nuniform int uKind;\nuniform float uCell;\nuniform vec3 uInk;\n${PATTERN}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uInk, clamp(pattern(vFloor), 0.0, 1.0));');
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.receiveShadow = true;
  mesh.name = 'floor';
  return {
    mesh,
    set({ kind, colors }) {
      const [id, cell] = GROUNDS[kind] || GROUNDS.plain;
      uniforms.uKind.value = id;
      uniforms.uCell.value = cell;
      uniforms.uInk.value.copy(linear(colors.pattern));
      material.color.copy(linear(colors.background));
    },
    /** Keep the sheet under what the camera sees; the pattern stays put. */
    follow(x, y, reach) {
      mesh.position.set(x, y, 0);
      mesh.scale.set(reach * 2, reach * 2, 1);
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * One lamp high above and an even light from everywhere. They are balanced so
 * that a level surface shows exactly its own colour, and a shadow is a soft
 * darkening of it.
 */
export function makeLights({ shadowSize = 2048 } = {}) {
  const everywhere = new THREE.AmbientLight('#ffffff', 1);
  const lamp = new THREE.DirectionalLight('#ffffff', 1);
  lamp.shadow.mapSize.set(shadowSize, shadowSize);
  lamp.shadow.bias = -0.0006;
  lamp.shadow.normalBias = 0.012;
  const group = new THREE.Group();
  group.add(everywhere, lamp, lamp.target);
  const offset = new THREE.Vector3();
  return {
    group,
    lamp,
    set({ colors, flat = false, strength = 1, shadowStrength = 1, shadowRadius = 1, shadowDistance = 18, shadowAngle = 315 }) {
      const [tint, from] = colors.light;
      // How far the lamp leans from straight overhead, and to which side.
      const lean = Math.min(0.9, 0.08 + shadowDistance * 0.018);
      const angle = (shadowAngle * Math.PI) / 180;
      offset.set(Math.sin(angle) * lean, -Math.abs(Math.cos(angle)) * 0.35 * lean - 0.12, 1).normalize();
      const share = flat ? 0.12 : 0.38;
      everywhere.color.copy(linear(tint));
      lamp.color.copy(linear(from));
      everywhere.intensity = Math.PI * strength * (1 - share);
      lamp.intensity = (Math.PI * strength * share) / offset.z;
      lamp.castShadow = shadowStrength > 0;
      lamp.shadow.intensity = Math.min(1, shadowStrength * (flat ? 0.8 : 0.62));
      lamp.shadow.radius = 1 + shadowRadius * 4;
    },
    /** Aim at what is on screen, so that the shadow map is spent there. */
    follow(x, y, reach) {
      lamp.target.position.set(x, y, 0);
      lamp.position.copy(lamp.target.position).addScaledVector(offset, 60);
      const { camera } = lamp.shadow;
      if (camera.right !== reach) {
        camera.left = -reach;
        camera.right = reach;
        camera.top = reach;
        camera.bottom = -reach;
        camera.near = 1;
        camera.far = 130;
        camera.updateProjectionMatrix();
      }
    },
    dispose() {
      lamp.shadow.map?.dispose?.();
      lamp.dispose?.();
    },
  };
}
