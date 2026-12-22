import { routeLabelKey } from '../../lib/navigationLabels.js';

/** A page's name as the menu writes it, for the settings that list pages. */
export function destinationName(item, t) {
  const key = routeLabelKey(item.to);
  return key ? t(key, { defaultValue: item.label }) : item.label;
}
