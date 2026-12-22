/** Quiet, neutral chrome; the family data carries the colour. */
export interface Palette {
  bg: string;
  surface: string;
  sunken: string;
  /** Under a mouse pointer. */
  hover: string;
  text: string;
  secondary: string;
  hairline: string;
  accent: string;
  onAccent: string;
  accentTint: string;
  danger: string;
  dangerTint: string;
  scrim: string;
  male: string;
  female: string;
  unknown: string;
  maleTint: string;
  femaleTint: string;
  unknownTint: string;
  /** From the root of the tree outwards: line colour and fill per step. */
  bands: readonly string[];
  bandTints: readonly string[];
}

/** Mixes `color` over `base`, giving an opaque tint. */
export function mix(color: string, base: string, amount: number): string {
  const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5].map((at) => (
    Math.round(channel(color, at) * amount + channel(base, at) * (1 - amount)).toString(16).padStart(2, '0')
  )).join('')}`;
}

const DATA = { male: '#3E78C9', female: '#C4567F', unknown: '#7C8791' };
const DATA_DARK = { male: '#6F9FE3', female: '#E083A6', unknown: '#97A1AA' };
const BANDS = ['#8B6FD1', '#C566B4', '#E07A6B', '#D9A13B', '#6FA85B', '#3F9C9C'];

function palette(base: Omit<Palette, 'maleTint' | 'femaleTint' | 'unknownTint' | 'bands' | 'bandTints' | 'accentTint' | 'dangerTint'>, dark: boolean): Palette {
  const tint = (color: string, amount: number) => mix(color, base.surface, amount);
  return {
    ...base,
    accentTint: tint(base.accent, dark ? 0.18 : 0.12),
    dangerTint: tint(base.danger, dark ? 0.18 : 0.1),
    maleTint: tint(base.male, dark ? 0.24 : 0.15),
    femaleTint: tint(base.female, dark ? 0.24 : 0.15),
    unknownTint: tint(base.unknown, dark ? 0.24 : 0.15),
    bands: BANDS,
    bandTints: BANDS.map((color) => mix(color, base.bg, dark ? 0.16 : 0.14)),
  };
}

export const light = palette({
  bg: '#F6F8F7',
  surface: '#FFFFFF',
  sunken: '#EDF1EF',
  hover: 'rgba(23, 33, 29, 0.04)',
  text: '#17211D',
  secondary: '#5A6963',
  hairline: '#DDE4E1',
  accent: '#1E6B52',
  onAccent: '#FFFFFF',
  danger: '#B3372F',
  scrim: 'rgba(14, 20, 18, 0.42)',
  ...DATA,
}, false);

export const dark = palette({
  bg: '#0E1412',
  surface: '#161E1B',
  sunken: '#1F2925',
  hover: 'rgba(230, 236, 233, 0.05)',
  text: '#E6ECE9',
  secondary: '#97A69F',
  hairline: '#2A3530',
  accent: '#6CC3A2',
  onAccent: '#0E1412',
  danger: '#F08A80',
  scrim: 'rgba(0, 0, 0, 0.6)',
  ...DATA_DARK,
}, true);
