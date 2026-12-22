/**
 * Which country a place is in, as one name in the reader's language.
 *
 * The last part of a place's name is only sometimes a country — it can as well
 * be a town or a province — and the same country is written "Iraq" on one
 * place and "العراق" on the next. A name counts as a country when it is one,
 * in any of the languages below; what the place's own country field says counts
 * even when it is not a country today.
 */
import { getCurrentLocalization, languageCode } from './i18n.js';
import { readField } from './schema.js';

const LANGUAGES = ['en', 'ar', 'vi', 'de', 'fr', 'es', 'it', 'nl', 'pt', 'ru', 'pl', 'cs', 'hu', 'sv', 'nb', 'da', 'fi', 'tr', 'fa'];
const OTHER_NAMES = {
  US: ['usa', 'u.s.a.', 'united states of america', 'أمريكا', 'الولايات المتحدة الأمريكية'],
  GB: ['uk', 'great britain', 'england', 'scotland', 'wales', 'northern ireland', 'بريطانيا', 'إنجلترا'],
  AE: ['uae', 'الإمارات'],
  SA: ['ksa', 'السعودية'],
  TR: ['turkey'],
  CZ: ['czech republic'],
  NL: ['holland'],
  PS: ['palestine', 'فلسطين'],
  RU: ['russian federation'],
  VN: ['viet nam', 'việt nam'],
  SY: ['سورية'],
};

const fold = (name) => String(name).normalize('NFKD').replace(/\p{M}/gu, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').toLowerCase().trim();

let codes = null;
const shown = new Map();

function displayNames(language) {
  if (!shown.has(language)) shown.set(language, new Intl.DisplayNames([language], { type: 'region', fallback: 'none' }));
  return shown.get(language);
}

/** Every known way to write a country, folded, to its two-letter code. */
function countryCodes() {
  if (codes) return codes;
  codes = new Map();
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  // Codes that name something other than a country (EU, UN, "unknown region"…).
  const skipped = new Set(['EU', 'EZ', 'UN', 'ZZ', 'XA', 'XB', 'QO']);
  for (const language of LANGUAGES) {
    for (const first of letters) {
      for (const second of letters) {
        const code = first + second;
        const name = skipped.has(code) ? null : displayNames(language).of(code);
        if (name && !codes.has(fold(name))) codes.set(fold(name), Intl.getCanonicalLocales(`und-${code}`)[0].slice(-2));
      }
    }
  }
  for (const [code, names] of Object.entries(OTHER_NAMES)) {
    for (const name of names) codes.set(fold(name), code);
  }
  return codes;
}

/** The country's two-letter code; its name as recorded when it is no country today; '' when the place does not say. */
export function placeCountryId(place) {
  const recorded = String(readField(place, ['country', 'placetemplate_keyname_country'], '') || '').trim();
  const written = String(readField(place, ['cached_normallocationString', 'cached_normalLocationString', 'cached_standardizedLocationString', 'placeName'], '') || '');
  const last = written.split(/[,،]/).map((part) => part.trim()).filter(Boolean).at(-1) || '';
  return countryCodes().get(fold(recorded || last)) || recorded;
}

/** The name of what placeCountryId() returned. */
export function countryName(id, localization = getCurrentLocalization()) {
  if (!/^[A-Z]{2}$/.test(id)) return id || '';
  return displayNames(languageCode(localization?.locale || localization)).of(id) || displayNames('en').of(id) || id;
}

/** The country's name, or '' when the place does not say. */
export function placeCountry(place, localization = getCurrentLocalization()) {
  return countryName(placeCountryId(place), localization);
}
