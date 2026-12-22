/**
 * Whom a page about "one person" opens on: whoever the reader was last looking
 * at, else the tree's start person, else the first one listed. The first in
 * alphabetical order is nobody in particular, so it comes last.
 */
export function defaultPersonId(persons, activePersonId, startPersonId) {
  const known = (id) => Boolean(id) && persons.some((person) => person.recordName === id);
  if (known(activePersonId)) return activePersonId;
  if (known(startPersonId)) return startPersonId;
  return persons[0]?.recordName || '';
}
