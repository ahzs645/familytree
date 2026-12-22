/**
 * Localize a report AST just before it is rendered or exported.
 *
 * Builders emit English structural vocabulary ("Born", "Father", table column
 * headers) so their output stays comparable across locales; this pass swaps
 * that vocabulary for the active locale. Exact known structural cell values
 * (such as Yes, Birth, or Delete) are translated too; arbitrary record data —
 * names, places, dates, notes — passes through unchanged.
 *
 * Three kinds of text are handled: single terms (TERM_KEYS), short lines with
 * something filled in (PATTERNS), and written sentences, whose parts the
 * builder passes along as `say` (reportSentences.js).
 */
import { FAMILY_EVENT_TYPES, PERSON_EVENT_TYPES, PERSON_FACT_TYPES, catalogLabelsIn } from '../catalogs.js';
import { humanizeType } from '../../utils/humanizeType.js';
import { formatEventDate } from '../../utils/formatDate.js';
import { writeSentence } from './reportSentences.js';

// Terms with an existing glossary entry reuse it; the rest live under
// reports.terms.* so a report and the surrounding UI stay in step.
const TERM_KEYS = {
  '#': '#',
  'About These Figures': 'reports.relatedCouples.aboutFigures',
  'Only blood ties count. Adoptive, step and foster links are left out.': 'reports.relatedCouples.bloodOnly',
  'The coefficients are lower bounds. Ancestors who are missing from the tree, or hidden as private, could make a couple more closely related than shown.': 'reports.relatedCouples.lowerBounds',
  'This report describes what is recorded in the tree. It is not medical or religious advice.': 'reports.relatedCouples.notAdvice',
  'No couples with a recorded common ancestor were found.': 'reports.relatedCouples.none',
  'Milk Kinship Between Spouses': 'reports.relatedCouples.milkTitle',
  'Milk kinship is recorded between these spouses. It is listed for information and does not change the coefficient.': 'reports.relatedCouples.milkNote',
  'Marriages Between Relatives': 'reports.builders.related-couples',
  'Couples examined': 'reports.terms.couplesExamined',
  'Related couples': 'reports.terms.relatedCouples',
  Husband: 'reports.terms.husband',
  Wife: 'reports.terms.wife',
  'Wife’s Relationship to Husband': 'reports.terms.wifeRelationship',
  'Common Ancestor': 'reports.terms.commonAncestor',
  'Common Ancestors': 'reports.terms.commonAncestors',
  'Children’s Inbreeding Coefficient (F)': 'reports.terms.childrenInbreeding',
  'Coefficient of relationship (r)': 'reports.terms.coefficientRelationship',
  'Coefficient of kinship (φ)': 'reports.terms.coefficientKinship',
  'Distance A': 'reports.terms.distanceA',
  'Distance B': 'reports.terms.distanceB',
  Contribution: 'reports.terms.contribution',
  Add: 'reports.terms.add',
  Age: 'reports.terms.age',
  Ancestors: 'reports.terms.ancestors',
  'Anniversary List': 'reports.builders.anniversary-list',
  'Ahnentafel Report': 'reports.builders.ahnentafel',
  'Ancestor Narrative': 'reports.builders.ancestor-narrative',
  Anniversary: 'reports.terms.anniversary',
  Birth: 'glossary.birth',
  Born: 'glossary.birth',
  Burial: 'reports.terms.burial',
  Child: 'glossary.child',
  Children: 'reports.terms.children',
  Citation: 'reports.terms.citation',
  Date: 'glossary.date',
  Death: 'glossary.death',
  'DNA Report': 'reports.builders.dna-report',
  'Descendancy Report': 'reports.builders.descendancy',
  'Descendant Narrative': 'reports.builders.descendant-narrative',
  Description: 'reports.terms.description',
  Died: 'glossary.death',
  Event: 'glossary.event',
  Events: 'nav.events',
  Fact: 'glossary.fact',
  Families: 'nav.families',
  Family: 'glossary.family',
  'Family Group Sheet': 'reports.builders.family-group-sheet',
  'Person / Family': 'reports.terms.personOrFamily',
  'Media Gallery Report': 'reports.builders.media-gallery-report',
  Father: 'glossary.father',
  Gender: 'glossary.gender',
  Generation: 'reports.terms.generation',
  Label: 'reports.terms.label',
  'Life Span': 'reports.terms.lifeSpan',
  Line: 'reports.terms.line',
  Lineage: 'reports.terms.lineage',
  Marriage: 'glossary.marriage',
  'Marriage Date': 'reports.terms.marriageDate',
  'Markers / SNP Data': 'reports.terms.markerData',
  Married: 'glossary.marriage',
  Mother: 'glossary.mother',
  Name: 'reports.terms.name',
  Note: 'reports.terms.note',
  Notes: 'reports.terms.notes',
  Occupation: 'reports.terms.occupation',
  Parent: 'reports.terms.parent',
  Parents: 'persons.parents',
  'Partner 1': 'reports.terms.partner1',
  'Partner 2': 'reports.terms.partner2',
  Person: 'glossary.person',
  'Person Summary': 'reports.builders.person-summary',
  'Persons List': 'reports.builders.persons-list',
  'Person A': 'reports.terms.personA',
  'Person B': 'reports.terms.personB',
  Persons: 'reports.terms.persons',
  Place: 'glossary.place',
  Places: 'nav.places',
  'Places List': 'reports.builders.places-list',
  Proband: 'reports.subjects.proband',
  Publisher: 'books.config.publisher',
  Relationship: 'reports.terms.relationship',
  Report: 'glossary.report',
  'Register Report': 'reports.builders.register',
  'Raw File': 'reports.terms.rawFile',
  Residence: 'reports.terms.residence',
  Scope: 'reports.terms.scope',
  Source: 'glossary.source',
  Sources: 'nav.sources',
  'Sources List': 'reports.builders.sources-list',
  Spouse: 'glossary.spouse',
  Status: 'glossary.status',
  Summary: 'reports.terms.summary',
  Test: 'reports.terms.test',
  'Test Kind': 'reports.terms.testKind',
  Provider: 'reports.terms.provider',
  Haplogroup: 'reports.terms.haplogroup',
  Author: 'reports.terms.author',
  'Object Type': 'reports.terms.objectType',
  'Changed Entry': 'reports.terms.changedEntry',
  Changes: 'reports.terms.changes',
  Change: 'reports.terms.change',
  Delete: 'reports.terms.delete',
  'Still in Database': 'reports.terms.stillInDatabase',
  'Today Report': 'reports.builders.today-report',
  'Changes List': 'reports.builders.changes-list',
  Yes: 'common.yes',
  No: 'common.no',
  Title: 'reports.title',
  Type: 'reports.type',
  Value: 'reports.terms.value',
  Year: 'reports.terms.year',
  Descendants: 'reports.terms.descendants',
  Citations: 'reports.terms.citations',
  Metadata: 'reports.terms.aboutStory',
  Field: 'reports.terms.field',
  Subtitle: 'reports.terms.subtitle',
  'Record ID': 'reports.terms.recordId',
  'Unique ID': 'reports.terms.uniqueId',
  'Story Text': 'reports.terms.storyText',
  Sections: 'reports.terms.sections',
  Relations: 'reports.terms.relations',
  'Target Type': 'reports.terms.objectType',
  Target: 'reports.terms.target',
  Section: 'reports.terms.section',
  Story: 'reports.terms.story',
  Step: 'reports.terms.step',
  Connection: 'reports.terms.connection',
  Start: 'reports.terms.start',
  Self: 'reports.terms.self',
  Related: 'reports.terms.related',
  'Parent of previous': 'reports.terms.parentOfPrevious',
  'Child of previous': 'reports.terms.childOfPrevious',
  'Spouse of previous': 'reports.terms.spouseOfPrevious',
  'No path found': 'reports.terms.noPath',
  'Same person': 'reports.terms.self',
  Metric: 'reports.terms.metric',
  Count: 'reports.terms.count',
  'Entry Counts': 'reports.terms.entryCounts',
  Labels: 'reports.terms.labels',
  Occupations: 'reports.terms.occupations',
  'Persons (visible)': 'reports.terms.persons',
  'Persons marked private': 'reports.terms.personsPrivate',
  'Person events': 'reports.terms.personEvents',
  'Person facts': 'reports.terms.personFacts',
  'Remarried persons': 'reports.terms.remarried',
  'Average lifespan': 'reports.terms.averageLifespan',
  'Age at Marriage': 'reports.terms.ageAtMarriage',
  'Age Range': 'reports.terms.ageRange',
  'Children Per Family': 'reports.terms.childrenPerFamily',
  'Parent-Child Age Gaps': 'reports.terms.ageGaps',
  'Top Occupations': 'reports.terms.occupations',
  'Birth Places': 'reports.terms.birthPlaces',
  'Marriage Places': 'reports.terms.marriagePlaces',
  'Marriage Months': 'reports.terms.marriageMonths',
  Month: 'reports.terms.month',
  'Persons without birth date': 'reports.terms.noBirthDate',
  'Persons without death date': 'reports.terms.noDeathDate',
  'Places without coordinates': 'reports.terms.noCoordinates',
  Pictures: 'reports.terms.pictures',
  Picture: 'reports.terms.picture',
  'Open ToDos': 'reports.terms.openTodos',
  'Birth Date': 'reports.terms.birthDate',
  'Death Date': 'reports.terms.deathDate',
  'Birth Place': 'reports.terms.birthPlace',
  'Death Place': 'reports.terms.deathPlace',
  'Short Name': 'reports.terms.shortName',
  'GeoName ID': 'reports.terms.geoname',
  Text: 'reports.terms.text',
  'Referenced Entry': 'reports.terms.usedBy',
  Page: 'reports.terms.page',
  Batch: 'reports.terms.batch',
  'Legacy / unknown origin': 'reports.terms.unknownOrigin',
  Owner: 'reports.terms.personOrFamily',
  Time: 'reports.terms.time',
  Address: 'reports.terms.address',
  'Place Detail': 'reports.terms.placeDetail',
  Authority: 'reports.terms.authority',
  Cause: 'reports.terms.cause',
  Context: 'reports.terms.context',
  'Personal event': 'reports.terms.personalEvent',
  'Month/Day': 'reports.terms.monthDay',
  'File / URL': 'reports.terms.file',
  Latitude: 'reports.terms.latitude',
  Longitude: 'reports.terms.longitude',
  Priority: 'reports.terms.priority',
  Due: 'reports.terms.due',
  Severity: 'reports.terms.severity',
  Rule: 'reports.terms.rule',
  Record: 'reports.terms.record',
  Message: 'reports.terms.message',
  'World History': 'reports.terms.worldHistory',
  World: 'reports.terms.world',
  'Repeated Ancestors': 'reports.terms.repeatedAncestors',
  Unknown: 'reports.terms.unknown',
  'No birth date': 'reports.terms.birthUnknown',
  Coordinates: 'reports.terms.coordinates',
  Male: 'gender.male',
  Female: 'gender.female',
  'Person Event': 'reports.terms.personalEvent',
  'Family Event': 'reports.terms.familyEvent',
  Audio: 'reports.terms.audio',
  Video: 'reports.terms.video',
  Accuracy: 'reports.terms.accuracy',
  Grandfather: 'reports.relation.grandfather',
  Grandmother: 'reports.relation.grandmother',
  'Great-grandfather': 'reports.relation.greatGrandfather',
  'Great-grandmother': 'reports.relation.greatGrandmother',
  'No name recorded': 'reports.terms.noName',
  'No children recorded.': 'reports.lines.noChildren',
  'No story sections recorded.': 'reports.lines.noSections',
  'No section text recorded.': 'reports.lines.noSectionText',
  'Select two people to calculate kinship.': 'reports.lines.selectTwo',
  'There are no person or family events for the selected date.': 'reports.lines.nothingToday',
  'Geocoded places (equirectangular projection)': 'reports.lines.mapCaption',
  'Person Events': 'reports.builders.person-events',
  'Narrative Report': 'reports.builders.narrative',
  'Story Report': 'reports.builders.story-report',
  Kinship: 'reports.builders.kinship-report',
  'Kinship Roster': 'reports.builders.kinship-roster',
  'Person Analysis': 'reports.builders.person-analysis',
  Ahnentafel: 'reports.builders.ahnentafel',
  'Source Citation Audit': 'reports.builders.source-citation-audit',
  'Events List': 'reports.builders.events-list',
  'Facts List': 'reports.builders.facts-list',
  'Marriage List': 'reports.builders.marriage-list',
  'Timeline Report': 'reports.builders.timeline-report',
  Statistics: 'reports.builders.statistics-report',
  'Status Report': 'reports.builders.status-report',
  'Map Report': 'reports.builders.map-report',
  'ToDo List': 'reports.builders.todo-list',
  'Plausibility List': 'reports.builders.plausibility-list',
  'Gia phả / Family Lineage': 'reports.builders.gia-pha-lineage',
  'Tổ tiên / Ancestors': 'reports.terms.ancestors',
  'Hậu duệ / Descendants': 'reports.terms.descendants',
  'Đời': 'reports.terms.generation',
  'Vai trò': 'reports.terms.relationship',
  'Mã nhánh': 'reports.terms.branch',
  'Họ tên': 'reports.terms.name',
  Sinh: 'reports.terms.bornColumn',
  'Mất': 'reports.terms.diedColumn',
  'Phối ngẫu': 'reports.terms.partnersColumn',
  Con: 'reports.terms.children',
  'Gốc': 'reports.terms.start',
  Cha: 'reports.relation.father',
  'Mẹ': 'reports.relation.mother',
  'Ông': 'reports.relation.grandfather',
  'Bà': 'reports.relation.grandmother',
};

const N = '([\\d٠-٩][\\d٠-٩.,٬\\u00a0]*)';

// [what the builder writes, the key, the names of the captured parts].
// `count` parts are numbers the builder already formatted.
const PATTERNS = [
  [/^Ancestors of (.+)$/, 'reports.lines.ancestorsOf', ['name']],
  [/^Descendants of (.+)$/, 'reports.lines.descendantsOf', ['name']],
  [/^Kinship — (.+) to (.+)$/, 'reports.lines.kinshipTitle', ['a', 'b']],
  [/^No relationship path found between (.+) and (.+)\.$/, 'reports.lines.noPathBetween', ['a', 'b']],
  [/^With (.+)$/, 'reports.lines.with', ['name']],
  [/^Family with (.+)$/, 'reports.lines.familyWith', ['name']],
  [/^Child in family of (.+)$/, 'reports.lines.childInFamily', ['name']],
  [/^Married (.+)$/, 'reports.lines.married', ['name']],
  [/^Spouses?: (.+)$/, 'reports.lines.spouses', ['name']],
  [new RegExp(`^Generation ${N}: (.+)$`), 'reports.lines.generation', ['count', 'name']],
  [new RegExp(`^${N} events for (.+)$`), 'reports.lines.eventsFor', ['count', 'name']],
  [new RegExp(`^${N} relatives of (.+)$`), 'reports.lines.relativesOf', ['count', 'name']],
  [new RegExp(`^${N} persons$`), 'reports.lines.persons', ['count']],
  [new RegExp(`^${N} events$`), 'reports.lines.events', ['count']],
  [new RegExp(`^${N} places$`), 'reports.lines.places', ['count']],
  [new RegExp(`^${N} sources$`), 'reports.lines.sources', ['count']],
  [new RegExp(`^${N} source citations$`), 'reports.lines.citations', ['count']],
  [new RegExp(`^${N} warnings$`), 'reports.lines.warnings', ['count']],
  [new RegExp(`^${N} geocoded place\\(s\\) plotted\\.$`), 'reports.lines.placesPlotted', ['count']],
  [new RegExp(`^${N} distinct values across ${N} persons$`), 'reports.lines.distinctValues', ['count', 'people']],
  [new RegExp(`^${N}×-great-grandfather$`), 'reports.relation.nthGreatGrandfather', ['count']],
  [new RegExp(`^${N}×-great-grandmother$`), 'reports.relation.nthGreatGrandmother', ['count']],
  [new RegExp(`^${N} đời sau$`), 'reports.relation.generationsLater', ['count']],
  [new RegExp(`^${N} đời tổ tiên bên cha$`), 'reports.relation.ancestorOnFathersSide', ['count']],
  [new RegExp(`^${N} đời tổ tiên bên mẹ$`), 'reports.relation.ancestorOnMothersSide', ['count']],
  [new RegExp(`^${N} years$`), 'reports.lines.years', ['count']],
];

// Columns that hold what the family wrote: names, places, notes. A place
// called "Mission" must stay as it is.
const OWN_WORDS = new Set([
  'Name', 'Person', 'Person A', 'Person B', 'Partner 1', 'Partner 2', 'Husband', 'Wife', 'Child', 'Parent',
  'Place', 'Birth Place', 'Death Place', 'Short Name', 'Title', 'Text', 'Citation', 'Page', 'Batch', 'Address',
  'Place Detail', 'Record', 'Message', 'Source', 'Referenced Entry', 'Occupation', 'Author', 'Authority', 'Cause',
  'Common Ancestor', 'Changed Entry', 'Person / Family', 'File / URL', 'Notes', 'Summary', 'Label',
  'Họ tên', 'Phối ngẫu', 'Con', 'Record ID',
]);
const DATE_COLUMNS = new Set(['Date', 'Born', 'Died', 'Birth Date', 'Death Date', 'Marriage Date', 'Due', 'Sinh', 'Mất']);
const CODE_COLUMNS = {
  Severity: 'plausibility.severity',
  Rule: 'plausibility.rule',
  Status: 'todosPage.status',
  Priority: 'todosPage.priority',
};

/**
 * @param localization the language and calendar of the report, for its dates;
 *   without it dates stay as they were typed.
 */
export function localizeReportAst(report, t, localization = null) {
  if (!report || typeof t !== 'function') return report;
  const context = { t, localization, types: typeNames(localization) };
  return {
    ...report,
    title: localizeTitle(report.title, context),
    blocks: (report.blocks || []).map((block) => localizeBlock(block, context)),
  };
}

function localizeBlock(entry, context) {
  if (!entry || entry.own) return entry;
  switch (entry.kind) {
    case 'title':
      return withDirection({ ...entry, text: localizeTitle(entry.text, context) }, entry.text, context);
    case 'table': {
      const columns = entry.columns || [];
      return {
        ...entry,
        columns: columns.map((column) => localizeText(column, context)),
        rows: (entry.rows || []).map((row) => row.map((cell, index) => localizeCell(cell, columns[index], context))),
      };
    }
    case 'paragraph': {
      if (!entry.say) return withDirection({ ...entry, text: localizeLine(entry.text, context) }, entry.text, context);
      const { say, ...rest } = entry;
      return withDirection({ ...rest, text: writeSentence(say, sentenceTools(context)) || entry.text }, '', context);
    }
    case 'list':
      return { ...entry, items: (entry.items || []).map((item) => localizeLine(item, context)) };
    case 'image':
      return { ...entry, caption: localizeText(entry.caption, context) };
    default:
      return entry;
  }
}

/**
 * A line the app wrote reads in the direction of its language, even when it
 * starts with a name in another script.
 */
function withDirection(entry, before, { localization }) {
  return localization?.direction && entry.text !== before ? { ...entry, dir: localization.direction } : entry;
}

function sentenceTools(context) {
  return {
    t: context.t,
    localization: context.localization,
    date: (raw) => formatDate(raw, context),
    detail: (text) => localizeDescription(text, context),
    type: (label) => localizeText(label, context),
  };
}

function localizeCell(value, column, context) {
  const text = String(value ?? '').trim();
  if (!text || text === '-') return value;
  const codes = CODE_COLUMNS[column];
  if (codes) return context.t(`${codes}.${text}`, { defaultValue: text });
  if (DATE_COLUMNS.has(column)) return formatDate(value, context);
  if (column === 'Description') return localizeDescription(value, context);
  if (column === 'Line') return localizeParentLine(text, context);
  if (OWN_WORDS.has(column)) return text === 'No name recorded' ? context.t(TERM_KEYS[text]) : value;
  return localizeText(value, context);
}

/** "Father's Mother" and so on, one step at a time. */
function localizeParentLine(text, context) {
  const steps = text.split("'s ");
  if (steps.length < 2 || steps.some((step) => step !== 'Father' && step !== 'Mother')) return localizeText(text, context);
  return steps.slice(1).reduce(
    (of, step) => context.t(`reports.relation.${step.toLowerCase()}Of`, { of }),
    context.t(`reports.relation.${steps[0].toLowerCase()}`),
  );
}

function localizeDescription(value, { t }) {
  return String(value ?? '').replace(/(^| · )(Authority|Cause): /g, (match, before, label) => `${before}${t(TERM_KEYS[label])}: `);
}

function formatDate(raw, { localization }) {
  if (!localization || !/\d{3}/.test(String(raw ?? ''))) return raw;
  return formatEventDate(raw, localization) || raw;
}

/** The name in this language of every event and fact type, by its English name. */
function typeNames(localization) {
  const names = new Map();
  const labels = catalogLabelsIn(localization?.locale);
  for (const type of [...PERSON_EVENT_TYPES, ...FAMILY_EVENT_TYPES, ...PERSON_FACT_TYPES]) {
    const name = labels[type.id];
    if (!name) continue;
    names.set(type.label, name);
    names.set(humanizeType(type.id), name);
  }
  return names;
}

/** A standalone term, or a short line that holds a name or a number. */
function localizeText(value, context) {
  const { t, types } = context;
  const text = String(value ?? '');
  const trimmed = text.trim();
  if (Object.hasOwn(TERM_KEYS, trimmed)) return t(TERM_KEYS[trimmed]);
  if (types.has(trimmed)) return types.get(trimmed);
  for (const [pattern, key, names] of PATTERNS) {
    const match = trimmed.match(pattern);
    if (match) return t(key, partsOf(match, names));
  }
  const separator = text.indexOf(' — ');
  if (separator > 0) {
    const prefix = text.slice(0, separator).trim();
    if (Object.hasOwn(TERM_KEYS, prefix)) return `${t(TERM_KEYS[prefix])}${text.slice(separator)}`;
  }
  return value;
}

function partsOf(match, names) {
  const params = {};
  names.forEach((name, index) => {
    const part = match[index + 1];
    if (name !== 'count') params[name] = part;
    else {
      params.count = Number(part.replace(/[٠-٩]/g, (digit) => digit.charCodeAt(0) - 0x660).replace(/\D/g, ''));
      params.formatted = part;
    }
  });
  return params;
}

/** Titles also come as "Label: name" and "Group (12)". */
function localizeTitle(value, context) {
  const text = String(value ?? '');
  const group = text.match(/^(.+) \(([^()]+)\)$/);
  if (group && Object.hasOwn(TERM_KEYS, group[1])) return `${context.t(TERM_KEYS[group[1]])} (${group[2]})`;
  return localizeLine(value, context);
}

/**
 * Localize the label half of a "Label: value" line, leaving the value alone.
 * A line with no recognised label passes through untouched, so free text and
 * record data are never rewritten.
 */
function localizeLine(value, context) {
  const text = String(value ?? '');
  const whole = localizeText(value, context);
  if (whole !== value) return whole;
  const split = text.indexOf(':');
  if (split <= 0) return value;
  const label = text.slice(0, split).trim();
  const name = localizeText(label, context);
  if (name === label) return value;
  const rest = text.slice(split + 1);
  if (DATE_COLUMNS.has(label) || label === 'Married') return `${name}: ${formatDate(rest.trim(), context)}`;
  return `${name}:${localizeText(rest, context)}`;
}
