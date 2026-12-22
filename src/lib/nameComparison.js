/**
 * Spelling-insensitive forms of names, for deciding whether two records name
 * the same person. Looser than search normalization: it also drops the article
 * and joins compound names, so «عبد الله» meets «عبدالله» and «العلي» «علي».
 */
import { DEFAULT_LOCALIZATION, normalizeSearchText } from './i18n.js';

/** Letters and diacritics folded, spacing tidied; word structure kept. */
export function comparableText(value) {
  return normalizeSearchText(value, DEFAULT_LOCALIZATION, { stripHonorifics: false })
    .replace(/ی/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Words that open a compound name and belong to the next one. */
const OPENS_COMPOUND = new Set(['عبد', 'ابو', 'ابي', 'ام']);
/** Words that close a compound name and belong to the previous one. */
const CLOSES_COMPOUND = new Set(['الله', 'الدين']);
const CONNECTIVES = new Set(['بن', 'ابن', 'بنت']);

export function comparableName(value) {
  const text = comparableText(value).replace(/ء/g, '');
  const words = [];
  let joinNext = false;
  for (const word of text.split(' ')) {
    if (!word || (words.length && CONNECTIVES.has(word))) continue;
    if (words.length && (joinNext || CLOSES_COMPOUND.has(word))) words[words.length - 1] += word;
    else words.push(word);
    joinNext = OPENS_COMPOUND.has(word);
  }
  return words
    .map((word) => (word.length >= 5 && word.startsWith('ال') ? word.slice(2) : word))
    .join(' ');
}

function editDistance(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = row;
  }
  return previous[b.length];
}

/** 0…1 likeness of two already comparable strings. */
export function textSimilarity(a, b) {
  if (a === b) return 1;
  if (!a || !b) return 0;
  return 1 - editDistance(a, b) / Math.max(a.length, b.length);
}
