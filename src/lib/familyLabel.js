import { formatList } from './i18n.js';
import { personDisplayName } from './personDisplayName.js';
import { readRef } from './schema.js';

/**
 * A family by its partners' names, read from the people themselves: the name
 * cached on the family record is only there for imported trees.
 *
 *   people  Map of recordName to person summary
 */
export function familyLabel(family, people) {
  const names = ['man', 'woman']
    .map((field) => people.get(readRef(family?.fields?.[field])))
    .filter(Boolean)
    .map((person) => personDisplayName(person));
  return names.length ? formatList(names) : family?.fields?.cached_familyName?.value || '';
}
