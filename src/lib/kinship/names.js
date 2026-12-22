/** Name a relationship path in the reader's language. */
import { languageCode } from '../i18n.js';
import { toKinshipPath } from './steps.js';
import { arabicKinshipName } from './arabic.js';
import { englishKinshipName } from './english.js';
import { vietnameseKinshipName } from './vietnamese.js';

const NAMERS = {
  ar: arabicKinshipName,
  vi: vietnameseKinshipName,
};

/**
 * What the last person on the path is to the first.
 *
 * @param {Array<any>} steps path steps from relationshipPath.js or graph.js
 * @param {string|{locale?: string}} [localization]
 */
export function kinshipName(steps, localization = 'en') {
  const locale = typeof localization === 'string' ? localization : localization?.locale;
  const name = NAMERS[languageCode(locale || 'en')] || englishKinshipName;
  return name(toKinshipPath(steps));
}

/** Join several terms for one person: «زوجة، ابنة عم». */
export function joinKinshipNames(names, localization = 'en') {
  const locale = typeof localization === 'string' ? localization : localization?.locale;
  return names.join(languageCode(locale || 'en') === 'ar' ? '، ' : ', ');
}
