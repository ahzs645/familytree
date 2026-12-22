/** Sorting, filtering and lettering of the people list. Pure, so it can be tested. */
import { normalizeSearchText } from '@core/i18n.js';
import type { Person, Sex } from '@/data/family';
import type { Formatter } from '@/i18n/format';

export type PeopleSort = 'given' | 'family' | 'oldest' | 'youngest';

export interface PeopleFilter {
  sex: Sex | null;
  life: 'living' | 'deceased' | null;
  bookmarked: boolean;
  noBirth: boolean;
  noParents: boolean;
}

export const NO_FILTER: PeopleFilter = { sex: null, life: null, bookmarked: false, noBirth: false, noParents: false };

export const countFilters = (filter: PeopleFilter) => Object.values(filter).filter(Boolean).length;

export type ListItem = { kind: 'letter'; key: string; label: string } | { kind: 'person'; key: string; person: Person };

const familyName = (person: Person) => String(person.record.fields.lastName?.value ?? '').trim();

/** "الزيتوني" files under ز, as in an Arabic directory. */
const directoryKey = (name: string) => name.replace(/^ال(?=\S{2})/, '');

function letterOf(text: string, app: Formatter): string {
  const normalized = normalizeSearchText(text, app.localization as never) as string;
  const first = [...normalized][0] ?? '';
  return /\p{L}/u.test(first) ? first.toLocaleUpperCase(app.localization.locale) : '';
}

export function buildPeopleList(people: Person[], sort: PeopleSort, filter: PeopleFilter, app: Formatter): ListItem[] {
  const kept = people.filter((person) => (
    (!filter.sex || person.sex === filter.sex)
    && (!filter.life || (filter.life === 'living' ? person.living : person.deceased))
    && (!filter.bookmarked || person.bookmarked)
    && (!filter.noBirth || person.birthYear == null)
    && (!filter.noParents || (!person.fatherId && !person.motherId))
  ));

  const rows = kept.map((person) => {
    if (sort === 'oldest' || sort === 'youngest') {
      const { birthYear } = person;
      return {
        person,
        rank: birthYear == null ? 1 : 0,
        number: birthYear == null ? 0 : sort === 'oldest' ? birthYear : -birthYear,
        text: person.sortName,
        section: birthYear == null ? app.t('people.noYear') : app.t('people.decade', { year: app.year(Math.floor(birthYear / 10) * 10) }),
      };
    }
    const family = sort === 'family' ? directoryKey(familyName(person)) : '';
    const text = sort === 'family' ? family : person.sortName;
    const missing = !person.named || !text;
    return {
      person,
      rank: missing ? 1 : 0,
      number: 0,
      text: missing ? person.name : sort === 'family' ? `${family} ${person.sortName}` : person.sortName,
      section: missing ? app.t(sort === 'family' && person.named ? 'people.noFamilyName' : 'people.noName') : letterOf(text, app) || '#',
    };
  });
  rows.sort((a, b) => a.rank - b.rank || a.number - b.number || app.compare(a.text, b.text));

  const items: ListItem[] = [];
  let section: string | null = null;
  for (const row of rows) {
    if (row.section !== section) {
      section = row.section;
      items.push({ kind: 'letter', key: `letter:${items.length}`, label: section });
    }
    items.push({ kind: 'person', key: row.person.id, person: row.person });
  }
  return items;
}
