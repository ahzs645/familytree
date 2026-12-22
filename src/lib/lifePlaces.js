/**
 * Where people were born and died.
 *
 * The place is kept on the Birth or Death event, not on the person. Imports
 * from other programs may put it on the person as well; that one wins.
 */
import { refToRecordName } from './recordRef.js';
import { readConclusionType } from './schema.js';

const FIELDS = { Birth: 'birthPlace', Death: 'deathPlace' };

const placeRef = (event) => refToRecordName(event?.fields?.assignedPlace?.value) || refToRecordName(event?.fields?.place?.value) || '';

/** `(person, 'birthPlace' | 'deathPlace') => place id or ''`, from all PersonEvent records. */
export function lifePlaceFinder(personEvents) {
  const byKey = new Map();
  for (const event of personEvents || []) {
    const field = FIELDS[readConclusionType(event)];
    const place = field && placeRef(event);
    const key = place && `${refToRecordName(event.fields?.person?.value)}:${field}`;
    if (key && !byKey.has(key)) byKey.set(key, place);
  }
  return (person, field) => refToRecordName(person?.fields?.[field]?.value) || byKey.get(`${person?.recordName}:${field}`) || '';
}
