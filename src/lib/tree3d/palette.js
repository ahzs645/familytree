/**
 * Colours of the 3D scenes. Generations run through the rainbow in light
 * pastels, starting at orchid for the focus person's own, and the lines carry
 * the same hue at full strength. On a dark stage the hues stay and the pastels
 * turn into deep tones, so that both read as the same picture.
 *
 * All colours are [r, g, b] from 0 to 1 while they are mixed, and '#rrggbb' in
 * what this module returns.
 */
export function hsv(h, s, v) {
  const hue = ((h % 1) + 1) % 1;
  const i = Math.floor(hue * 6);
  const f = hue * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
}

export function rgb(color) {
  if (Array.isArray(color)) return color;
  const value = parseInt(String(color).replace('#', '').slice(0, 6), 16) || 0;
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export function hex(color) {
  return `#${rgb(color).map((part) => Math.round(Math.max(0, Math.min(1, part)) * 255).toString(16).padStart(2, '0')).join('')}`;
}

export function mix(a, b, amount) {
  const from = rgb(a);
  const to = rgb(b);
  return from.map((part, index) => part + (to[index] - part) * amount);
}

function toHsv(color) {
  const [r, g, b] = rgb(color);
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  let h = 0;
  if (delta) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
  }
  return [((h / 6) + 1) % 1, max ? delta / max : 0, max];
}

export function fade(color, saturation, value = 1) {
  const [h, s, v] = toHsv(color);
  return hsv(h, Math.min(1, s * saturation), Math.min(1, v * value));
}

/**
 * The strong colour of a generation (negative = ancestors): orchid for the
 * focus person's own, then rose, orange, yellow, green upwards and violet,
 * blue downwards. After ten steps the wheel turns again, a little shifted
 * and stronger, so that neighbours never share a colour.
 */
export function generationColor(generation) {
  const index = (((-generation - 7) % 20) + 20) % 20;
  return index < 10 ? hsv(index / 10 + 0.5, 0.7, 0.95) : hsv(0.05 + (index - 10) / 10 + 0.5, 0.5, 1);
}

const GRADIENTS = {
  blueGradient: ['#2f7fe0', '#a9d5ff'],
  greenGradient: ['#2e9a62', '#c2ecc4'],
  blueOrange: ['#3b8be6', '#ffa24a'],
  magentaOrange: ['#dd3f9e', '#ffab52'],
};

/** Colours of the page, for the "match the app" look. Hex twins of index.css. */
const THEME = {
  light: {
    background: '#F6F8F7', text: '#17211D', muted: '#56645E', accent: '#1E6B52', connector: '#7F998D',
    bands: ['#D3E6DD', '#DEEBE5', '#E6EFEB', '#EBF2EF', '#EFF4F2'],
    male: '#4B7FC6', female: '#C35580', unknown: '#7B888F',
  },
  dark: {
    background: '#0E1412', text: '#E6ECE9', muted: '#A3B0AA', accent: '#74C3A3', connector: '#6B8478',
    bands: ['#1F3A31', '#1B3029', '#182823', '#15211D', '#131C19'],
    male: '#72A2DF', female: '#DE829F', unknown: '#95A0A8',
  },
};

const STAGE = {
  light: {
    background: '#FBFBFC', pattern: '#DDE1E6', text: '#15181C', muted: '#15181C', mutedOpacity: 0.68, accent: '#4F6F78',
    male: '#8AB2F5', female: '#F6BE9B', unknown: '#B9BEC8', intersex: '#C3A6EE', skin: '#F4D3A6',
  },
  dark: {
    background: '#17191D', pattern: '#2B2F36', text: '#F4F5F7', muted: '#F4F5F7', mutedOpacity: 0.68, accent: '#A9C6CE',
    male: '#5F8EDC', female: '#DD9468', unknown: '#8A919C', intersex: '#9D7FD0', skin: '#DDB887',
  },
};

const GROUNDS = {
  white: '#FFFFFF', lightGray: '#ECEEF1', gray: '#C9CCD1', blue: '#D8E6F5', green: '#DCEEDE', sand: '#EFE6D2', dark: '#2A2D33',
};

/** Tint of the light, [everywhere, from above]. */
const LIGHTS = {
  normal: ['#FFFFFF', '#FFFFFF'],
  flat: ['#FFFFFF', '#FFFFFF'],
  sunset: ['#FFE3C6', '#FFD9B0'],
  blue: ['#DCE4FF', '#E6ECFF'],
  green: ['#DDF7DD', '#EAFFEA'],
  violet: ['#EADBFF', '#F4EAFF'],
};

/**
 * Everything the scene is coloured with.
 *
 *   dark          the stage is dark
 *   bandColors    'byGeneration' | 'highSaturation' | 'gray' | a gradient | 'pink' | 'theme' | 'customColor'
 *   lineColors    'byGeneration' | 'byGenerationDark' | 'byBlood' | 'gray' | 'blackOrWhite' | 'theme' | 'customColor'
 *   ground        'auto' | one of GROUNDS | 'customColor'
 *   lighting      one of LIGHTS
 */
export function makeColors({
  dark = false, bandColors = 'byGeneration', bandCustom = '#ef9bc9', lineColors = 'byGeneration', lineCustom = '#7b5af6',
  ground = 'auto', groundCustom = '#e8eaed', lighting = 'normal', bandStrength = 1,
} = {}) {
  const theme = THEME[dark ? 'dark' : 'light'];
  const own = STAGE[dark ? 'dark' : 'light'];
  const matching = bandColors === 'theme';
  const stage = matching
    ? { ...own, background: theme.background, text: theme.text, accent: theme.accent, male: theme.male, female: theme.female, unknown: theme.unknown }
    : own;
  const background = ground === 'customColor' ? groundCustom : GROUNDS[ground] || stage.background;
  const groundDark = luminance(background) < 0.3;

  const strong = (generation) => {
    if (GRADIENTS[bandColors]) {
      const [from, to] = GRADIENTS[bandColors];
      return mix(from, to, Math.min(1, Math.max(0, (generation + 4) / 8)));
    }
    if (bandColors === 'gray') return rgb('#9AA0A8');
    if (bandColors === 'pink') return hsv(0.88 + 0.012 * generation, 0.45, 1);
    if (bandColors === 'customColor') return rgb(bandCustom);
    return generationColor(generation);
  };
  const paper = dark ? '#0D0E10' : '#FFFFFF';
  const share = Math.max(0, Math.min(1, (bandColors === 'highSaturation' ? (dark ? 0.55 : 0.35) : (dark ? 0.75 : 0.67)) * (2 - bandStrength)));

  const band = (generation, blood = true) => {
    if (matching) return hex(theme.bands[Math.min(theme.bands.length - 1, Math.abs(generation) + (blood ? 0 : 1))]);
    const color = bandColors === 'customColor' ? rgb(bandCustom) : mix(strong(generation), paper, share);
    if (blood) return hex(color);
    return hex(dark ? fade(color, 0.3, 0.8) : fade(color, 0.4, 0.93));
  };

  return {
    dark,
    background: hex(background),
    pattern: hex(ground === 'auto' && !matching ? stage.pattern : mix(background, groundDark ? '#FFFFFF' : '#000000', groundDark ? 0.09 : 0.1)),
    text: stage.text,
    muted: stage.muted,
    mutedOpacity: stage.mutedOpacity,
    accent: stage.accent,
    skin: stage.skin,
    gender: { 0: stage.male, 1: stage.female, 3: stage.intersex },
    unknown: stage.unknown,
    light: LIGHTS[lighting] || LIGHTS.normal,
    band,
    /** The lower part of a raised band, a shade deeper than its top. */
    bandSide: (generation, blood = true) => hex(dark ? mix(band(generation, blood), '#000000', 0.32) : fade(band(generation, blood), 1.3, 1)),
    /** The name of the generation, painted on its band. */
    title: (generation, blood = true) => {
      const color = band(generation, blood);
      return hex(dark ? mix(fade(color, 0.9), '#FFFFFF', 0.62) : fade(mix(color, '#2B2433', 0.42), 1.9, 0.9));
    },
    line: (parentRow, childRow, blood = true) => {
      if (lineColors === 'theme') return theme.connector;
      if (lineColors === 'customColor') return lineCustom;
      if (lineColors === 'gray') return dark ? '#8E949D' : '#8B9098';
      if (lineColors === 'blackOrWhite') return dark ? '#FFFFFF' : '#1B1D21';
      if (lineColors === 'byBlood') return blood ? '#D5484C' : (dark ? '#8E949D' : '#8B9098');
      const color = mix(generationColor(parentRow), generationColor(childRow), 0.5);
      return hex(hsv(toHsv(color)[0], dark ? 0.6 : 0.73, lineColors === 'byGenerationDark' ? 0.5 : dark ? 0.88 : 0.76));
    },
  };
}

export function luminance(color) {
  const [r, g, b] = rgb(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const LABEL_HUES = (text) => {
  let hash = 0;
  for (const char of String(text)) hash = (hash * 31 + char.codePointAt(0)) % 360;
  return hash / 360;
};

/** The body colour of one person. `years` are plain numbers, or null. */
export function personColor(node, colors, { mode = 'byGender', custom = '#7da9d8', saturation = 1, side = '', born = null, died = null, now = new Date().getFullYear() } = {}) {
  const byGender = colors.gender[node.person?.gender] || colors.unknown;
  const vivid = colors.dark ? 0.8 : 0.95;
  const pick = () => {
    if (mode === 'byGeneration') return fade(generationColor(node.generation), 1, colors.dark ? 0.85 : 0.97);
    if (mode === 'byPedigree') return side === 'father' ? colors.gender[0] : side === 'mother' ? colors.gender[1] : byGender;
    if (mode === 'byBirthYear' && born != null) return hsv((240 - Math.max(0, Math.min(1, (born - 1500) / (now - 1500))) * 200) / 360, 0.45, vivid);
    if (mode === 'byAge' && born != null && died != null) return hsv((Math.max(0, Math.min(1, (died - born) / 100)) * 130) / 360, 0.45, vivid);
    if (mode === 'byLabel') {
      const labels = node.person?.labels || node.person?.label || node.person?.tags;
      const label = Array.isArray(labels) ? labels[0] : labels;
      return label ? hsv(LABEL_HUES(label), 0.45, vivid) : byGender;
    }
    if (mode === 'byPersonGroup') {
      const group = node.groups?.[0]?.name || node.person?.personGroup?.name || node.person?.personGroup;
      return group ? hsv(LABEL_HUES(group), 0.45, vivid) : byGender;
    }
    if (mode === 'customColor') return custom;
    return byGender;
  };
  return hex(saturation === 1 ? pick() : fade(pick(), saturation));
}
