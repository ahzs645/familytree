import * as THREE from 'three';
import { generationLabel } from './canvasLabels.js';
import { CANVAS_FONT, makeCanvasTexture, makePlaneFromTexture, makeSprite } from './threeUtils.js';

function roundedRectShape(width, height, radius) {
  const w = width / 2;
  const h = height / 2;
  const r = Math.min(radius, w, h);
  const shape = new THREE.Shape();
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);
  return shape;
}

/** Band colour for a mode, brought into the theme: pale on light, deep on dark. */
export function bandColor(band, palette, options = {}, blood = true) {
  const mode = options.generationBandColorMode || 'calm';
  if (mode === 'calm') {
    const step = Math.abs(Number(band.generation) || 0) + (blood ? 0 : 1);
    return palette.bands[Math.min(palette.bands.length - 1, step)];
  }
  const color = rgbaToColor(bandFillForMode(band, mode, options));
  if (mode !== 'customColor' && palette.dark) color.lerp(new THREE.Color(palette.background), 0.8);
  return `#${color.getHexString()}`;
}

function rgbaToColor(rgba) {
  const match = String(rgba).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return new THREE.Color('#f3c6e0');
  return new THREE.Color(`rgb(${match[1]}, ${match[2]}, ${match[3]})`);
}

// 1 native scene unit = 58 web units (the builder allocates a 1×1 slot per
// unminified person = regularModelSize). All native band constants below are
// decompiled from GenerationBandObject / elevationOfContentAboveBottomFloor.
const NATIVE_UNIT = 58;
// Common band floor. Native bands rise from the shared ground plane (Y=0);
// the web board keeps figures around z≈0, so the floor sits below them and
// each style's elevation decides how close the top face comes to the figures.
const BAND_FLOOR_Z = -26;

// Native style heights (native units → web): style mode → [bloodTop, otherTop].
function bandElevations(style, generation, band) {
  const u = NATIVE_UNIT;
  switch (style) {
    case 'flat': return [0.02 * u, 0.02 * u];
    case 'raised': return [0.1 * u, 0.1 * u];
    case 'raisedProminent': return [0.25 * u, 0.1 * u];
    case 'pedestal': return [0.15 * u, 0.15 * u];
    case 'pedestalProminent': return [0.30 * u, 0.15 * u];
    case 'smallStairs':
    case 'smallStairsProminent':
    case 'largeStairs':
    case 'largeStairsProminent': {
      const small = style.startsWith('small');
      const base = (small ? 0.15 : 0.30) * u;
      const step = base;
      const level = Math.abs(Number(generation) || 0);
      const bloodStep = step;
      const otherStep = /Prominent$/.test(style) ? step * 0.4 : step;
      return [base + level * bloodStep, base + level * otherStep];
    }
    default: return [0.30 * u, 0.15 * u];
  }
}

export function makeGenerationBand(band, palette, style = 'pedestalProminent', options = {}) {
  if (style === 'none') return new THREE.Group();
  const opacity = Number.isFinite(options.generationBandOpacity) ? options.generationBandOpacity : 0.62;
  const calm = (options.generationBandColorMode || 'calm') === 'calm';
  const [bloodTop, otherTop] = bandElevations(style, band.generation, band);
  const u = NATIVE_UNIT;
  const capThickness = 0.06 * u;      // native pedestal cap
  const capChamfer = 0.0175 * u;
  const bodyChamfer = 0.01 * u;
  const desaturate = options.desaturateColorsForPartnerAncestors !== false;
  const group = new THREE.Group();
  const segments = band.segments?.length ? band.segments : [band];
  // Tiny per-generation lift so overlapping band rectangles (root card over
  // the parents' row) depth-sort cleanly instead of z-fighting. Invisible at
  // 0.5 units; native rows never overlap because layout contour-packs them.
  const floorZ = BAND_FLOOR_Z + (Number(band.generation) || 0) * 0.5;
  for (const segment of segments) {
    const segW = Number.isFinite(segment.width) ? segment.width : band.width;
    const segH = Number.isFinite(segment.height) ? segment.height : band.height;
    const segX = segment.x;
    const segY = Number.isFinite(segment.y) ? segment.y : band.y;
    const blood = segment.blood !== false;
    const height = blood ? bloodTop : otherTop;
    // Native corner radius: min(width/6, length/6, 0.25 native units).
    const radius = Math.min(segW / 6, segH / 6, 0.25 * u);
    // Partner (non-blood) groups desaturate: S×0.4, V×0.9 in the light theme.
    const color = new THREE.Color(bandColor(band, palette, options, blood));
    if (!blood && desaturate && !calm) {
      const hsl = { h: 0, s: 0, l: 0 };
      color.getHSL(hsl);
      color.setHSL(hsl.h, hsl.s * 0.4, Math.min(1, hsl.l * 0.96));
    }
    // Lower body blends toward the scene background (native fraction ~0.45).
    const bodyColor = color.clone().lerp(new THREE.Color(palette.background || '#f4f2ee'), 0.45);
    // The soft palette is unlit so it stays exactly the theme's own tint.
    const alpha = Math.max(0.5, Math.min(1, opacity / 0.62));
    const material = (fill) => (calm
      ? new THREE.MeshBasicMaterial({ color: fill, transparent: alpha < 1, opacity: alpha })
      : new THREE.MeshStandardMaterial({ color: fill, roughness: 0.82, metalness: 0, transparent: alpha < 1, opacity: alpha }));
    const shape = roundedRectShape(segW, segH, radius);
    // Two stacked rounded shapes (native pedestal): a thin cap over a body.
    const bodyDepth = Math.max(2, height - capThickness);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
      depth: bodyDepth,
      bevelEnabled: true,
      bevelThickness: bodyChamfer,
      bevelSize: bodyChamfer,
      bevelSegments: 1,
      curveSegments: 8,
    }), material(bodyColor));
    body.position.set(segX, segY, floorZ);
    body.receiveShadow = true;
    body.renderOrder = 1;
    group.add(body);
    const cap = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, {
      depth: capThickness,
      bevelEnabled: true,
      bevelThickness: capChamfer,
      bevelSize: capChamfer,
      bevelSegments: 2,
      curveSegments: 8,
    }), material(color));
    cap.position.set(segX, segY, floorZ + bodyDepth);
    cap.receiveShadow = true;
    cap.renderOrder = 1.2;
    group.add(cap);

    // Native fake band shadow: +0.23 native units in both dimensions, centered
    // (no lateral offset), transparency 0.25, just above the floor.
    const shadowTexture = makeBandShadowTexture(palette);
    const shadow = makePlaneFromTexture(shadowTexture, segW + 0.23 * u, segH + 0.23 * u);
    shadow.material.opacity = palette.dark ? 0.5 : 0.25;
    shadow.position.set(segX, segY, floorZ - 1);
    shadow.renderOrder = 0.5;
    group.add(shadow);
  }
  return group;
}

function makeBandShadowTexture(palette) {
  const { r, g, b } = new THREE.Color(palette.shadow);
  const shade = (alpha) => `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${alpha})`;
  return makeCanvasTexture(384, 110, (ctx, w, h) => {
    const gradient = ctx.createRadialGradient(w * 0.5, h * 0.42, h * 0.08, w * 0.5, h * 0.5, w * 0.54);
    gradient.addColorStop(0, shade(0.26));
    gradient.addColorStop(0.55, shade(0.13));
    gradient.addColorStop(1, shade(0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
  });
}

const LABEL_SIZE = 13;
const LABEL_HEIGHT = 18;
const LABEL_INSET = 14;

/**
 * The generation's name and years, on the strip kept free along the band's top
 * edge, at the side reading starts from.
 */
export function makeGenerationLabel(band, palette, options = {}, { rtl = false } = {}) {
  const group = new THREE.Group();
  const text = generationLabel(band, options);
  if (!text) return group;
  const font = `600 ${LABEL_SIZE}px ${CANVAS_FONT}`;
  const ruler = document.createElement('canvas').getContext('2d');
  ruler.font = font;
  const width = Math.ceil(ruler.measureText(text).width) + 4;
  const texture = () => makeCanvasTexture(width, LABEL_HEIGHT, (ctx) => {
    ctx.font = font;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = labelColor(band, palette, options);
    ctx.fillText(text, width / 2, LABEL_HEIGHT / 2);
  }, { scale: 5 });
  const place = (x, y, anchorX) => {
    const sprite = makeSprite(texture(), width, LABEL_HEIGHT);
    sprite.center.set(anchorX, 1);
    sprite.position.set(x, y, 0);
    sprite.renderOrder = 18;
    group.add(sprite);
  };

  const segments = band.segments?.length ? band.segments : [band];
  if (band.axis === 'vertical') {
    for (const segment of segments) {
      const along = segment.height ?? band.height;
      if (along < 120) continue;
      place(segment.x, (Number.isFinite(segment.y) ? segment.y : band.y) + along / 2 - 6, 0.5);
    }
    return group;
  }
  const min = Math.min(...segments.map((segment) => segment.x - segment.width / 2));
  const max = Math.max(...segments.map((segment) => segment.x + segment.width / 2));
  const x = rtl ? max - LABEL_INSET : min + LABEL_INSET;
  place(x, band.y + band.height / 2 - 6, rtl ? 1 : 0);
  // For "keep labels visible": how far the label may slide along its band.
  group.userData = {
    isGenerationLabel: true,
    rtl,
    naturalX: x,
    maxShift: Math.max(0, max - min - width - LABEL_INSET * 2),
  };
  return group;
}

function labelColor(band, palette, options) {
  if (options.generationBandColorMode !== 'customColor') return palette.bandText;
  const { l } = new THREE.Color(bandColor(band, palette, options)).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  return l > 0.5 ? '#24302B' : '#E6ECE9';
}

function hexToRgbString(hex, fallback = 'rgb(239, 155, 201)') {
  const normalized = String(hex || '').replace('#', '');
  if (normalized.length !== 6) return fallback;
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  if ([r, g, b].some((value) => Number.isNaN(value))) return fallback;
  return `rgb(${r}, ${g}, ${b})`;
}

function bandFillForMode(band, mode, options = {}) {
  if (mode === 'customColor') return hexToRgbString(options.generationBandCustomColor);
  const baseGenerationFill = band.generation === 0
    ? 'rgba(246, 177, 230, 0.62)'
    : band.generation < 0
      ? ancestorBandColor(Math.abs(band.generation))
      : descendantBandColor(band.generation);
  if (mode === 'macPink') return nativeBandColor(band.generation);
  if (mode === 'byGeneration') return baseGenerationFill;
  if (mode === 'gray') return 'rgba(170, 174, 178, 0.55)';
  if (mode === 'highSaturation') {
    return band.generation === 0
      ? 'rgba(255, 110, 200, 0.78)'
      : band.generation < 0
        ? ancestorBandColorHighSat(Math.abs(band.generation))
        : descendantBandColorHighSat(band.generation);
  }
  if (mode === 'blueGradient') return gradientFill(band.generation, ['rgba(190,224,250,0.6)', 'rgba(120,162,224,0.6)', 'rgba(72,108,196,0.6)']);
  if (mode === 'greenGradient') return gradientFill(band.generation, ['rgba(210,236,210,0.6)', 'rgba(150,206,158,0.6)', 'rgba(78,162,108,0.6)']);
  if (mode === 'blueOrange') return gradientFill(band.generation, ['rgba(180,216,244,0.6)', 'rgba(252,200,150,0.6)', 'rgba(244,138,84,0.6)']);
  if (mode === 'magentaOrange') return gradientFill(band.generation, ['rgba(244,178,228,0.6)', 'rgba(252,194,156,0.6)', 'rgba(240,134,84,0.6)']);
  return baseGenerationFill;
}

// Native band color mode 0, decompiled from CommonColorsHelper
// colorForHierarchicalLevel: — a 20-entry HSV wheel indexed by
// mod20(generationNumber - 8), then mixed 65% toward white for the light
// appearance. The native builder numbers generations root=0 with ancestors
// POSITIVE (our web convention is ancestors negative), so flip the sign.
// Stepping one generation rotates hue by 0.1: violet root → orchid parents →
// pink grandparents → salmon → yellow, exactly the reference ramp.
function nativeBandColor(webGeneration) {
  const nativeGeneration = -Number(webGeneration || 0);
  const idx = ((nativeGeneration - 8) % 20 + 20) % 20;
  const hue = idx < 10 ? (0.55 + 0.1 * idx) % 1 : (0.5 + 0.1 * idx) % 1;
  const sat = idx < 10 ? 0.7 : 0.5;
  const val = idx < 10 ? 0.95 : 1.0;
  const [r, g, b] = hsvToRgb(hue, sat, val);
  const mix = (channel) => Math.round((channel + (1 - channel) * 0.65) * 255);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

function hsvToRgb(h, s, v) {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  switch (i % 6) {
    case 0: return [v, t, p];
    case 1: return [q, v, p];
    case 2: return [p, v, t];
    case 3: return [p, q, v];
    case 4: return [t, p, v];
    default: return [v, p, q];
  }
}

function gradientFill(generation, palette) {
  const idx = Math.min(palette.length - 1, Math.abs(generation));
  return palette[idx];
}

function ancestorBandColorHighSat(generation) {
  const colors = [
    'rgba(244, 120, 196, 0.74)',
    'rgba(255, 168, 124, 0.7)',
    'rgba(255, 222, 92, 0.66)',
    'rgba(160, 222, 100, 0.64)',
    'rgba(108, 210, 168, 0.62)',
  ];
  return colors[(generation - 1) % colors.length];
}

function descendantBandColorHighSat(generation) {
  const colors = [
    'rgba(212, 130, 240, 0.72)',
    'rgba(168, 142, 248, 0.66)',
    'rgba(120, 184, 240, 0.66)',
    'rgba(146, 220, 174, 0.64)',
  ];
  return colors[(generation - 1) % colors.length];
}

function ancestorBandColor(generation) {
  const colors = [
    'rgba(244, 184, 232, 0.62)',
    'rgba(255, 208, 188, 0.58)',
    'rgba(255, 236, 164, 0.56)',
    'rgba(202, 229, 178, 0.54)',
    'rgba(180, 222, 198, 0.52)',
  ];
  return colors[(generation - 1) % colors.length];
}

function descendantBandColor(generation) {
  const colors = [
    'rgba(236, 194, 244, 0.6)',
    'rgba(213, 202, 255, 0.54)',
    'rgba(190, 225, 248, 0.54)',
    'rgba(204, 232, 214, 0.52)',
  ];
  return colors[(generation - 1) % colors.length];
}
