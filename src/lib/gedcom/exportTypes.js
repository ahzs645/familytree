/**
 * Conclusion types ↔ GEDCOM tags, shared by the exporter and the importer so
 * that what one writes the other reads back as the same type.
 *
 * A type with a tag of its own uses it. Everything else is written as EVEN or
 * FACT with the English catalogue label as its TYPE, which both GEDCOM
 * versions require there.
 */
import {
  ADDITIONAL_NAME_TYPES,
  FAMILY_EVENT_TYPES,
  INFLUENTIAL_PERSON_TYPES_FAMILY,
  INFLUENTIAL_PERSON_TYPES_PERSON,
  PERSON_EVENT_TYPES,
  PERSON_FACT_TYPES,
} from '../catalogs.js';
import { humanizeType } from '../../utils/humanizeType.js';

/** Events: the payload may only say "Y", so a description becomes a note. */
export const PERSON_EVENT_TAGS = {
  Birth: 'BIRT', Death: 'DEAT', Burial: 'BURI', Christening: 'CHR', AdultChristening: 'CHRA', Baptism: 'BAPM',
  Adoption: 'ADOP', Naturalization: 'NATU', Emigration: 'EMIG', Immigration: 'IMMI', Census: 'CENS',
  Graduation: 'GRAD', Will: 'WILL', Probate: 'PROB', BarMitzvah: 'BARM', BasMitzvah: 'BASM', Blessing: 'BLES',
  Confirmation: 'CONF', Cremation: 'CREM', FirstCommunion: 'FCOM', Ordination: 'ORDN', Retirement: 'RETI',
};

/** Attributes: the description is the payload ("OCCU Teacher"). */
export const PERSON_ATTRIBUTE_TAGS = {
  Occupation: { tag: 'OCCU' },
  Residence: { tag: 'RESI' },
  Religion: { tag: 'RELI' },
  Education: { tag: 'EDUC' },
  Nationality: { tag: 'NATI', type: 'Nationality' },
  NobilityTypeTitle: { tag: 'TITL' },
};

export const PERSON_FACT_TAGS = {
  CasteName: { tag: 'CAST' },
  PhysicalDescription: { tag: 'DSCR' },
  NationalID: { tag: 'IDNO', type: 'National ID Number' },
  NationalOrTribalOrigin: { tag: 'NATI' },
  TribeName: { tag: 'NATI', type: 'Tribe' },
  SocialSecurityNumber: { tag: 'SSN' },
  Possession: { tag: 'PROP' },
  ChildrenCount: { tag: 'NCHI', integer: true },
  MarriageCount: { tag: 'NMR', integer: true },
};

export const FAMILY_EVENT_TAGS = {
  Marriage: { tag: 'MARR' },
  MarriageCivil: { tag: 'MARR', type: 'Civil' },
  MarriageReligion: { tag: 'MARR', type: 'Religious' },
  Divorced: { tag: 'DIV' },
  Divorce_Filing: { tag: 'DIVF' },
  Engagement: { tag: 'ENGA' },
  Annuled: { tag: 'ANUL' },
  MarriageBanns: { tag: 'MARB' },
  Contract: { tag: 'MARC' },
  License: { tag: 'MARL' },
  Settlement: { tag: 'MARS' },
  Census: { tag: 'CENS' },
};

/** Additional names: 5.5.1 TYPE text, 7.0 TYPE enumeration. */
export const NAME_TYPES = {
  MaidenName: { v5: 'birth', v7: 'BIRTH' },
  MarriedName: { v5: 'married', v7: 'MARRIED' },
  NameVariation: { v5: 'aka', v7: 'AKA' },
  Nickname: { v5: 'aka', v7: 'AKA', nick: true },
  Kunya: { v7: 'AKA', phrase: true, nick: true },
  Laqab: { v7: 'AKA', phrase: true, nick: true },
  ProfessionalName: { v7: 'PROFESSIONAL' },
  ArtistsName: { v7: 'PROFESSIONAL', phrase: true },
};

const NAME_TYPE_IDS = {
  aka: 'NameVariation', birth: 'MaidenName', maiden: 'MaidenName', married: 'MarriedName', professional: 'ProfessionalName', other: 'Other',
};

/** Relations to associates: 7.0 ROLE. Anything else is OTHER with its label as PHRASE. */
const ROLES = {
  Friend: 'FRIEND', BestFriend: 'FRIEND', Neighbor: 'NGHBR', Godparent: 'GODP',
  WitnessOfBirth: 'WITN', WitnessOfDeath: 'WITN', WitnessOfMarriage: 'WITN', WitnessOfCivilMarriage: 'WITN', WitnessOfReligiousMarriage: 'WITN',
};
const ROLE_IDS = { FRIEND: 'Friend', NGHBR: 'Neighbor', GODP: 'Godparent', WITN: 'Witness', CLERGY: 'Clergy', OFFICIATOR: 'Officiator' };

export const NURSING_MOTHER = 'Nursing mother';
export const MILK_FATHER = 'Milk father';

/** Reference numbers carried as REFN with a TYPE; the person's own has none. */
export const REFERENCE_NUMBERS = {
  ownReferenceNumber: '',
  ancestralFileNumber: 'Ancestral File Number',
  familySearchID: 'FamilySearch ID',
};

const ASSOCIATE_TYPES = [...INFLUENTIAL_PERSON_TYPES_PERSON, ...INFLUENTIAL_PERSON_TYPES_FAMILY];

export const SCOPES = {
  PersonEvent: PERSON_EVENT_TYPES,
  FamilyEvent: FAMILY_EVENT_TYPES,
  PersonFact: PERSON_FACT_TYPES,
  AdditionalName: ADDITIONAL_NAME_TYPES,
  Associate: ASSOCIATE_TYPES,
};

/** The text written as TYPE / RELA / PHRASE. Always English, whatever the interface language. */
export function typeLabel(scope, id, customLabels = null) {
  return customLabels?.get(id) || SCOPES[scope].find((type) => type.id === id)?.label || humanizeType(id) || id;
}

/** The type a TYPE / RELA / PHRASE text stands for. */
export function typeIdFromLabel(scope, text) {
  const wanted = String(text || '').trim().toLowerCase();
  if (!wanted) return '';
  const known = SCOPES[scope].find((type) => type.label.toLowerCase() === wanted || type.id.toLowerCase() === wanted);
  return known?.id || typeToIdentifier(text);
}

export function typeToIdentifier(value) {
  const text = String(value || '').replace(/---/g, ' ').trim();
  if (!text) return 'Other';
  // Camel-casing only makes sense where there are capitals: "حج البيت" is kept.
  // eslint-disable-next-line no-control-regex
  if (/[^\x00-\x7f]/.test(text) && /\p{L}/u.test(text)) return text;
  return text
    .replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '')
    .replace(/[^A-Za-z0-9]+(.)/g, (_, ch) => ch.toUpperCase())
    .replace(/^./, (ch) => ch.toUpperCase()) || 'Other';
}

/** `{ text }` for 5.5.1 and `{ value, phrase }` for 7.0. */
export function nameTypeFor(id, label) {
  const known = NAME_TYPES[id];
  return {
    text: known?.v5 || label,
    value: known?.v7 || 'OTHER',
    phrase: known && !known.phrase ? '' : label,
  };
}

export function nameTypeId({ type = '', phrase = '', nick = false }) {
  if (phrase) return typeIdFromLabel('AdditionalName', phrase);
  const generic = NAME_TYPE_IDS[String(type).toLowerCase()];
  if (generic === 'NameVariation' && nick) return 'Nickname';
  if (generic) return generic;
  return type ? typeIdFromLabel('AdditionalName', type) : nick ? 'Nickname' : 'NameVariation';
}

export function roleFor(id, label) {
  const value = ROLES[id] || 'OTHER';
  return { text: label, value, phrase: ROLE_IDS[value] === id ? '' : label };
}

export function associateTypeId({ relation = '', role = '', phrase = '' }) {
  if (relation || phrase) return typeIdFromLabel('Associate', relation || phrase);
  return ROLE_IDS[String(role).toUpperCase()] || (role && role !== 'OTHER' ? typeToIdentifier(role.toLowerCase()) : 'Associate');
}

/** One PEDI value for both parents, or null when GEDCOM's list has none for it. */
export function pedigreeFor(relations) {
  const kinds = relations.map((relation) => String(relation || '').toLowerCase()).filter(Boolean);
  if (!kinds.length) return null;
  if (kinds.some((kind) => kind.includes('adopt'))) return 'adopted';
  if (kinds.some((kind) => kind.includes('foster'))) return 'foster';
  if (kinds.every((kind) => /birth|biolog|natural/.test(kind))) return 'birth';
  return null;
}

export const PEDIGREE_RELATIONS = { adopted: 'Adopted', birth: 'Biological', foster: 'Foster' };
