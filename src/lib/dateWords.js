/**
 * Reading the wording of a date: Arabic-Indic and Persian digits, Arabic
 * qualifiers ("حوالي", "بين … و …"), calendar markers ("هـ", "م") and the
 * Gregorian month names used across the Arab world. Pure text, no calendars
 * arithmetic, so both dateQualifiers.js and genealogyDate.js can use it.
 */

const BIDI_MARKS_RE = /[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g;

/** ٠١٢٣ and ۰۱۲۳ to 0123; invisible direction marks removed. */
export function normalizeDateDigits(value) {
  return String(value ?? '')
    .replace(BIDI_MARKS_RE, '')
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

/** Drop the spelling differences that do not change an Arabic word. */
export function foldArabic(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u0610-\u061a\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىی]/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/ة/g, 'ه');
}

const ABOUT_WORDS = 'حوالي|حوالى|نحو|قرابة|زهاء|تقريبا|تقريباً|تقريبًا';
const UNTIL_WORDS = 'إلى|الى|حتى';

const ARABIC_QUALIFIERS = [
  [/^(?:ما\s+)?بين\s+(.+?)\s+(?:و\s*|إلى\s+|الى\s+|حتى\s+)(.+)$/u, (m) => `BET ${m[1]} AND ${m[2]}`],
  [new RegExp(`^(?:من|منذ)\\s+(.+?)\\s+(?:${UNTIL_WORDS})\\s+(.+)$`, 'u'), (m) => `FROM ${m[1]} TO ${m[2]}`],
  [/^(?:من|منذ)\s+(.+)$/u, (m) => `FROM ${m[1]}`],
  [new RegExp(`^(?:${UNTIL_WORDS})\\s+(.+)$`, 'u'), (m) => `TO ${m[1]}`],
  [new RegExp(`^(?:${ABOUT_WORDS})\\s+(.+)$`, 'u'), (m) => `ABT ${m[1]}`],
  [new RegExp(`^(.+?)\\s+(?:${ABOUT_WORDS})$`, 'u'), (m) => `ABT ${m[1]}`],
  [/^قبل\s+(.+)$/u, (m) => `BEF ${m[1]}`],
  [/^بعد\s+(.+)$/u, (m) => `AFT ${m[1]}`],
];

/** "حوالي 1380 هـ" → "ABT 1380 هـ". Anything else comes back unchanged. */
export function arabicQualifiersToGedcom(text) {
  const value = String(text ?? '').trim();
  for (const [pattern, build] of ARABIC_QUALIFIERS) {
    const match = value.match(pattern);
    if (match) return build(match);
  }
  return value;
}

/** Keys are written the way foldArabic() leaves them. */
const ARABIC_GREGORIAN_MONTHS = new Map(Object.entries({
  1: 'يناير|كانون الثاني|كانون ثاني|جانفي|ك2',
  2: 'فبراير|شباط|فيفري|فبرائر',
  3: 'مارس|اذار|مارت',
  4: 'ابريل|نيسان|افريل|ابرايل',
  5: 'مايو|ايار|ماي|مايس',
  6: 'يونيو|حزيران|جوان|يونيه|يونية',
  7: 'يوليو|تموز|جويليه|يوليه|يوليوز',
  8: 'اغسطس|اب|اوت|غشت',
  9: 'سبتمبر|ايلول|شتنبر',
  10: 'اكتوبر|تشرين الاول|تشرين اول|ت1',
  11: 'نوفمبر|تشرين الثاني|تشرين ثاني|نونبر|ت2',
  12: 'ديسمبر|كانون الاول|كانون اول|دجنبر|ك1',
}).flatMap(([month, names]) => names.split('|').map((name) => [name, Number(month)])));

export function arabicGregorianMonthNumber(name) {
  const key = foldArabic(name).replace(/\s+/g, ' ').trim();
  return ARABIC_GREGORIAN_MONTHS.get(key) || null;
}

const MARKERS = [
  // Solar Hijri (Iran, Afghanistan) and "before the Hijra": recognized so they
  // are never mistaken for lunar years, but not converted.
  ['unsupported', /^(.*[\d\s])(?:ه\.?\s*ش\.?|ش|ه?جري\s+شمسي|شمسي|خورشيدي|ق\.?\s*ه\.?|قبل الهجره)$/u],
  ['hijri', /^(.*[\d\s])(?:ه\.?(?:\s*ق\.?)?|هجري(?:ه)?(?:\s+قمري(?:ه)?)?|للهجره|A\.?\s?H\.?|H\.?|hijri|hegirae?)$/iu],
  ['bc', /^(.*[\d\s])(?:ق\.?\s*م\.?|قبل الميلاد)$/u],
  ['gregorian', /^(.*[\d\s])(?:م\.?|ميلادي(?:ه)?|للميلاد)$/u],
  ['hijri', /^A\.?H\.?\s+(.+)$/i],
];

/**
 * Split "1380 هـ" into { marker: 'hijri', rest: '1380' }. `marker` is null when
 * the text does not say which calendar it is in.
 */
export function consumeCalendarMarker(text) {
  const value = foldArabic(normalizeDateDigits(text)).trim();
  for (const [marker, pattern] of MARKERS) {
    const match = value.match(pattern);
    if (match && /\d/.test(match[1])) return { marker, rest: match[1].trim() };
  }
  return { marker: null, rest: value };
}

const LEADING_WORDS_RE = /^(?:(?:يوم\s+)?(?:السبت|الاحد|الاثنين|الثلاثاء|الاربعاء|الخميس|الجمعه)\s+|في\s+|سنه\s+|عام\s+)+/u;

/** Remove "سنة", "عام" and weekday names in front of an already folded date. */
export function stripLeadingDateWords(text) {
  return String(text ?? '').replace(LEADING_WORDS_RE, '').trim();
}
