/**
 * Colours of the graphs, by what they stand for. Each set was checked against
 * its own background for colour-blind readers: births, marriages and deaths
 * stay apart from each other, and so do the sexes. People of unknown sex are
 * grey on purpose, and darker or lighter than both.
 */
const FONT = 'IBM Plex Sans Variable, IBM Plex Sans Arabic, IBM Plex Sans, system-ui, sans-serif';

const LIGHT = {
  background: '#ffffff',
  ink: '#17211d',
  muted: '#56655f',
  grid: '#e3e9e6',
  font: FONT,
  ramp: ['#e9f2ee', '#0f4a38'],
  colors: {
    accent: '#1e6b53',
    quiet: '#87958f',
    birth: '#148a68',
    marriage: '#e28a30',
    death: '#5558c4',
    male: '#4479c5',
    female: '#c35580',
    unknown: '#aab4b9',
    intersex: '#d39a1c',
  },
};

const DARK = {
  background: '#161e1b',
  ink: '#e6ece9',
  muted: '#97a69f',
  grid: '#2a3530',
  font: FONT,
  ramp: ['#1f2d27', '#84dcb8'],
  colors: {
    accent: '#6cc3a2',
    quiet: '#66756e',
    birth: '#2fae85',
    marriage: '#e07f35',
    death: '#8a8ef0',
    male: '#5e96de',
    female: '#d07a9b',
    unknown: '#66737a',
    intersex: '#cf9a2a',
  },
};

export const GRAPH_THEMES = {
  light: LIGHT,
  dark: DARK,
  /** On paper: fonts every reader has, so Word and PDF measure what they show. */
  print: { ...LIGHT, font: 'Arial, Noto Sans Arabic, sans-serif' },
};

export const colorOf = (theme, color) => theme.colors[color] || color || theme.colors.accent;

const HEX = /^#[0-9a-f]{6}$/i;

/** '161 56% 26.9%', as the design tokens are written, to #rrggbb. Null for anything else. */
export function tokenToHex(token) {
  const parts = /^\s*([\d.]+)(?:deg)?\s+([\d.]+)%\s+([\d.]+)%\s*$/.exec(token || '');
  if (!parts) return null;
  const [hue, saturation, lightness] = [Number(parts[1]), Number(parts[2]) / 100, Number(parts[3]) / 100];
  const reach = saturation * Math.min(lightness, 1 - lightness);
  const channel = (offset) => {
    const turn = (offset + hue / 30) % 12;
    return Math.round(255 * (lightness - reach * Math.max(-1, Math.min(turn - 3, 9 - turn, 1)))).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** The colours of a chart canvas (components/charts/theme.js) for a graph drawn on it. */
export function graphThemeOnCanvas(canvas) {
  const hex = (value, fallback) => (HEX.test(value) ? value : fallback);
  const light = [1, 3, 5].reduce((sum, at) => sum + Number.parseInt(hex(canvas.background, '#ffffff').slice(at, at + 2), 16), 0) > 382;
  const base = light ? LIGHT : DARK;
  const accent = hex(canvas.gender?.[0]?.stroke, base.colors.accent);
  return {
    ...base,
    background: hex(canvas.background, base.background),
    ink: hex(canvas.text, base.ink),
    muted: hex(canvas.textMuted, base.muted),
    grid: hex(canvas.placeholderStroke, base.grid),
    font: String(canvas.fontFamily || FONT).replace(/["']/g, ''),
    ramp: [hex(canvas.placeholderFill, base.ramp[0]), accent],
    colors: { ...base.colors, accent, male: accent, female: hex(canvas.gender?.[1]?.stroke, base.colors.female), unknown: hex(canvas.gender?.[2]?.stroke, base.colors.unknown), intersex: hex(canvas.gender?.[3]?.stroke, base.colors.intersex) },
  };
}
