/**
 * Person- and family-centric reports: summaries, ancestor/descendant
 * narratives, family group sheets, kinship paths, ahnentafel/register/
 * descendancy formats. All take one or two record names and produce a
 * report AST.
 */
import { lifePlaceFinder } from '../../lifePlaces.js';
import { buildAncestorTree, buildDescendantTree } from '../../treeQuery.js';
import { buildPersonContext, getSiblings } from '../../personContext.js';
import { computeKinshipCoefficient, findRelationshipPaths, collectRelatives, relationshipLabel } from '../../relationshipPath.js';
import { computeAncestorCompleteness, loadGenealogyMetricRecords } from '../../genealogyMetrics.js';
import { sosaFather, sosaGeneration, sosaMother, sosaRelation } from '../../sosa.js';
import { describeBirth, describeDeath, describeMarriage, describeResidence, describeOccupation } from '../narrativeTemplates.js';
import { formatVitalDateParts } from '../../vitalFormat.js';
import { compareStrings, formatInteger } from '../../i18n.js';
import { eventTypeLabel } from '../../catalogs.js';
import { block, emptyReport } from '../ast.js';
import { appendCitationsSection } from './citations.js';
import { citationTargetsForContext } from './reportContextTargets.js';
import {
  addFamilyContext,
  eventDate,
  eventDescription,
  eventReportRow,
  eventTypeLabel as eventTypeLabelOf,
  formatCoefficient,
  genderLabel,
  getAppDataClient,
  lifeSpanLabel,
  nameOf,
  nameOrFallback,
  parentFamilyContextLabel,
  pathEdgeLabel,
  personSummary,
  placeLabel,
  placeSummary,
  readField,
  readRef,
  relationNameAt,
  spanAnnotated,
  spouseFamilyContextLabel,
} from './_helpers.js';
import {
  worldEventsInRange,
  worldEventLine,
  yearSpanOfDates,
} from './worldHistoryInject.js';

/**
 * PERSON SUMMARY — name, life dates, parents, partners, children, events table.
 */
export async function buildPersonSummary(recordName, options = {}) {
  const ctx = await buildPersonContext(recordName);
  if (!ctx) return emptyReport('Person not found');
  const showParents = options.showParents !== false;
  const showFamilies = options.showFamilies !== false;
  const showEvents = options.showEvents !== false;
  const self = ctx.selfSummary;
  const report = emptyReport(`Person Summary — ${nameOf(self)}`);

  report.blocks.push(block.title(nameOf(self), 1));
  if (lifeSpanLabel(self)) report.blocks.push(block.paragraph(lifeSpanLabel(self)));
  report.blocks.push(block.spacer(6));

  const vitals = [];
  if (self.birthDate) vitals.push(`Born: ${self.birthDate}`);
  if (self.deathDate) vitals.push(`Died: ${self.deathDate}`);
  vitals.push(`Gender: ${genderLabel(self.gender)}`);
  if (vitals.length > 0) report.blocks.push(block.list(vitals));

  if (showParents && ctx.parents.length > 0) {
    report.blocks.push(block.title('Parents', 2));
    const items = [];
    for (const fam of ctx.parents) {
      if (fam.man) items.push(`Father: ${nameOf(fam.man)} ${spanAnnotated(fam.man)}`.trim());
      if (fam.woman) items.push(`Mother: ${nameOf(fam.woman)} ${spanAnnotated(fam.woman)}`.trim());
    }
    report.blocks.push(block.list(items));
  }

  if (showFamilies && ctx.families.length > 0) {
    report.blocks.push(block.title('Families', 2));
    for (const fam of ctx.families) {
      report.blocks.push(block.title(`With ${nameOf(fam.partner)} ${spanAnnotated(fam.partner)}`.trim(), 3));
      if (fam.children.length > 0) {
        report.blocks.push(block.list(fam.children.map((c) => `${nameOf(c)} ${spanAnnotated(c)}`.trim())));
      } else {
        report.blocks.push(block.paragraph('No children recorded.'));
      }
    }
  }

  if (showEvents && ctx.events.length > 0) {
    report.blocks.push(block.title('Events', 2));
    report.blocks.push(
      block.table(
        ['Type', 'Date', 'Description'],
        ctx.events.map((e) => [
          eventTypeLabel(e.fields?.conclusionType?.value || e.fields?.eventType?.value),
          e.fields?.date?.value || '',
          eventDescription(e),
        ])
      )
    );
  }

  if (options.appendCitations) {
    await appendCitationsSection(report, citationTargetsForContext(ctx));
  }

  return report;
}

/**
 * ANCESTOR NARRATIVE — generation-by-generation rundown starting from proband.
 */
export async function buildAncestorNarrative(recordName, generations = 5) {
  const tree = await buildAncestorTree(recordName, generations);
  if (!tree) return emptyReport('Person not found');
  const report = emptyReport(`Ancestors of ${nameOf(tree.person)}`);
  report.blocks.push(block.title(report.title, 1));

  function line(node) {
    if (!node || !node.person) return 'No name recorded';
    const p = node.person;
    const years = formatVitalDateParts(p);
    return `${p.fullName}${years.length ? ' (' + years.join(', ') + ')' : ''}`;
  }

  function life(node) {
    return { id: 'life', name: nameOf(node?.person), birth: node?.person?.birthDate, death: node?.person?.deathDate };
  }

  function visit(node, gen, prefix) {
    if (!node || gen >= generations) return;
    if (gen > 0) {
      const relation = relationNameAt(gen, prefix);
      report.blocks.push(block.sentence(`${relation}: ${line(node)}`, { ...life(node), relation }));
    }
    if (node.father) visit(node.father, gen + 1, prefix + 'F');
    if (node.mother) visit(node.mother, gen + 1, prefix + 'M');
  }

  report.blocks.push(block.title('Proband', 2));
  report.blocks.push(block.sentence(line(tree), life(tree)));
  report.blocks.push(block.spacer(8));
  report.blocks.push(block.title('Ancestors', 2));
  visit(tree, 0, '');

  return report;
}

/**
 * FAMILY GROUP SHEET — partner A, partner B, marriage info, children list.
 */
export async function buildFamilyGroupSheet(recordName, options = {}) {
  const ctx = await buildPersonContext(recordName);
  if (!ctx || ctx.families.length === 0) return emptyReport('No families to summarize');
  const self = ctx.selfSummary;
  const report = emptyReport(`Family Group Sheet — ${nameOf(self)}`);
  report.blocks.push(block.title(report.title, 1));

  for (const fam of ctx.families) {
    report.blocks.push(block.title(`${nameOf(self)} & ${nameOf(fam.partner)}`, 2));
    if (fam.familySummary?.marriageDate) {
      report.blocks.push(block.paragraph(`Married: ${fam.familySummary.marriageDate}`));
    }

    const rows = fam.children.map((c) => [
      nameOf(c),
      genderLabel(c.gender),
      c.birthDate || '',
      c.deathDate || '',
    ]);
    if (rows.length > 0) {
      report.blocks.push(block.table(['Child', 'Gender', 'Born', 'Died'], rows));
    } else {
      report.blocks.push(block.paragraph('No children recorded.'));
    }
  }
  if (options.appendCitations) {
    await appendCitationsSection(report, citationTargetsForContext(ctx));
  }
  return report;
}

/**
 * PERSON EVENTS — direct person events plus family events from parent/spouse families.
 */
export async function buildPersonEventsReport(recordName, options = {}) {
  const ctx = await buildPersonContext(recordName);
  if (!ctx) return emptyReport('Person not found');

  const db = getAppDataClient().records;
  const rows = [];
  const seenEvents = new Set();

  for (const event of ctx.events) {
    if (seenEvents.has(event.recordName)) continue;
    seenEvents.add(event.recordName);
    rows.push(await eventReportRow(db, event, 'Personal event'));
  }

  const includeFamilyEvents = options.includeFamilyEvents !== false;
  const familyContexts = new Map();
  if (includeFamilyEvents) {
    for (const family of ctx.parents) {
      addFamilyContext(familyContexts, family.family?.recordName, parentFamilyContextLabel(family));
    }
    for (const family of ctx.families) {
      addFamilyContext(familyContexts, family.family?.recordName, spouseFamilyContextLabel(family));
    }
  }

  for (const [familyId, context] of familyContexts.entries()) {
    const { records } = await db.query('FamilyEvent', {
      referenceField: 'family',
      referenceValue: familyId,
      limit: 1000,
    });
    for (const event of records || []) {
      if (seenEvents.has(event.recordName)) continue;
      seenEvents.add(event.recordName);
      rows.push(await eventReportRow(db, event, context));
    }
  }

  const eventCount = rows.length;

  // Interleave matching world-history events into the table (#world history).
  if (options.showWorldHistory) {
    const { minYear, maxYear } = yearSpanOfDates(rows.map((row) => row[1]));
    for (const worldEvent of worldEventsInRange(minYear, maxYear, { limit: 60 })) {
      rows.push(['World History', worldEvent.date || String(worldEvent.year || ''), worldEvent.region || '', worldEvent.title, 'Historical context']);
    }
  }

  rows.sort(
    (a, b) =>
      compareStrings(a[1], b[1]) ||
      compareStrings(a[0], b[0]) ||
      compareStrings(a[4], b[4])
  );

  const report = emptyReport(`Person Events — ${nameOf(ctx.selfSummary)}`);
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.paragraph(`${formatInteger(eventCount)} events for ${nameOf(ctx.selfSummary)}`));
  report.blocks.push(block.table(['Type', 'Date', 'Place', 'Description', 'Context'], rows));
  if (options.appendCitations) {
    await appendCitationsSection(report, citationTargetsForContext(ctx));
  }
  return report;
}

/**
 * KINSHIP REPORT — shortest relationship path between two people.
 */
/**
 * KINSHIP ROSTER — every known relative of a single root person, labelled.
 * Mirrors MFT's KinshipReport (single-root relatives roster).
 */
export async function buildKinshipRosterReport(recordName, options = {}) {
  const db = getAppDataClient().records;
  const root = recordName ? await db.get(recordName) : null;
  if (!root) return emptyReport('Person not found');
  const rootName = nameOf(personSummary(root));
  const relatives = await collectRelatives(recordName, { maxDepth: options.maxDepth || 12 });
  const rows = relatives
    .map((entry) => ({
      name: nameOf(entry.person),
      relation: relationshipLabel(entry.steps, options.localization),
      span: lifeSpanLabel(entry.person),
      depth: entry.steps.length - 1,
    }))
    .filter((row) => row.relation && row.relation !== 'Same person')
    .sort((a, b) => a.depth - b.depth || compareStrings(a.relation, b.relation) || compareStrings(a.name, b.name))
    .map((row) => [row.name, row.relation, row.span]);
  const report = emptyReport(`Kinship Roster — ${rootName}`);
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.paragraph(`${formatInteger(rows.length)} relatives of ${rootName}`));
  report.blocks.push(block.table(['Person', 'Relationship', 'Life Span'], rows));
  return report;
}

export async function buildKinshipReport(recordA, recordB, options = {}) {
  const db = getAppDataClient().records;
  const [personA, personB] = await Promise.all([
    recordA ? db.get(recordA) : null,
    recordB ? db.get(recordB) : null,
  ]);
  const summaryA = personSummary(personA);
  const summaryB = personSummary(personB);
  const labelA = nameOrFallback(summaryA, recordA || 'First person');
  const labelB = nameOrFallback(summaryB, recordB || 'Second person');
  const report = emptyReport(`Kinship — ${labelA} to ${labelB}`);
  report.blocks.push(block.title(report.title, 1));

  if (!recordA || !recordB) {
    report.blocks.push(block.paragraph('Select two people to calculate kinship.'));
    return report;
  }

  // Relationship-scope config: line type (any / blood / biological-only) and
  // a configurable maximum depth. 'biological' also excludes adoptive/step
  // edges via excludeNonBiological.
  const lineType = options.lineType || 'any';
  const maxDepth = Math.max(2, Math.min(20, Number(options.maxDepth) || 12));
  const pathOptions = {
    maxDepth,
    bloodlineOnly: lineType !== 'any',
    excludeNonBiological: lineType === 'biological',
    ...(options.localization ? { localization: options.localization } : {}),
  };
  const { paths } = await findRelationshipPaths(recordA, recordB, { ...pathOptions, maxPaths: 1 });
  const path = paths[0] || null;
  if (!path) {
    report.blocks.push(block.paragraph(`No relationship path found between ${labelA} and ${labelB}.`));
    report.blocks.push(block.table(['Person A', 'Person B', 'Relationship'], [[labelA, labelB, 'No path found']]));
    return report;
  }

  report.blocks.push(block.paragraph(`Relationship: ${path.label || 'Related'}`));
  const showLifeSpan = options.showLifeSpan !== false;
  const stepColumns = showLifeSpan
    ? ['Step', 'Connection', 'Person', 'Life Span']
    : ['Step', 'Connection', 'Person'];
  report.blocks.push(
    block.table(
      stepColumns,
      path.steps.map((step, index) => {
        const row = [
          String(index + 1),
          index === 0 ? 'Start' : pathEdgeLabel(step.edgeFromPrev),
          nameOf(step.person),
        ];
        if (showLifeSpan) row.push(lifeSpanLabel(step.person));
        return row;
      })
    )
  );
  if (options.showCoefficients === false) return report;
  const coefficient = await computeKinshipCoefficient(recordA, recordB);
  if (coefficient) {
    report.blocks.push(block.paragraph(`Coefficient of relationship (r): ${formatCoefficient(coefficient.relationshipCoefficient)}`));
    report.blocks.push(block.paragraph(`Coefficient of kinship (φ): ${formatCoefficient(coefficient.kinshipCoefficient)}`));
    if (coefficient.contributions.length > 0) {
      report.blocks.push(
        block.table(
          ['Common Ancestor', 'Distance A', 'Distance B', 'Contribution'],
          coefficient.contributions.slice(0, 12).map((entry) => [
            nameOf(entry.ancestor),
            String(entry.distanceA),
            String(entry.distanceB),
            formatCoefficient(entry.relationship),
          ])
        )
      );
    }
  }
  return report;
}

/**
 * DESCENDANT NARRATIVE — descendants grouped by generation with children lists.
 */
export async function buildDescendantNarrative(recordName, generations = 4) {
  const tree = await buildDescendantTree(recordName, generations);
  if (!tree) return emptyReport('Person not found');
  const report = emptyReport(`Descendants of ${nameOf(tree.person)}`);
  report.blocks.push(block.title(report.title, 1));

  function visit(node, gen) {
    if (!node || !node.person || gen > generations) return;
    const header = gen === 0 ? 'Proband' : `Generation ${gen}`;
    report.blocks.push(block.title(`${header}: ${nameOf(node.person)}`, gen === 0 ? 2 : 3));
    for (const u of node.unions) {
      if (u.partner) {
        report.blocks.push(block.paragraph(`Married ${nameOf(u.partner)}`));
      }
      if (u.children.length > 0) {
        report.blocks.push(block.list(u.children.map((c) => nameOf(c.person))));
        for (const c of u.children) visit(c, gen + 1);
      }
    }
  }

  visit(tree, 0);
  return report;
}

export async function buildAhnentafelReport(recordName, generations = 6) {
  const tree = await buildAncestorTree(recordName, generations);
  if (!tree) return emptyReport('Person not found');
  const rows = [];
  function visit(node, number, generation) {
    if (!node?.person || generation > generations) return;
    rows.push([String(number), String(sosaGeneration(number)), sosaRelation(number), nameOf(node.person), node.person.birthDate || '', node.person.deathDate || '']);
    visit(node.father, sosaFather(number), generation + 1);
    visit(node.mother, sosaMother(number), generation + 1);
  }
  visit(tree, 1, 0);
  const report = emptyReport(`Ahnentafel — ${nameOf(tree.person)}`);
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.table(['#', 'Generation', 'Line', 'Name', 'Born', 'Died'], rows.sort((a, b) => Number(a[0]) - Number(b[0]))));
  return report;
}

export async function buildAncestorCompletenessReport(recordName, generations = 8) {
  const records = await loadGenealogyMetricRecords();
  const root = records.personsById.get(recordName);
  if (!root) return emptyReport('Person not found');
  const metrics = computeAncestorCompleteness(recordName, records, { maxGenerations: generations });
  const report = emptyReport(`Ancestor Completeness — ${nameOf(personSummary(root))}`);
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(
    block.table(
      ['Generation', 'Theoretical', 'Known Paths', 'Unique Ancestors', 'Missing', 'Coverage', 'Implex', 'Birth Years'],
      metrics.generations.map((row) => [
        String(row.generation),
        String(row.theoretical),
        String(row.known),
        String(row.unique),
        String(row.missing),
        `${row.coverage}%`,
        `${row.implex}%`,
        row.minYear == null ? '' : `${row.minYear}-${row.maxYear}`,
      ])
    )
  );
  if (metrics.repeatedAncestors.length > 0) {
    report.blocks.push(block.title('Repeated Ancestors', 2));
    report.blocks.push(
      block.table(
        ['Ancestor', 'Paths'],
        metrics.repeatedAncestors.slice(0, 25).map((entry) => [
          nameOf(personSummary(records.personsById.get(entry.personId))),
          entry.paths.map((path) => `${path.sosa}: ${path.relation}`).join('; '),
        ])
      )
    );
  }
  return report;
}

export async function buildRegisterReport(recordName, generations = 4) {
  const tree = await buildDescendantTree(recordName, generations);
  if (!tree) return emptyReport('Person not found');
  const report = emptyReport(`Register Report — ${nameOf(tree.person)}`);
  report.blocks.push(block.title(report.title, 1));
  let index = 1;
  function visit(node, gen) {
    if (!node?.person || gen > generations) return;
    const number = index++;
    report.blocks.push(block.title(`${number}. ${nameOf(node.person)} ${spanAnnotated(node.person)}`.trim(), gen === 0 ? 2 : 3));
    const spouses = [];
    const children = [];
    for (const union of node.unions || []) {
      if (union.partner) spouses.push(nameOf(union.partner));
      for (const child of union.children || []) children.push(nameOf(child.person));
    }
    if (spouses.length) report.blocks.push(block.paragraph(`Spouse${spouses.length === 1 ? '' : 's'}: ${spouses.join('; ')}`));
    if (children.length) report.blocks.push(block.list(children.map((child, childIndex) => `${number}.${childIndex + 1} ${child}`)));
    for (const union of node.unions || []) for (const child of union.children || []) visit(child, gen + 1);
  }
  visit(tree, 0);
  return report;
}

export async function buildDescendancyReport(recordName, generations = 5, options = {}) {
  const tree = await buildDescendantTree(recordName, generations);
  if (!tree) return emptyReport('Person not found');
  const showDates = options.showDates !== false;
  const showPlaces = !!options.showPlaces;

  const birthPlaceByPerson = new Map();
  if (showPlaces) {
    const db = getAppDataClient().records;
    const [{ records: persons }, { records: places }, { records: events }] = await Promise.all([
      db.query('Person', { limit: 100000 }),
      db.query('Place', { limit: 100000 }),
      db.query('PersonEvent', { limit: 100000 }),
    ]);
    const lifePlace = lifePlaceFinder(events);
    const placeName = new Map(places.map((place) => [place.recordName, placeSummary(place)?.displayName || placeSummary(place)?.name || '']));
    for (const person of persons) {
      const ref = lifePlace(person, 'birthPlace');
      if (ref) birthPlaceByPerson.set(person.recordName, placeName.get(ref) || '');
    }
  }

  const rows = [];
  function visit(node, gen, parent = '') {
    if (!node?.person || gen > generations) return;
    const row = [String(gen + 1), nameOf(node.person)];
    if (showDates) row.push(node.person.birthDate || '', node.person.deathDate || '');
    if (showPlaces) row.push(birthPlaceByPerson.get(node.person.recordName) || '');
    row.push(parent);
    rows.push(row);
    for (const union of node.unions || []) {
      for (const child of union.children || []) visit(child, gen + 1, nameOf(node.person));
    }
  }
  visit(tree, 0);

  const columns = ['Generation', 'Name'];
  if (showDates) columns.push('Born', 'Died');
  if (showPlaces) columns.push('Birth Place');
  columns.push('Parent');

  const report = emptyReport(`Descendancy Report — ${nameOf(tree.person)}`);
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.table(columns, rows));
  return report;
}

/**
 * Find the first event of a given conclusion/event type within a person's
 * events, returning normalized event detail for the
 * narrative describers. The place is resolved to a display name.
 */
async function firstEventOfType(db, events, typeMatcher) {
  for (const event of events || []) {
    const label = eventTypeLabelOf(event);
    if (!typeMatcher.test(label)) continue;
    const place = await placeLabel(db, readRef(event.fields?.place) || readRef(event.fields?.assignedPlace));
    return {
      date: eventDate(event),
      place,
      description: eventDescription(event),
      agency: event.fields?.agency?.value || event.fields?.authority?.value || '',
      cause: event.fields?.cause?.value || '',
    };
  }
  return null;
}

export async function buildNarrativeReport(recordName, generations = 4, options = {}) {
  const ctx = await buildPersonContext(recordName);
  if (!ctx) return emptyReport('Person not found');
  const db = getAppDataClient().records;
  const report = emptyReport(`Narrative Report — ${nameOf(ctx.selfSummary)}`);
  report.blocks.push(block.title(report.title, 1));
  const self = ctx.selfSummary;
  const who = { name: nameOf(self), gender: self.gender };
  const facts = [];
  const dateSpan = [];

  // Say only what is recorded: no date and no place says nothing about a
  // birth, and nothing about a death unless the person is marked deceased.
  const birthEvent = await firstEventOfType(db, ctx.events, /^birth$/i);
  const deathEvent = await firstEventOfType(db, ctx.events, /death|deceased/i);
  const birthPlace = birthEvent?.place || '';
  const deathPlace = deathEvent?.place || '';
  const hasDied = self.deathDate || deathEvent || readField(await db.get(recordName), ['isDeceased'], false);

  const birth = describeBirth({ ...self, birthPlace });
  if (self.birthDate || birthPlace) report.blocks.push(block.sentence(birth, { id: 'born', ...who, date: self.birthDate, place: birthPlace }));
  if (self.birthDate) dateSpan.push(self.birthDate);

  // Christening / baptism.
  if (options.includeChristening) {
    const christening = await firstEventOfType(db, ctx.events, /christening|baptism/i);
    if (christening) {
      facts.push(christening.date);
      const where = christening.place ? ` in ${christening.place}` : '';
      const when = christening.date ? ` on ${christening.date}` : '';
      if (where || when) report.blocks.push(block.sentence(`${nameOf(self)} was christened${when}${where}.`, { id: 'christened', ...who, date: christening.date, place: christening.place }));
    }
  }

  for (const parentFamily of ctx.parents) {
    const parents = [parentFamily.man, parentFamily.woman].filter(Boolean).map(nameOf);
    if (parents.length) report.blocks.push(block.sentence(`${nameOf(self)} was a child of ${parents.join(' and ')}.`, { id: 'childOf', ...who, names: parents }));
  }

  // Siblings.
  if (options.includeSiblings) {
    const siblings = await getSiblings(recordName);
    if (siblings.length) {
      report.blocks.push(block.sentence(
        `${nameOf(self)} had ${siblings.length === 1 ? 'one sibling' : `${siblings.length} siblings`}: ${siblings.map(nameOf).join(', ')}.`,
        { id: 'siblings', ...who, names: siblings.map(nameOf) },
      ));
    }
  }

  // Education.
  if (options.includeEducation) {
    const education = await firstEventOfType(db, ctx.events, /education|graduation|degree/i);
    if (education) {
      facts.push(education.date);
      const detail = education.description ? ` (${education.description})` : '';
      const where = education.place ? ` in ${education.place}` : '';
      report.blocks.push(block.sentence(`${nameOf(self)} was educated${where}${detail}.`, { id: 'educated', ...who, place: education.place, detail: education.description }));
    }
  }

  // Residence — wires describeResidence.
  if (options.includeResidence) {
    const residence = await firstEventOfType(db, ctx.events, /residence/i);
    if (residence) {
      facts.push(residence.date);
      const sentence = describeResidence(self, residence.place, residence.date);
      if (sentence) report.blocks.push(block.sentence(sentence, { id: 'lived', ...who, date: residence.date, place: residence.place }));
    }
  }

  // Occupation — wires describeOccupation.
  if (options.includeOccupation) {
    const occupation = await firstEventOfType(db, ctx.events, /occupation/i);
    if (occupation) {
      facts.push(occupation.date);
      const sentence = describeOccupation(self, occupation.description, occupation.date);
      if (sentence) report.blocks.push(block.sentence(sentence, { id: 'worked', ...who, date: occupation.date, detail: occupation.description }));
    }
  }

  for (const family of ctx.families) {
    if (family.partner) {
      const marriageDate = family.familySummary?.marriageDate || '';
      if (marriageDate) dateSpan.push(marriageDate);
      report.blocks.push(block.sentence(
        describeMarriage(self, family.partner, marriageDate, ''),
        { id: 'married', ...who, partner: nameOf(family.partner), date: marriageDate },
      ));
    }
    if (family.children.length) report.blocks.push(block.sentence(
      `Their recorded children are ${family.children.map(nameOf).join(', ')}.`,
      { id: 'children', names: family.children.map(nameOf) },
    ));
  }

  // Burial.
  if (options.includeBurial) {
    const burial = await firstEventOfType(db, ctx.events, /burial|interment/i);
    if (burial) {
      facts.push(burial.date);
      const where = burial.place ? ` in ${burial.place}` : '';
      const when = burial.date ? ` on ${burial.date}` : '';
      if (where || when) report.blocks.push(block.sentence(`${nameOf(self)} was buried${when}${where}.`, { id: 'buried', ...who, date: burial.date, place: burial.place }));
    }
  }

  // Preserve extended event evidence even for event types that do not have a
  // dedicated narrative template.
  for (const event of ctx.events || []) {
    const label = eventTypeLabelOf(event);
    if (/death|deceased/i.test(label)) continue;
    const agency = event.fields?.agency?.value || event.fields?.authority?.value || '';
    const cause = event.fields?.cause?.value || '';
    const details = [
      agency ? `recorded by ${agency}` : '',
      cause ? `cause: ${cause}` : '',
    ].filter(Boolean);
    if (details.length) report.blocks.push(block.sentence(`${label}: ${details.join(' · ')}.`, { id: 'record', type: label, agency, cause }));
  }

  const death = describeDeath({ ...self, deathPlace });
  if (hasDied) report.blocks.push(block.sentence(death, {
    id: 'died', ...who, date: self.deathDate, place: deathPlace, birth: self.birthDate,
  }));
  if (deathEvent?.cause) report.blocks.push(block.sentence(`The recorded cause of death was ${deathEvent.cause}.`, { id: 'cause', cause: deathEvent.cause }));
  if (deathEvent?.agency) report.blocks.push(block.sentence(`The death was recorded by ${deathEvent.agency}.`, { id: 'deathAgency', agency: deathEvent.agency }));
  if (self.deathDate) dateSpan.push(self.deathDate);

  // World-history injection over the subject's life span.
  if (options.showWorldHistory) {
    const { minYear, maxYear } = yearSpanOfDates([...dateSpan, ...facts]);
    const events = worldEventsInRange(minYear, maxYear, { limit: 40 });
    if (events.length) {
      report.blocks.push(block.spacer(8));
      report.blocks.push(block.title('World History', 2));
      report.blocks.push(block.list(events.map(worldEventLine)));
    }
  }

  const descendants = await buildDescendantNarrative(recordName, generations);
  // A person without descendants would leave a heading with nothing under it.
  if (descendants.blocks.length > 2) report.blocks.push(...descendants.blocks.slice(1));

  if (options.appendCitations) {
    await appendCitationsSection(report, citationTargetsForContext(ctx));
  }
  return report;
}
