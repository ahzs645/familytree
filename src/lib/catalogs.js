/**
 * Static catalogs for editor dropdowns. The values match the conclusion-type
 * naming scheme used by the legacy CTW data ("UniqueID_<Kind>_<Name>") so
 * records remain interoperable with existing trees.
 *
 * "Common" entries are highlighted at the top of the dropdown via the
 * optional `common: true` flag.
 */

import { humanizeType } from '../utils/humanizeType.js';
import { loadCatalog, MESSAGE_CATALOGS } from './translate.js';

export const ADDITIONAL_NAME_TYPES = [
  { id: 'AdoptiveName', label: 'Adoptive Name' },
  { id: 'ArtistsName', label: 'Stage / Pen Name' },
  { id: 'DoubleBarrelledName', label: 'Double-barrelled Name' },
  { id: 'FormalName', label: 'Formal Name' },
  { id: 'FamilyName', label: 'Family Name' },
  { id: 'Kunya', label: 'Kunya' },
  { id: 'Laqab', label: 'Laqab' },
  { id: 'Other', label: 'Other Name' },
  { id: 'MaidenName', label: 'Name at Birth' },
  { id: 'MarriedName', label: 'Married Name' },
  { id: 'NameVariation', label: 'Name Variation' },
  { id: 'Nickname', label: 'Nickname' },
  { id: 'ProfessionalName', label: 'Professional Name' },
  { id: 'ReligiousName', label: 'Religious Name' },
  { id: 'Title', label: 'Title' },
];

let catalogLabelPreferences = {
  preferArabicCatalogLabels: false,
  locale: 'en',
};

export function setCatalogLabelPreferences(value = {}) {
  catalogLabelPreferences = {
    preferArabicCatalogLabels: !!value.preferArabicCatalogLabels,
    locale: String(value.locale || 'en'),
  };
  if (catalogLabelPreferences.preferArabicCatalogLabels) loadCatalog('ar');
}

const ENGLISH = Object.freeze({});

/** Type names in one language, keyed by type id. Empty for English, whose names are those in the lists below. */
export function catalogLabelsIn(locale) {
  const language = String(locale || 'en').toLowerCase().split(/[-_]/)[0];
  return (language !== 'en' && MESSAGE_CATALOGS[language]?.typeNames) || ENGLISH;
}

/** The Arabic/Islamic preference asks for Arabic names whatever the interface language is. */
function localizedLabels() {
  return catalogLabelsIn(catalogLabelPreferences.preferArabicCatalogLabels ? 'ar' : catalogLabelPreferences.locale);
}

/** Localized label for one catalog entry (`{ id, label }`). */
export function catalogTypeLabel(type, fallback = '') {
  if (!type) return fallback;
  return localizedLabels()[type.id] || type.label || fallback || type.id || '';
}

/** Same list with `label` swapped for the localized label — for dropdowns. */
export function localizeTypeOptions(types) {
  const labels = localizedLabels();
  return (types || []).map((type) => (labels[type.id] ? { ...type, label: labels[type.id] } : type));
}

export const PERSON_EVENT_TYPES = [
  { id: 'Birth', label: 'Birth', common: true },
  { id: 'Burial', label: 'Burial', common: true },
  { id: 'Death', label: 'Death', common: true },
  { id: 'Nationality', label: 'Nationality', common: true },
  { id: 'Occupation', label: 'Occupation', common: true },
  { id: 'Residence', label: 'Place of Residence', common: true },
  { id: 'Religion', label: 'Religion', common: true },
  { id: 'Adoption', label: 'Adoption' },
  { id: 'AdultChristening', label: 'Adult Baptism' },
  { id: 'Apprenticeship', label: 'Apprenticeship' },
  { id: 'BarMitzvah', label: 'Bar Mitzvah' },
  { id: 'BasMitzvah', label: 'Bas Mitzvah' },
  { id: 'Blessing', label: 'Blessing' },
  { id: 'Census', label: 'Census' },
  { id: 'Baptism', label: 'Child Baptism' },
  { id: 'Christening', label: 'Christening' },
  { id: 'Circumcision', label: 'Circumcision' },
  { id: 'Confirmation', label: 'Confirmation' },
  { id: 'CauseOfDeath', label: 'Cause of Death' },
  { id: 'Cremation', label: 'Cremation' },
  { id: 'Degree', label: 'Degree' },
  { id: 'Deed', label: 'Document / Deed' },
  { id: 'Elected', label: 'Elected Office' },
  { id: 'Emigration', label: 'Emigration' },
  { id: 'Excommunication', label: 'Excommunication' },
  { id: 'FirstCommunion', label: 'First Communion' },
  { id: 'FosterChild', label: 'Foster Child' },
  { id: 'Education', label: 'Formal Education' },
  { id: 'Funeral', label: 'Funeral' },
  { id: 'Graduation', label: 'Graduation' },
  { id: 'Illness', label: 'Illness' },
  { id: 'Immigration', label: 'Immigration' },
  { id: 'LDSBaptism', label: 'LDS Baptism' },
  { id: 'LDSChildSealing', label: 'LDS Sealing To Parents' },
  { id: 'LDSConfirmation', label: 'LDS Confirmation' },
  { id: 'LDSEndowment', label: 'LDS Endowment' },
  { id: 'LDSInitiatory', label: 'LDS Initiatory' },
  { id: 'LandTransaction', label: 'Land Transaction' },
  { id: 'MilitaryAward', label: 'Military Award' },
  { id: 'MilitaryDischarge', label: 'Military Discharge' },
  { id: 'MilitaryInduction', label: 'Military Induction' },
  { id: 'MilitaryService', label: 'Military Service' },
  { id: 'MedicalInformation', label: 'Medical Information' },
  { id: 'Miscarriage', label: 'Miscarriage' },
  { id: 'Mission', label: 'Mission' },
  { id: 'Naturalization', label: 'Naturalization' },
  { id: 'NickName', label: 'Nickname' },
  { id: 'NobilityTypeTitle', label: 'Nobility Title' },
  { id: 'NumberOfMarriages', label: 'Number of Marriages' },
  { id: 'Ordination', label: 'Ordination' },
  { id: 'GenericEvent', label: 'Other Event' },
  { id: 'Probate', label: 'Probate' },
  { id: 'Retirement', label: 'Retirement' },
  { id: 'Stillbirth', label: 'Stillbirth' },
  { id: 'Will', label: 'Will' },
];

export const FAMILY_EVENT_TYPES = [
  { id: 'Marriage', label: 'Marriage', common: true },
  { id: 'AlternateMarriage', label: 'Alternate Marriage' },
  { id: 'Annuled', label: 'Annulment' },
  { id: 'Bann', label: 'Banns' },
  { id: 'Census', label: 'Census' },
  { id: 'MarriageCivil', label: 'Civil Marriage' },
  { id: 'Partnership', label: 'Civil Partnership' },
  { id: 'Divorced', label: 'Divorce' },
  { id: 'Divorce_Filing', label: 'Divorce Filing' },
  { id: 'Engagement', label: 'Engagement' },
  { id: 'LDSSpouseSealing', label: 'LDS Sealing To Spouse' },
  { id: 'Contract', label: 'Marriage Contract' },
  { id: 'MarriageBanns', label: 'Marriage Banns' },
  { id: 'License', label: 'Marriage License' },
  { id: 'OtherEvent', label: 'Other Event' },
  { id: 'Settlement', label: 'Prenuptial Agreement' },
  { id: 'MarriageReligion', label: 'Religious Marriage' },
  { id: 'Separation', label: 'Separation' },
];

export const GRAMPS_EVENT_TYPE_GROUPS = Object.freeze([
  { label: 'Life Events', ids: ['Birth', 'Baptism', 'Death', 'Stillbirth', 'Burial', 'Cremation', 'Adoption'] },
  { label: 'Family', ids: ['Engagement', 'Marriage', 'Divorced', 'Annuled', 'Settlement', 'License', 'Contract', 'Bann', 'Divorce_Filing', 'AlternateMarriage'] },
  { label: 'Religious', ids: ['Christening', 'AdultChristening', 'Confirmation', 'FirstCommunion', 'Blessing', 'BarMitzvah', 'BasMitzvah', 'Religion'] },
  { label: 'Vocational', ids: ['Occupation', 'Retirement', 'Elected', 'MilitaryService', 'Ordination'] },
  { label: 'Academic', ids: ['Education', 'Degree', 'Graduation'] },
  { label: 'Travel', ids: ['Emigration', 'Immigration', 'Naturalization'] },
  { label: 'Legal', ids: ['Probate', 'Will'] },
  { label: 'Residence', ids: ['Residence', 'Census', 'Possession'] },
  { label: 'Other', ids: ['CauseOfDeath', 'MedicalInformation', 'NobilityTypeTitle', 'NumberOfMarriages'] },
]);

export const PERSON_FACT_TYPES = [
  { id: 'Clan', label: 'Clan', common: true },
  { id: 'Email', label: 'Email', common: true },
  { id: 'EyeColor', label: 'Eye Color', common: true },
  { id: 'HairColor', label: 'Hair Color', common: true },
  { id: 'Height', label: 'Height', common: true },
  { id: 'Phone', label: 'Phone Number', common: true },
  { id: 'SkinColor', label: 'Skin Color', common: true },
  { id: 'BloodType', label: 'Blood Type' },
  { id: 'CasteName', label: 'Caste' },
  { id: 'Race', label: 'Ethnic Origin' },
  { id: 'Hobby', label: 'Hobby' },
  { id: 'Honors', label: 'Honors' },
  { id: 'NationalID', label: 'National ID Number' },
  { id: 'NationalOrTribalOrigin', label: 'National or Tribal Origin' },
  { id: 'PhysicalDescription', label: 'Physical Description' },
  { id: 'Possession', label: 'Possession' },
  { id: 'SocialSecurityNumber', label: 'Social Security Number' },
  { id: 'TribeName', label: 'Tribe' },
  { id: 'Weight', label: 'Weight' },
];

// Child-to-parent relationship types. Source: CoreChildRelations.strings
// (_ChildRelationType_Biological/Adopted/Step/Foster). Stored per ChildRelation
// on fatherRelationType / motherRelationType and read by childRelationshipTypes.js.
export const CHILD_RELATION_TYPES = [
  { id: 'Biological', label: 'Biological' },
  { id: 'Adopted', label: 'Adopted' },
  { id: 'Step', label: 'Step' },
  { id: 'Foster', label: 'Foster' },
];

export const INFLUENTIAL_PERSON_TYPES_PERSON = [
  { id: 'BestFriend', label: 'Best Friend' },
  { id: 'Boss', label: 'Boss' },
  { id: 'CoWorker', label: 'Co-Worker' },
  { id: 'Friend', label: 'Friend' },
  { id: 'Godparent', label: 'Godparent' },
  { id: 'Neighbor', label: 'Neighbor' },
  { id: 'Servant', label: 'Servant' },
  { id: 'Teacher', label: 'Teacher' },
  { id: 'WitnessOfBirth', label: 'Witness of Birth' },
  { id: 'WitnessOfDeath', label: 'Witness of Death' },
];

export const INFLUENTIAL_PERSON_TYPES_FAMILY = [
  { id: 'WitnessOfCivilMarriage', label: 'Witness of Civil Marriage' },
  { id: 'WitnessOfMarriage', label: 'Witness of Marriage' },
  { id: 'WitnessOfReligiousMarriage', label: 'Witness of Religious Marriage' },
];

export const LABELS = [
  { id: 'Incomplete', label: 'Incomplete', color: 'rgb(220 38 38)' },
  { id: 'Important', label: 'Important', color: 'rgb(37 99 235)' },
  { id: 'Noteworthy', label: 'Noteworthy', color: 'rgb(22 163 74)' },
];

export const PLACE_TEMPLATE_FIELDS = {
  Generic: ['Place'],
  'Generic_OneComponent': ['Place'],
  'Generic_TwoComponents': ['Place', 'Region'],
  'Generic_ThreeComponents': ['Place', 'Region', 'Country'],
  'United States of America': ['Place', 'County', 'State', 'Country'],
  'United Kingdom': ['Place', 'County', 'Region', 'Country'],
  'England (Borough)': ['Place', 'Borough', 'County', 'Country'],
  'England (Parish)': ['Place', 'Parish', 'County', 'Country'],
  'Canada (Province)': ['Place', 'County', 'Province', 'Country'],
  'Canada (Territory)': ['Place', 'County', 'Territory', 'Country'],
  Australia: ['Place', 'Region', 'State', 'Country'],
  Germany: ['Place', 'District', 'State', 'Country'],
  France: ['Place', 'Department', 'Region', 'Country'],
  Italy: ['Place', 'Province', 'Region', 'Country'],
  Spain: ['Place', 'Province', 'Region', 'Country'],
  Brazil: ['Place', 'Municipality', 'State', 'Country'],
  Mexico: ['Place', 'Municipality', 'State', 'Country'],
  China: ['Place', 'Prefecture', 'Province', 'Country'],
  Russia: ['Place', 'District', 'Region', 'Country'],
};
// Templates without an explicit field list fall back to a 4-tier generic.
export const DEFAULT_PLACE_FIELDS = ['Place', 'Region', 'State', 'Country'];

export const REFERENCE_NUMBER_FIELDS = [
  { id: 'ownReferenceNumber', label: 'Own Reference Number' },
  { id: 'gedcomID', label: 'Gedcom ID' },
  { id: 'ancestralFileNumber', label: 'Ancestral File Number' },
  { id: 'familySearchID', label: 'FamilySearch ID' },
];

export function groupedTypeOptions(types) {
  const common = types.filter((t) => t.common);
  const rest = types.filter((t) => !t.common);
  return { common, rest };
}

export function normalizeConclusionTypeId(raw) {
  if (raw == null) return '';
  const value = typeof raw === 'object' && Object.prototype.hasOwnProperty.call(raw, 'value')
    ? raw.value
    : raw;
  const head = String(value).split('---')[0].trim();
  if (!head) return '';

  const uniqueMatch = head.match(/^UniqueID_(?:PersonEvent|FamilyEvent|PersonFact|AdditionalName)_(.+)$/);
  if (uniqueMatch) return uniqueMatch[1];

  const conclusionMatch = head.match(/^Conclusion(?:Person|Family)?(?:Event|Fact|AdditionalName)?Type_?(.+)$/);
  if (conclusionMatch) return conclusionMatch[1];

  const macLocalizationMatch = head.match(/^_(?:PersonEvent|FamilyEvent|PersonFact|AdditionalName)_(.+)$/);
  if (macLocalizationMatch) return macLocalizationMatch[1];

  return head;
}

/**
 * The catalog id behind a type stored as English text: "Civil Marriage" (its
 * label) and "Marriage Civil" (its id, spaced out) are both `MarriageCivil`.
 */
function catalogIdFor(types, raw) {
  const id = normalizeConclusionTypeId(raw);
  if (types.some((type) => type.id === id)) return id;
  const text = id.toLowerCase();
  const known = types.find((type) => type.label.toLowerCase() === text)
    || types.find((type) => type.id.toLowerCase() === text.replace(/\s+/g, ''));
  return known?.id || id;
}

export function labelForCatalogType(types, raw, fallback = '') {
  const id = catalogIdFor(types, raw);
  return localizedLabels()[id] || types.find((t) => t.id === id)?.label || fallback || id;
}

/**
 * Canonical human label for any event/fact type identifier, regardless of
 * whether it's a person or family event. Resolves, in order:
 *   1. the interface language's label
 *   2. PERSON_EVENT_TYPES / FAMILY_EVENT_TYPES catalog label
 *   3. humanizeType() fallback (strips "UniqueID_…---ConclusionType", splits camelCase)
 *
 * Use this anywhere a raw conclusionType/eventType value would otherwise be
 * shown to the user (timelines, focus panes, reports) so labels stay uniform.
 */
export function eventTypeLabel(raw, fallback = 'Event') {
  const types = [...PERSON_EVENT_TYPES, ...FAMILY_EVENT_TYPES];
  const id = catalogIdFor(types, raw);
  const catalogLabel = localizedLabels()[id] || types.find((type) => type.id === id)?.label;
  if (catalogLabel) return catalogLabel;
  return humanizeType(raw) || fallback;
}

/** Format an ISO date for the "Last Edited" display. */
export function formatTimestamp(v) {
  if (!v) return '—';
  const d = typeof v === 'number' ? new Date(v) : new Date(v);
  if (isNaN(d.getTime())) return String(v);
  return d.toLocaleString();
}

/** Convert decimal degrees to D° M' S" N/S/E/W. */
export function dmsLat(v) {
  return _dms(v, 'N', 'S');
}
export function dmsLon(v) {
  return _dms(v, 'E', 'W');
}
function _dms(value, pos, neg) {
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return '';
  const sign = n >= 0 ? pos : neg;
  const abs = Math.abs(n);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = Math.round((mFloat - m) * 60);
  return `${d}° ${m}' ${s}" ${sign}`;
}
