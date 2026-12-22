/**
 * The texts of each language: the shared catalog of the web app, with the
 * strings only the phone needs under `m`. All are part of the app, so it works
 * offline from the first launch, but a language is only read when it is chosen.
 */
/* eslint-disable @typescript-eslint/no-require-imports */
export const CATALOGS = {
  cs: () => ({ ...require('@core-src/locales/cs.json'), m: require('../locales/cs.json') }),
  da: () => ({ ...require('@core-src/locales/da.json'), m: require('../locales/da.json') }),
  de: () => ({ ...require('@core-src/locales/de.json'), m: require('../locales/de.json') }),
  en: () => ({ ...require('@core-src/locales/en.json'), m: require('../locales/en.json') }),
  es: () => ({ ...require('@core-src/locales/es.json'), m: require('../locales/es.json') }),
  fr: () => ({ ...require('@core-src/locales/fr.json'), m: require('../locales/fr.json') }),
  it: () => ({ ...require('@core-src/locales/it.json'), m: require('../locales/it.json') }),
  hu: () => ({ ...require('@core-src/locales/hu.json'), m: require('../locales/hu.json') }),
  nl: () => ({ ...require('@core-src/locales/nl.json'), m: require('../locales/nl.json') }),
  nb: () => ({ ...require('@core-src/locales/nb.json'), m: require('../locales/nb.json') }),
  pl: () => ({ ...require('@core-src/locales/pl.json'), m: require('../locales/pl.json') }),
  pt: () => ({ ...require('@core-src/locales/pt.json'), m: require('../locales/pt.json') }),
  fi: () => ({ ...require('@core-src/locales/fi.json'), m: require('../locales/fi.json') }),
  sv: () => ({ ...require('@core-src/locales/sv.json'), m: require('../locales/sv.json') }),
  vi: () => ({ ...require('@core-src/locales/vi.json'), m: require('../locales/vi.json') }),
  ru: () => ({ ...require('@core-src/locales/ru.json'), m: require('../locales/ru.json') }),
  ar: () => ({ ...require('@core-src/locales/ar.json'), m: require('../locales/ar.json') }),
};
