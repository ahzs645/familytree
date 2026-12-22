/**
 * Looking somebody up on other sites, and writing what was found back onto
 * the person.
 */
import { getAppDataClient } from './data/AppDataClient.js';
import { saveWithChangeLog } from './changeLog.js';
import { createRecordEnvelope, createWithChangeLog } from './recordWrite.js';
import { gregorianDateText } from './genealogyDate.js';
import { generateId } from './ids.js';
import { readConclusionType, writeRef, readField } from './schema.js';

/** Sites by name; `custom` is the reader's own address. */
export const SEARCH_SITES = Object.freeze({
  familysearch: 'FamilySearch',
  ancestry: 'Ancestry',
  findagrave: 'Find a Grave',
  google: 'Google',
  custom: '',
});

export const FOUND_KINDS = Object.freeze(['note', 'firstName', 'nameMiddle', 'lastName', 'birthDate', 'birthPlace', 'deathDate', 'deathPlace']);

function year(value) {
  return gregorianDateText(value).match(/\d{4}/)?.[0] || '';
}

const encode = (value) => encodeURIComponent(String(value || '').trim());

/** The address to open, or '' when there is nobody or no address to search. */
export function searchUrl(site, customUrl, person) {
  if (!person) return '';
  const data = {
    firstName: person.firstName || '',
    lastName: person.lastName || '',
    fullName: person.fullName || '',
    birthYear: year(person.birthDate),
    deathYear: year(person.deathDate),
  };
  switch (site) {
    case 'familysearch':
      return `https://www.familysearch.org/search/record/results?q.givenName=${encode(data.firstName)}&q.surname=${encode(data.lastName)}`
        + (data.birthYear ? `&q.birthLikeDate.from=${data.birthYear}&q.birthLikeDate.to=${data.birthYear}` : '');
    case 'ancestry':
      return `https://www.ancestry.com/search/?name=${encode(`${data.firstName} ${data.lastName}`)}`;
    case 'findagrave':
      return `https://www.findagrave.com/memorial/search?firstname=${encode(data.firstName)}&lastname=${encode(data.lastName)}`;
    case 'google':
      return `https://www.google.com/search?q=${encode(`${data.fullName} genealogy ${data.birthYear}`)}`;
    default: {
      const url = String(customUrl || '').trim().replace(/\{(\w+)\}/g, (_match, key) => encode(data[key]));
      return /^https?:\/\//i.test(url) ? url : '';
    }
  }
}

/** Save something found about a person. The copies kept on the person record follow. */
export async function saveFound(personId, kind, value, { noteTitle = '' } = {}) {
  const { records } = getAppDataClient();
  const person = await records.get(personId);
  if (!person) throw new Error('Person not found.');
  const text = (content) => ({ value: content, type: 'STRING' });
  if (kind === 'note') {
    await createWithChangeLog({
      recordName: generateId('note'),
      recordType: 'Note',
      fields: {
        person: writeRef(personId, 'Person'),
        target: writeRef(personId, 'Person'),
        targetType: text('Person'),
        title: text(noteTitle),
        text: text(value),
        note: text(value),
      },
    });
    return;
  }
  if (['firstName', 'nameMiddle', 'lastName'].includes(kind)) {
    const fields = { ...person.fields, [kind]: text(value) };
    const fullName = ['firstName', 'nameMiddle', 'lastName'].map((part) => fields[part]?.value).filter(Boolean).join(' ');
    fields.cached_fullName = text(fullName);
    delete fields.cached_fullNameForSorting;
    await saveWithChangeLog({ ...person, fields });
    return;
  }
  const type = kind.startsWith('birth') ? 'Birth' : 'Death';
  const isDate = kind.endsWith('Date');
  const field = isDate ? { date: text(value) } : { place: writeRef((await findOrCreatePlace(value)).recordName, 'Place') };
  const { records: events } = await records.query('PersonEvent', { referenceField: 'person', referenceValue: personId, limit: 100000 });
  const event = events.find((record) => readConclusionType(record) === type);
  if (event) {
    await saveWithChangeLog({ ...event, fields: { ...event.fields, ...field } });
  } else {
    await createWithChangeLog({
      recordName: generateId('pe'),
      recordType: 'PersonEvent',
      fields: { person: writeRef(personId, 'Person'), conclusionType: writeRef(type, 'ConclusionPersonEventType'), ...field },
    });
  }
  if (isDate) await saveWithChangeLog({ ...person, fields: { ...person.fields, [`cached_${kind}`]: text(value) } });
}

async function findOrCreatePlace(name) {
  const { records } = await getAppDataClient().records.query('Place', { limit: 100000 });
  const found = records.find((record) => (
    String(readField(record, ['placeName', 'cached_standardizedLocationString', 'cached_displayName', 'name'], '')).toLowerCase() === name.toLowerCase()
  ));
  if (found) return found;
  const place = createRecordEnvelope('Place', 'place', { placeName: name, cached_standardizedLocationString: name });
  await createWithChangeLog(place);
  return place;
}
