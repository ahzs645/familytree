/**
 * What stands in for a person with no recorded name, in the reader's language.
 * Outside models/ and React so summaries, charts and reports all use it.
 */
import { getCurrentLocalization } from './i18n.js';
import { MESSAGE_CATALOGS, translate } from './translate.js';

/** The English placeholder; compare with `isNoName`, show `noNameLabel()`. */
export const NO_NAME = 'No name recorded';

const LABELS = new Set([
  NO_NAME,
  ...Object.values(MESSAGE_CATALOGS).map((catalog) => catalog?.persons?.unnamedGroup).filter(Boolean),
]);

export function noNameLabel() {
  return translate('persons.unnamedGroup', {}, { localization: getCurrentLocalization() });
}

/** Whether a display name is the placeholder, in whichever language it was made. */
export function isNoName(name) {
  return !name || LABELS.has(name);
}
