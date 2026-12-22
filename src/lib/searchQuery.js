/**
 * What the Search page is asked for, as one object, and how it is answered.
 *
 *   entityType  one kind of record, or '' for all of them (text only)
 *   textQuery   words anywhere in the record
 *   filters     conditions on single fields; see `runSearch`
 *   life        what is known about a person's life; see `EMPTY_LIFE`
 *   scopeId     a smart filter
 *
 * Every part that is filled in narrows the result.
 */
import { ENTITY_TYPES, FILTER_OPS, SEARCH_FIELDS, runGenealogyAdvancedSearch, runSearch } from './search.js';
import { eventTypeLabel } from './catalogs.js';
import { matchesSearchText, searchTokenVariants } from './i18n.js';
import { readConclusionType } from './schema.js';
import { runScope } from './smartScopes.js';

export const LIFE_EVENTS = ['birth', 'marriage', 'death', 'baptism', 'burial'];

export const EMPTY_LIFE = Object.freeze({
  matchMode: 'all',
  firstName: '',
  exactFirstName: false,
  surname: '',
  exactSurname: false,
  alias: '',
  gender: '',
  occupation: '',
  ...Object.fromEntries(LIFE_EVENTS.flatMap((event) => [[`${event}Place`, ''], [`${event}Before`, ''], [`${event}After`, '']])),
});

export const EMPTY_QUERY = Object.freeze({ entityType: '', textQuery: '', filters: [], life: EMPTY_LIFE, scopeId: '' });

const MODIFIERS = ['matchMode', 'exactFirstName', 'exactSurname'];

export function lifeConditionCount(life = EMPTY_LIFE) {
  return Object.keys(EMPTY_LIFE).filter((key) => !MODIFIERS.includes(key) && String(life[key] ?? '').trim() !== '').length;
}

/** A condition someone has added but not filled in yet does not narrow anything. */
export function isFilledIn(filter) {
  if (filter.op === 'exists' || filter.op === 'missing') return true;
  const has = (value) => String(value ?? '').trim() !== '';
  return has(filter.value) && (filter.op !== 'between' || has(filter.value2));
}

export function conditionCount(query) {
  return query.filters.filter(isFilledIn).length + (query.scopeId ? 1 : 0) + (query.entityType === 'Person' ? lifeConditionCount(query.life) : 0);
}

/** Which kinds of event there are to choose from; their type is not free text. */
export const EVENT_TYPE_FIELD = 'conclusionType';

/**
 * An event's type is stored under two names and in several spellings. Only
 * `conclusionType` is read with all of them understood.
 */
export function searchableFields(entityType) {
  const fields = (SEARCH_FIELDS[entityType] || []).filter((field) => field.id !== 'eventType' && field.id !== EVENT_TYPE_FIELD);
  return entityType === 'PersonEvent' || entityType === 'FamilyEvent' ? [{ id: EVENT_TYPE_FIELD, type: 'text' }, ...fields] : fields;
}

export function operatorsFor(field) {
  return field.id === EVENT_TYPE_FIELD ? ['equals'] : FILTER_OPS[field.type];
}

export function conditionOn(field) {
  return { field: field.id, fieldType: field.type, op: operatorsFor(field)[0], value: '', value2: '' };
}

export function newCondition(entityType) {
  const [field] = searchableFields(entityType);
  return field ? conditionOn(field) : null;
}

/** Fields holding ids and stamps, and values that are links to other records. */
const CODE_FIELD = /ID$|Xref$|Identifier$|^mft_|^template$|^questionType$|^targetType$|olorComponents/;
const LINK = /---|^UniqueID_/;

/** What someone reading the record would see written in it. */
export function readableText(record) {
  const parts = [];
  for (const [name, field] of Object.entries(record.fields || {})) {
    const value = field?.value;
    if (CODE_FIELD.test(name) || (typeof value !== 'string' && typeof value !== 'number')) continue;
    if (name === EVENT_TYPE_FIELD || name === 'eventType') continue;
    if (typeof value === 'string' && !LINK.test(value)) parts.push(value);
    else if (typeof value === 'number' && name !== 'gender') parts.push(String(value));
  }
  const type = readConclusionType(record);
  if (type && /Event$|Fact$/.test(record.recordType)) parts.push(type, eventTypeLabel(type));
  return parts.join('\n');
}

/**
 * The index in search.js also holds ids and codes, where "al" is in every
 * record. A whole id still finds its record: links to a record without a page
 * of its own come here with one.
 */
export function hasText(record, text) {
  return record.recordName === text || matchesSearchText(readableText(record), text);
}

const words = (text) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const wordForms = new WeakMap();

/** 0 when a word is what was asked for, 1 when one starts with it, else 2. */
function distance(record, wanted) {
  let forms = wordForms.get(record);
  if (!forms) wordForms.set(record, forms = words(readableText(record)).flatMap((word) => searchTokenVariants(word)));
  return wanted.reduce((sum, variants) => {
    if (forms.some((form) => variants.includes(form))) return sum;
    return sum + (forms.some((form) => variants.some((variant) => form.startsWith(variant))) ? 1 : 2);
  }, 0);
}

/** Matching is generous (spellings, scripts, parts of words), so the closest come first. */
function withText(records, text) {
  const wanted = words(text).map((word) => searchTokenVariants(word));
  return records
    .filter((record) => hasText(record, text))
    .map((record) => [distance(record, wanted), record])
    .sort((a, b) => a[0] - b[0])
    .map(([, record]) => record);
}

/** `[{ entityType, records }]`, one entry per kind that has a match. */
export async function answerQuery(query) {
  const textQuery = query.textQuery.trim();
  if (!query.entityType) {
    if (!textQuery) return [];
    const results = await Promise.all(ENTITY_TYPES.map(async ({ id }) => ({
      entityType: id,
      records: withText((await runSearch({ entityType: id, limit: Infinity })).records, textQuery),
    })));
    return results.filter((result) => result.records.length);
  }
  let { records } = await runSearch({ entityType: query.entityType, filters: query.filters.filter(isFilledIn), limit: Infinity });
  if (textQuery) records = withText(records, textQuery);
  const keep = (others) => {
    const ids = new Set(others.map((record) => record.recordName));
    records = records.filter((record) => ids.has(record.recordName));
  };
  if (query.entityType === 'Person' && lifeConditionCount(query.life)) {
    keep((await runGenealogyAdvancedSearch({ ...query.life, limit: Infinity })).records);
  }
  if (query.scopeId) keep((await runScope(query.scopeId)).records);
  return [{ entityType: query.entityType, records }];
}

/** A search saved earlier, including by a version that kept less of it. */
export function savedToQuery(saved) {
  return {
    ...EMPTY_QUERY,
    entityType: saved.everything ? '' : saved.entityType || 'Person',
    textQuery: saved.textQuery || '',
    filters: (saved.filters || []).map((filter) => (
      filter.field === 'eventType' ? { ...filter, field: EVENT_TYPE_FIELD, op: 'equals' } : filter
    )),
    life: { ...EMPTY_LIFE, ...saved.life },
    scopeId: saved.scopeId || '',
  };
}

/**
 * The same search as the rules of a smart filter, and whether anything had to
 * be left out: those rules cannot compare dates, nor say "starts with".
 */
export function queryToSmartFilter(query) {
  const rules = [];
  let complete = !query.scopeId && !lifeConditionCount(query.life);
  const text = query.textQuery.trim();
  if (text) {
    const fields = (SEARCH_FIELDS[query.entityType] || []).filter((field) => field.type === 'text');
    const names = [...new Set(fields.flatMap((field) => [field.id, ...(field.aliases || [])]))];
    rules.push({ match: 'any', rules: names.map((field) => ({ field, operator: 'contains', value: text })) });
  }
  for (const { field, fieldType, op, value } of query.filters.filter(isFilledIn)) {
    if (op === 'exists' || op === 'missing') rules.push({ field, operator: op, value: '' });
    // Smart filters see a type as it is stored: "UniqueID_PersonEvent_Birth---…".
    else if (field === EVENT_TYPE_FIELD) rules.push({ field, operator: 'contains', value: value.replace(/ /g, '') });
    else if (fieldType !== 'date' && (op === 'equals' || op === 'contains')) rules.push({ field, operator: op, value: String(value) });
    else complete = false;
  }
  return {
    complete,
    filter: { entityType: query.entityType, match: 'all', rules: rules.length ? rules : [{ field: '', operator: 'exists', value: '' }] },
  };
}
