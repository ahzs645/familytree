import en from '../locales/en.json';
import { DEFAULT_LOCALIZATION, getCurrentLocalization, languageCode, resolveLocalization } from './i18n.js';

/**
 * Catalogs that are in memory. English is bundled because every lookup falls
 * back to it; the rest arrive through `loadCatalog()` (web) or
 * `registerCatalog()` (tests, and hosts that bundle everything, like the
 * mobile app), so a reader only downloads the language they use.
 */
export const MESSAGE_CATALOGS = { en };

const CATALOG_LOADERS = {
  ar: () => import('../locales/ar.json'),
  cs: () => import('../locales/cs.json'),
  da: () => import('../locales/da.json'),
  de: () => import('../locales/de.json'),
  es: () => import('../locales/es.json'),
  fi: () => import('../locales/fi.json'),
  fr: () => import('../locales/fr.json'),
  hu: () => import('../locales/hu.json'),
  it: () => import('../locales/it.json'),
  nb: () => import('../locales/nb.json'),
  nl: () => import('../locales/nl.json'),
  pl: () => import('../locales/pl.json'),
  pt: () => import('../locales/pt.json'),
  ru: () => import('../locales/ru.json'),
  sv: () => import('../locales/sv.json'),
  vi: () => import('../locales/vi.json'),
};

const pendingLoads = new Map();

export function registerCatalog(language, messages) {
  MESSAGE_CATALOGS[languageCode(language)] = messages;
}

/**
 * Make `locale`'s catalog available to `translate()`. Resolves immediately when
 * it is already in memory. A failed download resolves to `false` rather than
 * throwing, so the interface stays usable in English, and is retried on the
 * next call.
 */
export function loadCatalog(locale) {
  const lang = languageCode(locale || DEFAULT_LOCALIZATION.locale);
  if (isCatalogLoaded(lang) || !CATALOG_LOADERS[lang]) return Promise.resolve(true);
  if (!pendingLoads.has(lang)) {
    pendingLoads.set(lang, CATALOG_LOADERS[lang]()
      .then((module) => {
        registerCatalog(lang, module.default || module);
        return true;
      })
      .catch(() => false)
      .finally(() => pendingLoads.delete(lang)));
  }
  return pendingLoads.get(lang);
}

export function isCatalogLoaded(locale) {
  return Object.prototype.hasOwnProperty.call(MESSAGE_CATALOGS, languageCode(locale || ''));
}

/** Whether the interface itself is translated into `locale` (loaded or not). */
export function hasMessageCatalog(locale) {
  const lang = languageCode(locale || '');
  return isCatalogLoaded(lang) || Object.prototype.hasOwnProperty.call(CATALOG_LOADERS, lang);
}

function catalogForLocale(locale) {
  const lang = languageCode(locale || DEFAULT_LOCALIZATION.locale);
  return MESSAGE_CATALOGS[lang] || MESSAGE_CATALOGS.en;
}

function getMessage(catalog, key) {
  return String(key || '').split('.').reduce((cursor, part) => (
    cursor && Object.prototype.hasOwnProperty.call(cursor, part) ? cursor[part] : undefined
  ), catalog);
}

export function translate(key, params = {}, options = {}) {
  const localization = options.localization ? resolveLocalization(options.localization) : getCurrentLocalization();
  const catalog = catalogForLocale(localization.locale);
  const fallbackCatalog = MESSAGE_CATALOGS.en;
  const raw = getMessage(catalog, key) ?? getMessage(fallbackCatalog, key);
  if (raw == null) {
    // When the key is missing from every catalog, prefer the caller's
    // defaultValue (passed via params.defaultValue) over showing the raw key.
    if (params && Object.prototype.hasOwnProperty.call(params, 'defaultValue')) {
      return interpolate(String(params.defaultValue ?? ''), params);
    }
    return String(key || '');
  }
  const value = typeof raw === 'object' && raw !== null
    ? pluralMessage(raw, params.count, localization.locale)
    : raw;
  return interpolate(String(value), params);
}

function pluralMessage(forms, count, locale) {
  const category = new Intl.PluralRules(locale).select(Number(count ?? 0));
  return forms[category] ?? forms.other ?? forms.one ?? Object.values(forms)[0] ?? '';
}

function interpolate(template, params = {}) {
  return template.replace(/\{(\w+)\}/g, (_match, name) => (
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : ''
  ));
}

/** `[key, message]` for every leaf; plural form sets expand to `key.one`, … */
export function flattenMessages(object, prefix = '') {
  return Object.entries(object || {}).flatMap(([key, value]) => {
    const next = prefix ? `${prefix}.${key}` : key;
    return value && typeof value === 'object' ? flattenMessages(value, next) : [[next, value]];
  });
}

export function flattenKeys(object, prefix = '') {
  const out = [];
  for (const [key, value] of Object.entries(object || {})) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !isPluralObject(value)) out.push(...flattenKeys(value, next));
    else out.push(next);
  }
  return out;
}

/**
 * A plural form set — the leaf shape `pluralMessage` consumes — is an object
 * whose keys are ALL CLDR plural categories and whose values are all strings.
 *
 * This used to return true when *any* key matched, which quietly swallowed 55
 * ordinary namespaces that happen to contain a message called "other" — `nav`
 * among them, because of `nav.other: "Other"`. `flattenKeys` stopped at those
 * nodes, so the en/ar alignment test below was silently not checking a single
 * `nav.*` key. Only `flattenKeys` calls this; `translate()` branches on
 * `typeof raw === 'object'` at the resolved leaf, so tightening it cannot
 * change what any message renders as.
 */
function isPluralObject(value) {
  const pluralKeys = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
  const keys = Object.keys(value || {});
  return keys.length > 0
    && keys.every((key) => pluralKeys.has(key))
    && Object.values(value).every((form) => typeof form === 'string');
}
