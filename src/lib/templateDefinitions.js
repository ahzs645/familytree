import {
  PlaceCitationBracketMode,
  PlaceCitationMode,
  PlaceCitationTrailingMode,
} from '../models/constants.js';
import {
  ADDITIONAL_NAME_TYPES,
  PERSON_FACT_TYPES,
  eventTypeLabel,
  labelForCatalogType,
  normalizeConclusionTypeId,
} from './catalogs.js';
import { compareStrings } from './i18n.js';
import { readRef } from './schema.js';
import { humanizeType } from '../utils/humanizeType.js';

export const TEMPLATE_TABS = [
  { id: 'SourceTemplate', label: 'Source Templates', uuidPrefix: 'srctpl' },
  { id: 'SourceTemplateKey', label: 'Source Template Keys', uuidPrefix: 'srctplkey' },
  { id: 'SourceTemplateKeyRelation', label: 'Source Template Key Relations', uuidPrefix: 'srctplrel' },
  { id: 'PlaceTemplate', label: 'Place Templates', uuidPrefix: 'plctpl' },
  { id: 'PlaceTemplateKey', label: 'Place Template Keys', uuidPrefix: 'plctplkey' },
  { id: 'PlaceTemplateKeyRelation', label: 'Place Template Key Relations', uuidPrefix: 'plctplrel' },
  { id: 'ConclusionPersonEventType', label: 'Person Event Types', uuidPrefix: 'cpet' },
  { id: 'ConclusionFamilyEventType', label: 'Family Event Types', uuidPrefix: 'cfet' },
  { id: 'ConclusionPersonFactType', label: 'Person Fact Types', uuidPrefix: 'cpft' },
  { id: 'ConclusionAdditionalNameType', label: 'Additional Name Types', uuidPrefix: 'cant' },
];

const BASE_TEMPLATE_FIELDS = [
  { id: 'name', label: 'Name' },
  { id: 'typeName', label: 'Type name' },
  { id: 'title', label: 'Display title' },
  { id: 'order', label: 'Order', type: 'number' },
  { id: 'description', label: 'Description', kind: 'textarea', rows: 3 },
];

const SOURCE_RELATION_FIELDS = [
  {
    id: 'template',
    label: 'Source template record',
    referenceType: 'SourceTemplate',
  },
  {
    id: 'templateKey',
    label: 'Source template key record',
    referenceType: 'SourceTemplateKey',
  },
  { id: 'order', label: 'Field order', type: 'number' },
  { id: 'isTitleComponent', label: 'Title component', kind: 'select', type: 'number', options: yesNoOptions() },
  { id: 'isDateForDisplayComponent', label: 'Date display component', kind: 'select', type: 'number', options: yesNoOptions() },
  { id: 'longCitationEnabled', label: 'Use in long citation', kind: 'select', type: 'number', options: yesNoOptions() },
  { id: 'longCitationOrder', label: 'Long citation order', type: 'number' },
  { id: 'shortCitationEnabled', label: 'Use in short citation', kind: 'select', type: 'number', options: yesNoOptions() },
  { id: 'shortCitationOrder', label: 'Short citation order', type: 'number' },
];

const PLACE_RELATION_FIELDS = [
  {
    id: 'template',
    label: 'Place template record',
    referenceType: 'PlaceTemplate',
  },
  {
    id: 'templateKey',
    label: 'Place template key record',
    referenceType: 'PlaceTemplateKey',
  },
  { id: 'order', label: 'Field order', type: 'number' },
  { id: 'citationMode', label: 'Citation mode', kind: 'select', type: 'number', options: enumOptions(PlaceCitationMode) },
  {
    id: 'citationTrailingMode',
    label: 'Trailing separator',
    kind: 'select',
    type: 'number',
    options: enumOptions(PlaceCitationTrailingMode),
  },
  {
    id: 'citationBracketMode',
    label: 'Bracket style',
    kind: 'select',
    type: 'number',
    options: enumOptions(PlaceCitationBracketMode),
  },
];

const TEMPLATE_FIELDS_BY_TYPE = {
  PlaceTemplate: [
    ...BASE_TEMPLATE_FIELDS,
    { id: 'countryIdentifier', label: 'Country (ISO)' },
    { id: 'localizeableNameKey', label: 'Localizable name key' },
    { id: 'citationFormat', label: 'Citation format', kind: 'textarea', rows: 2 },
  ],
  PlaceTemplateKey: [
    ...BASE_TEMPLATE_FIELDS,
    { id: 'internationalName', label: 'International name' },
    { id: 'localName', label: 'Local name' },
    { id: 'localizeableNameKey', label: 'Localizable name key' },
  ],
  PlaceTemplateKeyRelation: PLACE_RELATION_FIELDS,
  SourceTemplate: [
    ...BASE_TEMPLATE_FIELDS,
    { id: 'uniqueID', label: 'MacFamilyTree unique id' },
    { id: 'citationFormat', label: 'Citation format', kind: 'textarea', rows: 2 },
    { id: 'fullCitationFormat', label: 'Full citation format', kind: 'textarea', rows: 2 },
    { id: 'shortCitationFormat', label: 'Short citation format', kind: 'textarea', rows: 2 },
  ],
  SourceTemplateKey: [
    ...BASE_TEMPLATE_FIELDS,
    { id: 'internationalName', label: 'International name' },
    { id: 'placeholder', label: 'Placeholder' },
    { id: 'gedcomTag', label: 'GEDCOM tag' },
    { id: 'keyType', label: 'Key type', type: 'number' },
    { id: 'localizeableNameKey', label: 'Localizable name key' },
  ],
  SourceTemplateKeyRelation: SOURCE_RELATION_FIELDS,
};

export function templateFieldsForType(recordType) {
  return TEMPLATE_FIELDS_BY_TYPE[recordType] || BASE_TEMPLATE_FIELDS;
}

/**
 * The fields of one record type ready to edit: captions and choices in the
 * interface language, and a choice of records where another record is named.
 * `records` is every template and key.
 */
export function templateFormFields(recordType, t, records = []) {
  return templateFieldsForType(recordType).map((field) => {
    const label = t(`templatesPage.fields.${field.id}`);
    if (field.referenceType) {
      const options = records
        .filter((record) => record.recordType === field.referenceType)
        .map((record) => ({ value: record.recordName, label: templateRecordLabel(record) }))
        .sort((a, b) => compareStrings(a.label, b.label));
      return { ...field, label, kind: 'select', options: [{ value: '', label: t('templatesPage.notChosen') }, ...options] };
    }
    if (!field.options) return { ...field, label };
    return {
      ...field,
      label,
      options: field.options.map(({ value, key }) => ({
        value,
        label: value === '' ? t('templatesPage.notChosen') : key ? t(`templatesPage.choices.${key}`) : t(value ? 'common.yes' : 'common.no'),
      })),
    };
  });
}

/**
 * What to call a template, a key or a type. Those that came from MacFamilyTree
 * mostly carry no name, only its stable identifier, which says what they are:
 * "SourceTemplate_ChurchRecord_Books" is "Church record, books".
 *
 * `records` (Map by recordName) names the two ends of a relation.
 */
export function templateRecordLabel(record, records = null) {
  if (!record) return '';
  const fields = record.fields || {};
  const identifier = [fields.uniqueID, fields.localizeableNameKey, fields.identifier, fields.typeName, { value: record.recordName }]
    .map((field) => identifierLabel(field?.value))
    .find(Boolean);
  // The importer makes this name out of the identifier, without word breaks.
  const generic = /^PlaceTemplate_Generic/.test(fields.uniqueID?.value || '') && identifier;
  return (
    generic ||
    fields.name?.value ||
    fields.title?.value ||
    fields.internationalName?.value ||
    fields.localName?.value ||
    relationLabel(record, records) ||
    typeLabel(record) ||
    identifier ||
    humanizeType(fields.typeName?.value) ||
    humanizeType(record.recordName)
  );
}

const IDENTIFIER_RE = /^(SourceTemplate_KeyName_|SourceTemplate_|PlaceTemplateKey_|PlaceTemplate_)(.+)$/;

function identifierLabel(value) {
  const match = String(value || '').match(IDENTIFIER_RE);
  if (!match) return '';
  const parts = match[2].split('_').map((part) => part.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2'));
  if (match[1].startsWith('PlaceTemplateKey')) return parts.join(', ');
  // Sentence case, leaving abbreviations such as "US" and "CDROM" alone.
  const text = parts.join(', ').replace(/(\s)([A-Z])(?=[a-z])/g, (_all, space, letter) => space + letter.toLowerCase());
  return text;
}

/** Event, fact and name types, in the interface language. */
function typeLabel(record) {
  if (!/^Conclusion\w*Type$/.test(record.recordType || '')) return '';
  const id = record.fields?.uniqueID?.value || record.fields?.identifier?.value || record.recordName;
  if (record.recordType === 'ConclusionPersonFactType') return labelForCatalogType(PERSON_FACT_TYPES, id, humanizeType(id));
  if (record.recordType === 'ConclusionAdditionalNameType') {
    return labelForCatalogType(ADDITIONAL_NAME_TYPES, id, humanizeType(normalizeConclusionTypeId(id)));
  }
  return eventTypeLabel(id, '');
}

function relationLabel(record, records) {
  if (!String(record.recordType || '').endsWith('TemplateKeyRelation')) return '';
  return [record.fields?.template, record.fields?.templateKey]
    .map(readRef)
    .filter(Boolean)
    .map((id) => (records?.has(id) ? templateRecordLabel(records.get(id)) : id))
    .join(' / ');
}

/** A choice without a `key` is a plain yes or no. */
function yesNoOptions() {
  return [{ value: '' }, { value: 0 }, { value: 1 }];
}

function enumOptions(definition) {
  return [{ value: '' }, ...Object.entries(definition).map(([key, value]) => ({ value, key }))];
}
