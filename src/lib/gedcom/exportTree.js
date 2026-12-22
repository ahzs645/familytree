/**
 * Records → one intermediate GEDCOM tree, shared by the 5.5.1 and 7.0
 * serializers. Every decision about *what* is exported is made here; the
 * serializers only decide how each version spells it.
 *
 * A node is `{ tag, value, children }`. A value is a string, or one of the
 * typed payloads the versions write differently:
 *
 *   { ptr }              a pointer to another record
 *   { date, time }       a date as recorded in the app
 *   { nameType }         { text, value, phrase } from `nameTypeFor`
 *   { role }             { text, value, phrase } from `roleFor`
 *   { pedigree }         'adopted' | 'birth' | 'foster' (with `label` beside it)
 *   { sex }              'M' | 'F' | 'X' | 'U'
 *   { form }             { ext, mime }
 *   { foreign }          a preserved subtree from an imported file
 */
import { normalizeConclusionTypeId } from '../catalogs.js';
import { parseQualifiedDate, PREFIX } from '../dateQualifiers.js';
import { namePartsFromRecord } from '../nameFormat.js';
import { readRef } from '../schema.js';
import { affiliationLevelLabel, affiliationName, factAffiliationInfo } from '../tribalAffiliations.js';
import { readCoordinateValues } from '../../components/places/placeCoordinates.js';
import { Gender } from '../../models/constants.js';
import {
  FAMILY_EVENT_TAGS,
  MILK_FATHER,
  NAME_TYPES,
  NURSING_MOTHER,
  PERSON_ATTRIBUTE_TAGS,
  PERSON_EVENT_TAGS,
  PERSON_FACT_TAGS,
  REFERENCE_NUMBERS,
  nameTypeFor,
  pedigreeFor,
  roleFor,
  typeLabel,
} from './exportTypes.js';

const SEX = { [Gender.Male]: 'M', [Gender.Female]: 'F', [Gender.UnknownGender]: 'U', [Gender.Intersex]: 'X' };

/** Tags older imports kept as opaque extensions although they are written from records. */
const STRUCTURAL_TAGS = new Set(['FAMC', 'FAMS', 'HUSB', 'WIFE', 'CHIL', 'NAME', 'SEX', 'DATE', 'PLAC', 'TYPE']);

export function node(tag, value = '', children = []) {
  return { tag, value, children: children.flat(Infinity).filter(Boolean) };
}

function text(record, ...names) {
  for (const name of names) {
    const value = String(record?.fields?.[name]?.value ?? '').trim();
    if (value) return value;
  }
  return '';
}

function optional(tag, value, children = []) {
  return value ? node(tag, value, children) : null;
}

function dateNode(date, time = '') {
  return date || time ? node('DATE', { date, time }) : null;
}

/** Index records by one or more reference fields, so nothing here is quadratic. */
function groupBy(records, ...fieldNames) {
  const groups = new Map();
  for (const record of records) {
    const key = fieldNames.map((name) => readRef(record.fields?.[name])).find(Boolean);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }
  return (key) => groups.get(key) || [];
}

function conclusionType(record) {
  return normalizeConclusionTypeId(readRef(record.fields?.conclusionType) || text(record, 'eventType', 'type'));
}

/**
 * @param {Record<string, object[]>} data records already filtered for privacy,
 *   keyed by record type
 * @param {object} context
 * @param {Set<string>} context.maskedPersonIds living people whose details stay out
 * @param {object | null} context.author
 * @param {{ byRecord: Map<string, object[]>, objects: object[] }} context.media
 * @param {Map<string, string>} context.customLabels labels of the reader's own types
 */
export function buildGedcomTree(data, { maskedPersonIds = new Set(), author = null, media, customLabels = new Map() }) {
  const persons = data.Person;
  const families = data.Family;
  const sources = data.Source;
  const xrefs = new Map();
  persons.forEach((record, index) => xrefs.set(record.recordName, `@I${index + 1}@`));
  families.forEach((record, index) => xrefs.set(record.recordName, `@F${index + 1}@`));
  sources.forEach((record, index) => xrefs.set(record.recordName, `@S${index + 1}@`));
  data.SourceRepository.forEach((record, index) => xrefs.set(record.recordName, `@R${index + 1}@`));
  const personIds = new Set(persons.map((record) => record.recordName));
  const familyIds = new Set(families.map((record) => record.recordName));

  // Only parent-child links whose two ends are both in the file, once each.
  const linked = new Set();
  const childRelations = data.ChildRelation.filter((relation) => {
    const family = readRef(relation.fields?.family);
    const child = readRef(relation.fields?.child);
    const key = `${family}|${child}`;
    return familyIds.has(family) && personIds.has(child) && !linked.has(key) && linked.add(key);
  });

  // Pointers inside preserved subtrees still name the file they came from.
  const importedXrefs = new Map();
  for (const record of [...persons, ...families, ...sources, ...data.SourceRepository]) {
    const xref = text(record, 'gedcomXref');
    if (xref) importedXrefs.set(xref, xrefs.get(record.recordName));
  }

  const eventsOf = groupBy(data.PersonEvent, 'person');
  const factsOf = groupBy(data.PersonFact, 'person');
  const namesOf = groupBy(data.AdditionalName, 'person');
  const affiliationsOf = groupBy(data.TribalAffiliationRelation, 'person');
  const affiliations = new Map(data.TribalAffiliation.map((record) => [record.recordName, record]));
  const familyEventsOf = groupBy(data.FamilyEvent, 'family');
  const childrenOf = groupBy(childRelations, 'family');
  const parentsOf = groupBy(childRelations, 'child');
  const associatesOf = groupBy(data.AssociateRelation, 'sourcePerson', 'sourceFamily');
  const milkOf = groupBy(data.MilkKinship, 'child');
  const notesOf = groupBy(data.Note, 'target', 'person', 'family', 'source');
  const citationsOf = groupBy(data.SourceRelation, 'target');
  const places = new Map(data.Place.map((record) => [record.recordName, record]));
  const coordinates = new Map(data.Coordinate.map((record) => [record.recordName, record]));
  const coordinatesOf = groupBy(data.Coordinate, 'place');
  const familiesOf = new Map();
  for (const family of families) {
    for (const spouse of new Set([readRef(family.fields?.man), readRef(family.fields?.woman)])) {
      if (!personIds.has(spouse)) continue;
      if (!familiesOf.has(spouse)) familiesOf.set(spouse, []);
      familiesOf.get(spouse).push(family);
    }
  }

  const pointer = (recordName) => ({ ptr: xrefs.get(recordName) });

  const noteNode = (record) => {
    const body = text(record, 'text', 'note');
    const title = text(record, 'title');
    return body || title ? node('NOTE', body || title, [body && optional('_TITL', title)]) : null;
  };

  const citations = (recordName) => citationsOf(recordName)
    .filter((relation) => xrefs.has(readRef(relation.fields?.source)))
    .map((relation) => {
      const quoted = text(relation, 'text', 'citation');
      return node('SOUR', pointer(readRef(relation.fields.source)), [
        optional('PAGE', text(relation, 'page')),
        quoted && node('DATA', '', [node('TEXT', quoted)]),
        optional('NOTE', text(relation, 'note', 'transcription', 'excerpt')),
      ]);
    });

  const mediaLinks = (recordName) => (media.byRecord.get(recordName) || []).map((item) => node('OBJE', { ptr: item.xref }));

  const foreign = (record) => {
    const extensions = record.fields?.gedcomExtensions?.value;
    return (Array.isArray(extensions) ? extensions : [])
      .filter((extension) => extension?.tag && !STRUCTURAL_TAGS.has(extension.tag))
      .map((extension) => foreignNode(extension, importedXrefs));
  };

  /** What hangs off any exported structure: citations, notes, media, leftovers. */
  const attachments = (record) => [
    citations(record.recordName),
    notesOf(record.recordName).map(noteNode),
    mediaLinks(record.recordName),
    foreign(record),
  ];

  const placeNode = (record) => {
    const place = places.get(readRef(record.fields?.place) || readRef(record.fields?.assignedPlace));
    const name = text(place, 'cached_normallocationString', 'cached_normalLocationString', 'cached_displayName', 'placeName') || text(record, 'placeName');
    if (!name) return null;
    const coordinate = place && (coordinates.get(readRef(place.fields?.coordinate)) || coordinatesOf(place.recordName)[0]);
    return node('PLAC', name, [coordinateNode(coordinate) || coordinateNode(place)]);
  };

  const eventDetails = (event, { cachedDate = '', description = '' } = {}) => [
    dateNode(text(event, 'date') || cachedDate, text(event, 'time')),
    placeNode(event),
    optional('ADDR', text(event, 'address')),
    optional('AGNC', text(event, 'agency', 'authority')),
    optional('CAUS', text(event, 'cause')),
    optional('NOTE', description),
    ...attachments(event),
  ];

  const personEventNode = (event, cachedDate) => {
    const id = conclusionType(event);
    const description = text(event, 'description', 'userDescription');
    if (PERSON_EVENT_TAGS[id]) return assertion(node(PERSON_EVENT_TAGS[id], '', eventDetails(event, { cachedDate, description })));
    const attribute = PERSON_ATTRIBUTE_TAGS[id];
    // An attribute is its value. Without one, the event is all there is to say.
    if (attribute && (description || id === 'Residence')) return node(attribute.tag, description, [optional('TYPE', attribute.type), eventDetails(event)]);
    return node('EVEN', description, [node('TYPE', typeLabel('PersonEvent', id || 'GenericEvent', customLabels)), eventDetails(event)]);
  };

  const familyEventNode = (event, cachedDate) => {
    const id = conclusionType(event);
    const description = text(event, 'description', 'userDescription');
    const known = FAMILY_EVENT_TAGS[id];
    if (known) {
      return assertion(node(known.tag, '', [
        optional('TYPE', known.type || text(event, 'type')),
        eventDetails(event, { cachedDate, description }),
      ]));
    }
    return node('EVEN', description, [node('TYPE', typeLabel('FamilyEvent', id || 'OtherEvent', customLabels)), eventDetails(event)]);
  };

  const factNode = (fact) => {
    const id = conclusionType(fact) || 'Other';
    const value = text(fact, 'description', 'value', 'text');
    const details = [dateNode(text(fact, 'date')), placeNode(fact), optional('NOTE', text(fact, 'notes')), ...attachments(fact)];
    if (!value && !details.flat(Infinity).some(Boolean)) return null;
    const known = PERSON_FACT_TAGS[id];
    if (known && (!known.integer || /^\d+$/.test(value))) {
      return node(known.tag, value, [optional('TYPE', known.type), details]);
    }
    return node('FACT', value, [node('TYPE', typeLabel('PersonFact', id, customLabels)), details]);
  };

  /** Affiliations from the tribe pages, unless a fact on the person already says the same. */
  const affiliationNodes = (person, facts, masked) => {
    const said = new Set(facts.map(factAffiliationInfo).filter(Boolean).map((info) => `${info.level}:${info.name}`));
    return affiliationsOf(person.recordName).map((relation) => {
      const affiliation = affiliations.get(readRef(relation.fields?.affiliation));
      if (!affiliation) return null;
      const name = affiliationName(affiliation);
      const level = text(affiliation, 'level') || 'clan';
      if (said.has(`${level}:${name}`)) return null;
      const label = affiliationLevelLabel(level);
      return node(level === 'tribe' ? 'NATI' : 'FACT', name, [
        node('TYPE', label),
        !masked && dateNode(periodText(text(relation, 'fromDate'), text(relation, 'toDate'))),
        !masked && optional('NOTE', text(relation, 'notes') || text(affiliation, 'notes')),
      ]);
    });
  };

  const associateNodes = (owner) => associatesOf(owner.recordName)
    .filter((relation) => personIds.has(readRef(relation.fields?.targetPerson)))
    .map((relation) => {
      const id = associateType(relation);
      return node('ASSO', pointer(readRef(relation.fields.targetPerson)), [
        node('RELA', { role: roleFor(id, typeLabel('Associate', id)) }),
        optional('NOTE', text(relation, 'notes', 'note')),
        text(relation, 'date') && node('_DATE', { date: text(relation, 'date') }),
        ...attachments(relation),
      ]);
    });

  /**
   * Milk kinship has no GEDCOM structure. The nurse is written as an associate,
   * which other programs show, and `_MILK` marks the relation so this app can
   * tell it from an ordinary one. The milk father is a second associate.
   */
  const milkNodes = (person) => milkOf(person.recordName).flatMap((relation) => {
    const mother = readRef(relation.fields?.nursingMother);
    const father = readRef(relation.fields?.milkFather);
    const hasMother = personIds.has(mother);
    const hasFather = personIds.has(father);
    const start = text(relation, 'startDate');
    const end = text(relation, 'endDate');
    const period = periodText(start, end);
    const associate = (id, label, children) => node('ASSO', pointer(id), [
      node('RELA', { role: { text: label, value: 'OTHER', phrase: label } }),
      children,
    ]);
    const details = [
      optional('NOTE', text(relation, 'notes')),
      node('_MILK', '', [
        hasMother && hasFather && node('_FATH', pointer(father)),
        period && node('DATE', { date: period }),
        !period && optional('_STRT', start),
        !period && optional('_END', end),
        relation.fields?.isActive?.value === false && node('_ACTV', 'N'),
      ]),
      ...attachments(relation),
    ];
    return [
      hasMother && associate(mother, NURSING_MOTHER, details),
      hasFather && associate(father, MILK_FATHER, hasMother ? node('_MILK', '', [node('_MOTH', pointer(mother))]) : details),
    ].filter(Boolean);
  });

  const personRecord = (person) => {
    const masked = maskedPersonIds.has(person.recordName);
    const events = masked ? [] : eventsOf(person.recordName);
    const facts = masked ? [] : factsOf(person.recordName);
    return {
      ...node('INDI', '', [
        // The first NAME is read as the person's own, so one without a name
        // but with a married name needs an empty one in front.
        nameNode(person) || (namesOf(person.recordName).length > 0 && node('NAME', '//')),
        namesOf(person.recordName).map((name) => additionalNameNode(name, attachments(name), customLabels)),
        SEX[person.fields?.gender?.value] && node('SEX', { sex: SEX[person.fields.gender.value] }),
        withCachedDates(events, [
          ['Birth', text(person, 'cached_birthDate'), false],
          ['Death', text(person, 'cached_deathDate'), !!person.fields?.isDeceased?.value],
        ], personEventNode),
        facts.map(factNode),
        affiliationNodes(person, facts, masked),
        parentsOf(person.recordName).map((relation) => {
          const relations = [text(relation, 'fatherRelationType'), text(relation, 'motherRelationType')].map(normalizeRelation);
          const pedigree = pedigreeFor(relations);
          const label = relations.find(Boolean);
          return node('FAMC', pointer(readRef(relation.fields.family)), [
            label && node('PEDI', { pedigree, label }),
          ]);
        }),
        (familiesOf.get(person.recordName) || []).map((family) => node('FAMS', pointer(family.recordName))),
        !masked && [
          associateNodes(person),
          milkNodes(person),
          Object.entries(REFERENCE_NUMBERS).map(([field, type]) => (
            text(person, field) && node('REFN', text(person, field), [optional('TYPE', type)])
          )),
          ...attachments(person),
        ],
      ]),
      xref: xrefs.get(person.recordName),
    };
  };

  const familyRecord = (family) => {
    const spouses = [['HUSB', readRef(family.fields?.man)], ['WIFE', readRef(family.fields?.woman)]].filter(([, id]) => personIds.has(id));
    const masked = spouses.some(([, id]) => maskedPersonIds.has(id));
    const events = familyEventsOf(family.recordName);
    const married = !!family.fields?.isMarried?.value || !!text(family, 'cached_marriageDate');
    return {
      ...node('FAM', '', [
        spouses.map(([tag, id]) => node(tag, pointer(id))),
        childrenOf(family.recordName)
          .slice()
          .sort((a, b) => (Number(a.fields?.order?.value) || 0) - (Number(b.fields?.order?.value) || 0))
          .map((relation) => node('CHIL', pointer(readRef(relation.fields.child)), [
            optional('_FREL', normalizeRelation(text(relation, 'fatherRelationType'))),
            optional('_MREL', normalizeRelation(text(relation, 'motherRelationType'))),
          ])),
        masked
          ? (married || events.some((event) => /^Marriage/.test(conclusionType(event)))) && node('MARR', 'Y')
          : [
            withCachedDates(events, [['Marriage', text(family, 'cached_marriageDate'), married, /^Marriage(Civil|Religion)?$/]], familyEventNode),
            associateNodes(family),
            ...attachments(family),
          ],
      ]),
      xref: xrefs.get(family.recordName),
    };
  };

  const repositoryRecord = (repository) => ({
    ...node('REPO', '', [
      node('NAME', text(repository, 'name', 'title') || 'Repository'),
      optional('ADDR', text(repository, 'address')),
      optional('PHON', text(repository, 'phone')),
      optional('EMAIL', text(repository, 'email')),
      optional('WWW', text(repository, 'website')),
      optional('NOTE', text(repository, 'note')),
      foreign(repository),
    ]),
    xref: xrefs.get(repository.recordName),
  });

  const sourceRecord = (source) => ({
    ...node('SOUR', '', [
      optional('TITL', text(source, 'title', 'cached_title')),
      optional('AUTH', text(source, 'author')),
      optional('ABBR', text(source, 'abbreviation')),
      optional('PUBL', text(source, 'publication')),
      optional('TEXT', text(source, 'text')),
      xrefs.has(readRef(source.fields?.sourceRepository)) && node('REPO', pointer(readRef(source.fields.sourceRepository))),
      optional('NOTE', text(source, 'note')),
      notesOf(source.recordName).map(noteNode),
      mediaLinks(source.recordName),
      foreign(source),
    ]),
    xref: xrefs.get(source.recordName),
  });

  return {
    author,
    submitter: submitterRecord(author),
    records: [
      ...persons.map(personRecord),
      ...families.map(familyRecord),
      ...media.objects.map((item) => ({
        ...node('OBJE', '', [node('FILE', item.path, [node('FORM', { form: item.form }), optional('TITL', item.title)])]),
        xref: item.xref,
      })),
      ...sources.map(sourceRecord),
      ...data.SourceRepository.map(repositoryRecord),
    ],
  };
}

/**
 * Events, plus the birth, death and marriage that exist only as a cached date
 * on the person or family. When the event is there it is the one written, once,
 * and the cached date fills it in only if it has none of its own.
 */
function withCachedDates(events, cached, toNode) {
  const nodes = [];
  const filled = new Map();
  for (const [id, date, happened, pattern = new RegExp(`^${id}$`)] of cached) {
    const match = events.find((event) => pattern.test(conclusionType(event)));
    if (match) filled.set(match, date);
    else if (date || happened) nodes.push(toNode({ fields: { conclusionType: { value: id } } }, date));
  }
  return [...nodes, ...events.map((event) => toNode(event, filled.get(event)))];
}

/** An event with nothing recorded about it still says that it happened. */
function assertion(event) {
  return event.children.length ? event : { ...event, value: 'Y' };
}

function nameNode(person) {
  const parts = Object.fromEntries(Object.entries(namePartsFromRecord(person)).map(([key, value]) => [key, String(value).trim()]));
  const given = [parts.first, parts.middle].filter(Boolean).join(' ');
  const whole = text(person, 'cached_fullName');
  if (!given && !parts.last) return whole ? node('NAME', cleanName(whole)) : null;
  // GEDCOM has one GIVN. The first word is read back as the first name, so say
  // where the split is when it is somewhere else ("عبد الله" + "محمد"), or
  // that there is only a middle name.
  const firstWord = given.split(' ')[0];
  return node('NAME', [cleanName(given), parts.last && `/${cleanName(parts.last)}/`, cleanName(parts.suffix)].filter(Boolean).join(' '), [
    optional('NPFX', parts.title),
    optional('GIVN', given),
    optional('SURN', parts.last),
    optional('NSFX', parts.suffix),
    parts.first !== firstWord && node('_FNAM', parts.first),
  ]);
}

function additionalNameNode(name, attached, customLabels) {
  const id = conclusionType(name) || 'Other';
  const first = text(name, 'firstName');
  const last = text(name, 'lastName');
  const whole = text(name, 'name', 'value') || [first, last].filter(Boolean).join(' ');
  if (!whole) return null;
  const composed = [first, last].filter(Boolean).join(' ') === whole;
  return node('NAME', composed && last ? [cleanName(first), `/${cleanName(last)}/`].filter(Boolean).join(' ') : cleanName(whole), [
    node('TYPE', { nameType: nameTypeFor(id, typeLabel('AdditionalName', id, customLabels)) }),
    composed && optional('GIVN', first),
    composed && optional('SURN', last),
    NAME_TYPES[id]?.nick && node('NICK', whole),
    attached,
  ]);
}

/** Slashes mark the surname, so they cannot also be part of a name. */
function cleanName(value) {
  return String(value || '').replace(/\//g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeRelation(value) {
  return String(value || '').split('---')[0].replace(/^(?:UniqueID_)?_?ChildRelationType_/, '');
}

function associateType(relation) {
  return (text(relation, 'type') || readRef(relation.fields?.relationType) || 'Associate')
    .split('---')[0]
    .replace(/^(?:UniqueID_)?(?:Conclusion)?AssociateRelation(?:Type)?_(?:Type_)?/, '');
}

function coordinateNode(record) {
  const { latitude, longitude } = readCoordinateValues(record) || {};
  if (latitude == null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const write = (value, positive, negative) => `${value < 0 ? negative : positive}${Number(Math.abs(value).toFixed(6))}`;
  return node('MAP', '', [node('LATI', write(latitude, 'N', 'S')), node('LONG', write(longitude, 'E', 'W'))]);
}

/** "FROM … TO …" for two plain dates, or '' when either already says more than a day. */
function periodText(start, end) {
  const plain = (value) => {
    const { prefix, phrase } = parseQualifiedDate(value);
    return prefix === PREFIX.NONE && !phrase;
  };
  if ((start && !plain(start)) || (end && !plain(end))) return '';
  return [start && `FROM ${start}`, end && `TO ${end}`].filter(Boolean).join(' ');
}

function foreignNode(extension, importedXrefs) {
  // Earlier imports kept continuation lines as children of their own.
  const value = (Array.isArray(extension.children) ? extension.children : []).reduce((joined, child) => (
    child?.tag === 'CONT' ? `${joined}\n${child.value || ''}` : child?.tag === 'CONC' ? joined + (child.value || '') : joined
  ), String(extension.value || ''));
  const isPointer = /^@[^@\s]+@$/.test(value);
  return {
    tag: extension.tag,
    value: isPointer ? { ptr: importedXrefs.get(value) || null } : value,
    foreign: true,
    children: (Array.isArray(extension.children) ? extension.children : [])
      .filter((child) => child?.tag && child.tag !== 'CONC' && child.tag !== 'CONT')
      .map((child) => foreignNode(child, importedXrefs)),
  };
}

function submitterRecord(author) {
  if (!author || !(author.authorName || author.email || author.address1 || author.city || author.phone || author.website)) return null;
  const address = [author.address1, author.address2].filter(Boolean).join('\n');
  return {
    ...node('SUBM', '', [
      node('NAME', author.authorName || author.organization || 'Submitter'),
      (address || author.city || author.region || author.postalCode || author.country) && node('ADDR', address, [
        optional('CITY', author.city),
        optional('STAE', author.region),
        optional('POST', author.postalCode),
        optional('CTRY', author.country),
      ]),
      optional('PHON', author.phone),
      optional('EMAIL', author.email),
      optional('WWW', author.website),
    ]),
    xref: '@SUBM1@',
  };
}
