/** Name a relationship path in the reader's language. */
import { languageCode } from '../i18n.js';
import { toKinshipPath } from './steps.js';
import { arabicKinshipName } from './arabic.js';
import { czechKinshipName } from './czech.js';
import { danishKinshipName } from './danish.js';
import { dutchKinshipName } from './dutch.js';
import { englishKinshipName } from './english.js';
import { finnishKinshipName } from './finnish.js';
import { frenchKinshipName } from './french.js';
import { germanKinshipName } from './german.js';
import { hungarianKinshipName } from './hungarian.js';
import { italianKinshipName } from './italian.js';
import { norwegianKinshipName } from './norwegian.js';
import { polishKinshipName } from './polish.js';
import { portugueseKinshipName } from './portuguese.js';
import { russianKinshipName } from './russian.js';
import { spanishKinshipName } from './spanish.js';
import { swedishKinshipName } from './swedish.js';
import { vietnameseKinshipName } from './vietnamese.js';

const NAMERS = {
  ar: arabicKinshipName,
  cs: czechKinshipName,
  da: danishKinshipName,
  de: germanKinshipName,
  es: spanishKinshipName,
  fi: finnishKinshipName,
  fr: frenchKinshipName,
  hu: hungarianKinshipName,
  it: italianKinshipName,
  nb: norwegianKinshipName,
  nl: dutchKinshipName,
  pl: polishKinshipName,
  pt: portugueseKinshipName,
  ru: russianKinshipName,
  sv: swedishKinshipName,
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
