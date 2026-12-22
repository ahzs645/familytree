/** Bringing people from FamilySearch into the tree. */
import { saveWithChangeLog } from './changeLog.js';
import { getAppDataClient } from './data/AppDataClient.js';
import { normalizeFamilySearchPerson } from './familySearchApi.js';
import { withFamilySearchVitalPlace } from './familySearchLocalSync.js';
import { createRecordEnvelope, createWithChangeLog } from './recordWrite.js';
import { linkExistingRelative } from './relativeLinks.js';
import { readConclusionType, readField, refValue } from './schema.js';
import { saveFound } from './webSearch.js';
import { Gender } from '../models/index.js';

export function placeLabelForImport(place) {
  return String(readField(place, ['cached_standardizedLocationString', 'cached_normallocationString', 'cached_displayName', 'placeName', 'name'], ''));
}

export function normalizePlaceName(value) {
  return String(value || '').trim().toLocaleLowerCase();
}

/** Turn one answer from the place sheet into a place, or into plain text. */
export async function materializePlaceResolution(resolution, existingPlaces, createdByName = new Map()) {
  if (!resolution || resolution.mode === 'text') return { placeId: '', text: resolution?.incoming || '' };
  if (resolution.mode === 'existing') return { placeId: resolution.placeId, text: '' };
  const name = String(resolution.corrected || resolution.incoming || '').trim();
  const key = normalizePlaceName(name);
  const prior = createdByName.get(key) || existingPlaces.find((place) => normalizePlaceName(placeLabelForImport(place)) === key);
  if (prior) return { placeId: prior.recordName, text: '' };
  const record = createRecordEnvelope('Place', 'place', {
    placeName: name,
    cached_standardizedLocationString: name,
    cached_normallocationString: name,
  });
  await createWithChangeLog(record);
  createdByName.set(key, record);
  return { placeId: record.recordName, text: '' };
}

/** Add the people, vital events and parents in `payloads` that the tree does not have. */
export async function importFamilySearchPayloads(payloads, resolutions, existingPlaces) {
  const client = getAppDataClient();
  const { records: existingPeople } = await client.records.query('Person', { limit: 100000 });
  const localByRemoteId = new Map(existingPeople.map((person) => [String(readField(person, ['familySearchID', 'familySearchId'], '')), person.recordName]).filter(([id]) => id));
  const remotePeople = new Map();
  const relationships = new Map();
  for (const payload of payloads || []) {
    const peopleInPayload = payload?.persons || (payload?.person ? [payload.person] : payload?.id ? [payload] : []);
    for (const person of peopleInPayload) {
      const normalized = normalizeFamilySearchPerson(person);
      if (normalized.id) remotePeople.set(normalized.id, { raw: person, normalized });
    }
    for (const relationship of payload?.relationships || []) {
      const parentId = relationship?.person1?.resourceId || String(relationship?.person1?.resource || '').split('/').pop();
      const childId = relationship?.person2?.resourceId || String(relationship?.person2?.resource || '').split('/').pop();
      if (parentId && childId && String(relationship.type || '').match(/ParentChild|BiologicalParent/)) {
        relationships.set(`${parentId}:${childId}`, { parentId, childId });
      }
    }
  }

  const resolutionByIncoming = new Map((resolutions || []).map((item) => [item.incoming, item]));
  const createdPlaces = new Map();
  let created = 0;
  for (const [remoteId, value] of remotePeople) {
    if (localByRemoteId.has(remoteId)) continue;
    const summary = value.normalized;
    const parts = String(summary.name || '').trim().split(/\s+/);
    const firstName = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] || '';
    const lastName = parts.length > 1 ? parts[parts.length - 1] : '';
    const person = createRecordEnvelope('Person', 'person-fs', {
      firstName,
      lastName,
      cached_fullName: summary.name || remoteId,
      cached_fullNameForSorting: summary.name || remoteId,
      familySearchID: remoteId,
      ...(summary.birth ? { cached_birthDate: summary.birth } : {}),
      ...(summary.death ? { cached_deathDate: summary.death } : {}),
    });
    if (summary.gender) person.fields.gender = { value: summary.gender === 'Female' ? Gender.Female : Gender.Male, type: 'INT64' };
    await createWithChangeLog(person);
    localByRemoteId.set(remoteId, person.recordName);
    created += 1;

    for (const fact of value.raw?.facts || []) {
      const tag = String(fact.type || '').split('/').pop();
      if (tag !== 'Birth' && tag !== 'Death') continue;
      const event = createRecordEnvelope('PersonEvent', 'event-fs');
      event.fields.person = { value: refValue(person.recordName, 'Person'), type: 'REFERENCE' };
      event.fields.conclusionType = { value: refValue(tag, 'ConclusionPersonEventType'), type: 'REFERENCE' };
      if (fact.date?.original) event.fields.date = { value: fact.date.original, type: 'STRING' };
      const incoming = String(fact.place?.original || fact.place?.normalized?.[0]?.value || '').trim();
      if (incoming) {
        let resolution = resolutionByIncoming.get(incoming);
        if (!resolution) {
          const exact = existingPlaces.find((place) => normalizePlaceName(placeLabelForImport(place)) === normalizePlaceName(incoming));
          resolution = exact ? { incoming, mode: 'existing', placeId: exact.recordName } : { incoming, mode: 'text' };
        }
        const target = await materializePlaceResolution(resolution, existingPlaces, createdPlaces);
        if (target.placeId) event.fields.place = { value: refValue(target.placeId, 'Place'), type: 'REFERENCE' };
        else event.fields.placeName = { value: target.text, type: 'STRING' };
      }
      await createWithChangeLog(event);
    }
  }

  for (const { parentId, childId } of relationships.values()) {
    const localParent = localByRemoteId.get(parentId);
    const localChild = localByRemoteId.get(childId);
    if (!localParent || !localChild || localParent === localChild) continue;
    await linkExistingRelative(localChild, localParent, 'parent');
  }
  return { created, total: remotePeople.size };
}

/** Take over one value FamilySearch has: everything the app shows follows it. */
export async function saveRemoteValue(personId, conclusion, value) {
  const person = await getAppDataClient().records.get(personId);
  if (!person) throw new Error('Person not found.');
  if (conclusion === 'birth' || conclusion === 'death') {
    await saveFound(personId, `${conclusion}Date`, value);
    return;
  }
  const fields = { ...person.fields };
  if (conclusion === 'gender') {
    fields.gender = { value: value === 'Female' ? Gender.Female : Gender.Male, type: 'INT64' };
  } else {
    const parts = String(value).trim().split(/\s+/);
    const last = parts.length > 1 ? parts.pop() : '';
    fields.firstName = { value: parts.join(' '), type: 'STRING' };
    if (last) fields.lastName = { value: last, type: 'STRING' };
    else delete fields.lastName;
    delete fields.nameMiddle;
    delete fields.cached_fullNameForSorting;
    fields.cached_fullName = { value: String(value).trim(), type: 'STRING' };
  }
  await saveWithChangeLog({ ...person, fields });
}

/** Save where somebody was born or died. `target` is what materializePlaceResolution() returned. */
export async function saveVitalPlace(personId, eventType, target) {
  const { records: events } = await getAppDataClient().records.query('PersonEvent', {
    referenceField: 'person', referenceValue: personId, limit: 100000,
  });
  const existing = events.find((event) => readConclusionType(event) === eventType);
  const event = withFamilySearchVitalPlace(existing || createRecordEnvelope('PersonEvent', 'event-fs'), {
    personId, eventType, placeId: target.placeId, text: target.text,
  });
  if (existing) await saveWithChangeLog(event);
  else await createWithChangeLog(event);
}

/** Link a person to their FamilySearch entry, or unlink them with ''. */
export async function saveFamilySearchId(personId, familySearchId) {
  const person = await getAppDataClient().records.get(personId);
  if (!person) throw new Error('Person not found.');
  const fields = { ...person.fields };
  delete fields.familySearchId;
  if (familySearchId) fields.familySearchID = { value: familySearchId, type: 'STRING' };
  else delete fields.familySearchID;
  await saveWithChangeLog({ ...person, fields });
}
