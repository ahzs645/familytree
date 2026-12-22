import { functionLabelKey } from '../../lib/navigationLabels.js';

/** A page's name in the reader's language, for the settings that list pages. */
export function destinationName(item, t) {
  const key = functionLabelKey(item.to);
  return key ? t(key, { defaultValue: item.label }) : item.label;
}
