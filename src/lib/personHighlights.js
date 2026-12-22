import { Gender } from '../models/index.js';

/**
 * What can make a person stand out, for the Distinctive Persons page. Rows come
 * from `loadDistinctivePersonRows`.
 *
 * `gap: true` marks a criterion that finds incomplete records rather than
 * remarkable lives. Those match most of any real tree, so the page never turns
 * them on by itself.
 */
export const HIGHLIGHT_CRITERIA = [
  { id: 'manyChildren', test: (row) => row.gender === Gender.Female && row.childrenCount > 4 },
  { id: 'diedOld', test: (row) => lifespan(row) >= 80 },
  { id: 'diedYoung', test: (row) => lifespan(row) >= 0 && lifespan(row) < 10 },
  { id: 'earlyMarriage', test: (row) => row.marriageAge != null && row.marriageAge < 18 },
  { id: 'lateMarriage', test: (row) => row.marriageAge != null && row.marriageAge > 40 },
  { id: 'youngParents', test: (row) => parentAges(row).some((age) => age < 18) },
  { id: 'oldParents', test: (row) => parentAges(row).some((age) => age > 40) },
  { id: 'marker', test: (row) => Boolean(row.markerField) },
  { id: 'bookmarked', test: (row) => Boolean(row.bookmarked) },
  { id: 'startPerson', test: (row) => Boolean(row.startPerson) },
  { id: 'hasPhoto', gap: true, test: (row) => Boolean(row.hasPhoto) },
  { id: 'missingBirth', gap: true, test: (row) => !row.birthDate },
  { id: 'missingDeath', gap: true, test: (row) => !row.deathDate },
  { id: 'missingSurname', gap: true, test: (row) => !row.lastName },
];

function lifespan(row) {
  return row.birthYear && row.deathYear ? row.deathYear - row.birthYear : NaN;
}

function parentAges(row) {
  return [row.fatherAgeAtBirth, row.motherAgeAtBirth].filter((age) => age != null);
}

/** What the page looks for when it opens. */
export function defaultHighlightIds() {
  return HIGHLIGHT_CRITERIA.filter((criterion) => !criterion.gap).map((criterion) => criterion.id);
}

/** Each row with the ids of the criteria it meets, in the order above. */
export function withHighlights(rows) {
  return rows.map((row) => ({
    ...row,
    highlights: HIGHLIGHT_CRITERIA.filter((criterion) => criterion.test(row)).map((criterion) => criterion.id),
  }));
}

export function filterByHighlights(rows, selectedIds, matchMode = 'any') {
  const ids = [...selectedIds];
  if (!ids.length) return rows;
  return rows.filter((row) => (matchMode === 'all'
    ? ids.every((id) => row.highlights.includes(id))
    : ids.some((id) => row.highlights.includes(id))));
}
