import * as THREE from 'three';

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
