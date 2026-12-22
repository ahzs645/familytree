/**
 * What a place layout is called: the country in the reader's language, with
 * the part of it the layout is for ("Canada (Territory)"), or how many parts a
 * layout for no country in particular has.
 */
const GENERIC = {
  Generic: 'any',
  'Generic OneComponent': 'onePart',
  'Generic TwoComponents': 'twoParts',
  'Generic ThreeComponents': 'threeParts',
};

export function placeTemplateName(record, { t, language = 'en' }) {
  const fields = record?.fields || {};
  const name = fields.name?.value || fields.title?.value || '';
  if (GENERIC[name]) return t(`placesPage.layout.${GENERIC[name]}`);
  const [, base, variant = ''] = /^(.*?)(?:\s*\(([^)]+)\))?$/.exec(name) || [];
  const code = String(fields.countryIdentifier?.value || '').toUpperCase();
  const country = base === 'England' ? t('placesPage.layout.England') : countryName(code, language) || base;
  if (!country) return record?.recordName || '';
  if (!variant) return country;
  return t('placesPage.layout.variant', { country, variant: t(`placesPage.layout.${variant}`, { defaultValue: variant }) });
}

function countryName(code, language) {
  if (!/^[A-Z]{2}$/.test(code)) return '';
  try {
    return new Intl.DisplayNames([language], { type: 'region', fallback: 'none' }).of(code) || '';
  } catch {
    return '';
  }
}
