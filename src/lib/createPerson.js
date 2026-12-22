/**
 * Create a person with their first facts, and link them to the relative they
 * were added from.
 */
import { generateId } from './ids.js';
import { refValue } from './recordRef.js';
import { createWithChangeLog } from './recordWrite.js';
import { linkExistingRelative } from './relativeLinks.js';

const RELATION_LINKS = {
  father: 'parent', mother: 'parent', partner: 'spouse', son: 'child', daughter: 'child', brother: 'sibling', sister: 'sibling',
};

function eventRecord(personId, type, date) {
  return {
    recordName: generateId('pe'),
    recordType: 'PersonEvent',
    fields: {
      person: { value: refValue(personId, 'Person'), type: 'REFERENCE' },
      conclusionType: { value: refValue(type, 'ConclusionPersonEventType'), type: 'REFERENCE' },
      ...(date ? { date: { value: date, type: 'STRING' } } : null),
    },
  };
}

/** Resolves to `{ id, linked }`; `linked` is false when the person was created but the relationship was not. */
export async function createPerson({
  firstName = '', lastName = '', gender, birthDate = '', deathDate = '',
  relation = '', anchorId = '', partnerId = '', preferences = null,
}) {
  const id = generateId('person');
  const text = (value) => ({ value, type: 'STRING' });
  const fullName = [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
  await createWithChangeLog({
    recordName: id,
    recordType: 'Person',
    fields: {
      firstName: text(firstName.trim()),
      lastName: text(lastName.trim()),
      gender: { value: gender, type: 'INT64' },
      ...(fullName ? { cached_fullName: text(fullName) } : null),
      ...(birthDate ? { cached_birthDate: text(birthDate) } : null),
      ...(deathDate ? { cached_deathDate: text(deathDate) } : null),
    },
  });
  if (birthDate) await createWithChangeLog(eventRecord(id, 'Birth', birthDate));
  if (deathDate) await createWithChangeLog(eventRecord(id, 'Death', deathDate));

  const defaults = preferences?.editControllers;
  const extra = defaults?.applyDefaultEvents ? defaults.defaultEventType : '';
  if (extra && extra !== 'none' && !(extra === 'Birth' && birthDate) && !(extra === 'Death' && deathDate)) {
    await createWithChangeLog(eventRecord(id, extra));
  }

  const link = RELATION_LINKS[relation];
  if (!anchorId || !link) return { id, linked: true };
  try {
    await linkExistingRelative(anchorId, id, link, { partnerId });
    return { id, linked: true };
  } catch (error) {
    console.warn('Could not link the new person to their relative', error);
    return { id, linked: false };
  }
}
