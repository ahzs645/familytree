/**
 * Records in the reader's words: what a record is, what it is called, what a
 * field is called and what its value says. For screens that show whatever
 * happens to be stored (change log, merging, duplicates), where the
 * alternative is printing recordName and cached_fullName.
 */
import { familySummary, personSummary, placeSummary, sourceSummary, Gender } from '../models/index.js';
import { humanizeType } from '../utils/humanizeType.js';
import { eventTypeLabel } from './catalogs.js';
import { readConclusionType, readRef, refType } from './schema.js';
import { localizeNoName } from './personDisplayName.js';

/** Bookkeeping no one typed: ids, import stamps, derived copies of other fields. */
const INTERNAL_FIELD = /^(cached_|mft_|lineage)|^(uniqueID|gedcomID|gedcomXref|modified|created|isStartPerson|normalizedPlaceName|geonameID|template|targetType|thumbnailFileIdentifier)$/;

/** The same thing under another stored name. */
const FIELD_KEY = {
  surname: 'lastName',
  middleName: 'nameMiddle',
  prefix: 'namePrefix',
  suffix: 'nameSuffix',
  conclusionType: 'type',
  eventType: 'type',
  factType: 'type',
  assignedPlace: 'place',
  placeName: 'place',
  userDescription: 'description',
  desc: 'description',
  value: 'value',
  cached_birthDate: 'birthDate',
  cached_deathDate: 'deathDate',
  cached_marriageDate: 'marriageDate',
  placetemplate_keyname_place: 'place',
  sourceContainer: 'record',
  target: 'record',
  baseMedia: 'media',
  mediaContainer: 'record',
};

export function isInternalField(name) {
  return INTERNAL_FIELD.test(String(name || ''));
}

export function recordTypeName(t, type) {
  if (!type) return t('record.type.Record');
  return t(`record.type.${type}`, { defaultValue: humanizeType(type) });
}

export function fieldName(t, name) {
  const raw = String(name || '');
  const key = FIELD_KEY[raw] || raw.replace(/^placetemplate_keyname_/, '');
  return t(`record.field.${key}`, { defaultValue: humanizeType(key) || key });
}

/** What to call a record; '' when it has nothing better than its id. */
export function recordTitle(record, { people = null, t = null } = {}) {
  if (!record) return '';
  const fields = record.fields || {};
  switch (record.recordType) {
    case 'Person':
      return localizeNoName(personSummary(record)?.fullName || '');
    case 'Family': {
      const partner = (field) => {
        const person = people?.get(readRef(fields[field]));
        return person ? localizeNoName(personSummary(person)?.fullName || '') : '';
      };
      const partners = [partner('man'), partner('woman')].filter(Boolean).join(' & ');
      const name = familySummary(record)?.familyName || '';
      return partners || (name === 'Family' ? '' : name);
    }
    case 'Place':
      return placeSummary(record)?.displayName || placeSummary(record)?.name || '';
    case 'Source':
      return sourceSummary(record)?.title || '';
    case 'PersonEvent':
    case 'FamilyEvent':
    case 'PersonFact': {
      const type = eventTypeLabel(readConclusionType(record), t ? t('record.type.Event') : '');
      const detail = fields.date?.value || fields.description?.value || '';
      return [type, detail].filter(Boolean).join(', ');
    }
    default: {
      const text = fields.title?.value || fields.name?.value || fields.caption?.value
        || fields.cached_fullName?.value || fields.filename?.value || fields.text?.value || '';
      return typeof text === 'string' ? text.slice(0, 80) : '';
    }
  }
}

const GENDER_KEYS = {
  [Gender.Male]: 'gender.male',
  [Gender.Female]: 'gender.female',
  [Gender.Intersex]: 'gender.intersex',
};

/**
 * One stored value as text. `records` (Map by recordName) names the other end
 * of a reference; without it a reference reads as its record type.
 */
export function fieldValueText(t, name, value, records = null) {
  if (value == null || value === '') return '';
  if (name === 'gender') return t(GENDER_KEYS[value] || 'gender.unknown');
  if (typeof value === 'boolean') return t(value ? 'common.yes' : 'common.no');
  if (FIELD_KEY[name] === 'type') return eventTypeLabel(value, String(value));
  const id = readRef(value);
  const type = refType(value);
  if (id && (type || records?.has(id))) {
    return recordTitle(records?.get(id), { people: records, t }) || recordTypeName(t, type);
  }
  if (Array.isArray(value)) return value.map((item) => fieldValueText(t, name, item, records)).filter(Boolean).join(', ');
  if (typeof value === 'object') return t('record.changedData');
  return String(value);
}
