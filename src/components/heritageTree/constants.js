/**
 * Origins: the country a person was born in, or died in when only that is
 * known, as placeCountryId() tells it. "other" is a place in no country we
 * recognise.
 */
import { countryName } from '../../lib/placeCountry.js';

export const OTHER_ORIGIN = 'other';

export function originLabel(t, origin) {
  return origin === OTHER_ORIGIN ? t('heritageTree.otherOrigin') : countryName(origin);
}

function hslToHex(hue, saturation, lightness) {
  const channel = (n) => {
    const k = (n + hue / 30) % 12;
    const value = lightness - saturation * Math.min(lightness, 1 - lightness) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/**
 * Every country keeps its colour in every tree. `badge` is dark enough for
 * white letters; `graph` shows on a light and on a dark card.
 */
export function originColor(origin, use = 'badge') {
  if (!origin || origin === OTHER_ORIGIN) return use === 'badge' ? '#5f6664' : '#8a918f';
  const number = [...origin].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0), 0);
  // The golden angle keeps neighbouring numbers far apart on the colour wheel.
  const hue = (number * 137.508) % 360;
  return use === 'badge' ? hslToHex(hue, 0.5, 0.3) : hslToHex(hue, 0.45, 0.5);
}
