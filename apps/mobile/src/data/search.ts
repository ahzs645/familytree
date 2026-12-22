/**
 * People search with the core's Arabic-aware matching.
 *
 * `matchesSearchText` expands spelling and transliteration variants of the
 * text on every call. For a list filtered on each keystroke that is wasted
 * work, so the expanded forms are kept per person and only the query is
 * expanded anew. The rule itself is the core's: see `matchesSearchText`.
 */
import { normalizeSearchText, searchTextForms, searchTokenVariants } from '@core/i18n.js';
import type { FamilyModel, Person } from './family';

type Localization = { locale: string };

const SPLIT = /[^\p{L}\p{N}@_-]+/u;
const formsCache = new WeakMap<Person, string[]>();

function formsOf(person: Person, localization: Localization) {
  let forms = formsCache.get(person);
  if (!forms) {
    forms = searchTextForms(person.searchText || person.name, localization as never) as string[];
    formsCache.set(person, forms);
  }
  return forms;
}

export function searchPeople(model: FamilyModel, query: string, localization: Localization): Person[] {
  const target = normalizeSearchText(query, localization as never) as string;
  if (!target) return model.people;
  const words = target.split(SPLIT).filter(Boolean);
  const groups = words.map((word) => searchTokenVariants(word, localization as never) as string[]);

  const hits: { person: Person; rank: number }[] = [];
  for (const person of model.people) {
    const forms = formsOf(person, localization);
    const direct = forms.some((form) => form.includes(target));
    const matched = direct || (groups.length > 0 && groups.every((variants) => (
      variants.some((variant) => forms.some((form) => form.includes(variant)))
    )));
    if (!matched) continue;
    const own = normalizeSearchText(person.name, localization as never) as string;
    const rank = own.startsWith(target) ? 0
      : ` ${own}`.includes(` ${words[0]}`) ? 1
      : direct ? 2 : 3;
    hits.push({ person, rank });
  }
  return hits.sort((a, b) => a.rank - b.rank).map((hit) => hit.person);
}
