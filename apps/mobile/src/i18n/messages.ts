import { SUPPORTED_LOCALES } from '@core/i18n.js';
import { isCatalogLoaded, registerCatalog, translate } from '@core/translate.js';
import { CATALOGS } from './catalogs';

export type Language = keyof typeof CATALOGS;

export const LANGUAGES = SUPPORTED_LOCALES.map(({ value, nativeLabel }) => ({ code: value as Language, label: nativeLabel }));

registerCatalog('en', CATALOGS.en());

export function loadLanguage(language: Language): void {
  if (!isCatalogLoaded(language)) registerCatalog(language, CATALOGS[language]());
}

export { translate };
