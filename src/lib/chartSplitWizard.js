import { comparePeopleByBirthThenName, loadFamilyGraph, personDisplayName, surnameOf } from './familyGraph.js';
import { collectDescendantIds } from './subtree.js';
import { compareStrings, formatInteger, getCurrentLocalization } from './i18n.js';
import { translate } from './translate.js';
import { newChartDocumentId, saveChartDocument } from './chartDocuments.js';

const text = (key, params) => translate(key, params, { localization: getCurrentLocalization() });

export const SPLIT_METHODS = ['generation', 'branch', 'lineage', 'surname', 'ancestor-descendant'];

/**
 * Who the wizard starts with: the person being worked on, else the tree's start
 * person, else the first in the list.
 */
export function defaultSplitPerson(persons, activeId, startId) {
  const known = (id) => (id && persons.some((person) => person.recordName === id) ? id : '');
  return known(activeId) || known(startId) || persons[0]?.recordName || '';
}

export async function previewChartSplit(options = {}) {
  const graph = await loadFamilyGraph();
  const rootId = options.rootPersonId;
  if (!rootId || !graph.getPerson(rootId)) return [];
  const maxGenerations = clampNumber(options.generations, 1, 12, 5);
  const method = options.method || 'generation';
  const nameOf = (id) => personDisplayName(graph.getPerson(id));
  const name = nameOf(rootId);

  if (method === 'branch') {
    return [
      makePreview('paternal', text('chartSplit.name.paternal', { name }), 'ancestor', rootId, maxGenerations, { branch: 'paternal' }),
      makePreview('maternal', text('chartSplit.name.maternal', { name }), 'ancestor', rootId, maxGenerations, { branch: 'maternal' }),
    ];
  }

  if (method === 'lineage') {
    const ids = await lineageBetween(options.startPersonId || rootId, options.endPersonId, graph);
    if (!ids.length) return [];
    const label = text('chartSplit.name.lineage', { from: nameOf(ids[0]), to: nameOf(ids.at(-1)) });
    return [makePreview('lineage', label, 'relationship', ids[0], ids.length, { secondId: ids.at(-1) })];
  }

  if (method === 'surname') {
    const wanted = new Set(String(options.surnames || '').split(/[,،]/).map(foldSurname).filter(Boolean));
    return surnameLines(graph, wanted).map(({ surname, headId, only }) => makePreview(
      `surname-${headId}`,
      text(only ? 'chartSplit.name.surname' : 'chartSplit.name.surnameLine', { name: surname, person: nameOf(headId) }),
      'descendant',
      headId,
      maxGenerations,
    ));
  }

  if (method === 'ancestor-descendant') {
    return [
      makePreview('ancestors', text('chartSplit.name.ancestors', { name }), 'ancestor', rootId, maxGenerations),
      makePreview('descendants', text('chartSplit.name.descendants', { name }), 'descendant', rootId, maxGenerations),
    ];
  }

  // The person is generation 1; a chart of generations 3–5 goes two further up
  // than the person it starts with. The last generation of one chart is the
  // first of the next, so a reader can follow somebody from chart to chart.
  const per = clampNumber(options.generationsPerChart, 2, 8, 3);
  const charts = [];
  let heads = [rootId];
  for (let first = 1; heads.length && (first === 1 || first < maxGenerations); first += per - 1) {
    const last = Math.min(maxGenerations, first + per - 1);
    const range = { from: formatInteger(first), to: formatInteger(last) };
    for (const id of heads) {
      const label = first === 1 ? text('chartSplit.name.generations', range) : text('chartSplit.name.generationsOf', { ...range, name: nameOf(id) });
      charts.push(makePreview(`gen-${first}-${id}`, label, 'ancestor', id, last - first));
    }
    heads = ancestorsAt(graph, heads, last - first).filter((id) => parentsOf(graph, id).length);
  }
  return charts;
}

const foldSurname = (name) => String(name || '').trim().toLowerCase();

const parentsOf = (graph, id) => graph.getParents(id)
  .flatMap(({ fatherId, motherId }) => [fatherId, motherId])
  .filter((parentId) => parentId && graph.getPerson(parentId));

/** The ancestors a number of generations above these people, each once. */
function ancestorsAt(graph, ids, steps) {
  let level = [...new Set(ids)];
  for (let step = 0; step < steps; step += 1) level = [...new Set(level.flatMap((id) => parentsOf(graph, id)))];
  return level;
}

/**
 * Each line of a surname, by its oldest known member. Somebody alone with a
 * surname, or whose children do not carry it, is no line.
 */
function surnameLines(graph, wanted) {
  const carries = (id, key) => foldSurname(surnameOf(graph.getPerson(id))) === key;
  const lines = [];
  for (const person of graph.persons) {
    const surname = surnameOf(person);
    const key = foldSurname(surname);
    const id = person.recordName;
    if (!key || (wanted.size && !wanted.has(key))) continue;
    if (parentsOf(graph, id).some((parentId) => carries(parentId, key))) continue;
    if (!graph.getChildren(id).some((childId) => carries(childId, key))) continue;
    lines.push({ surname, key, headId: id });
  }
  const count = new Map();
  for (const { key } of lines) count.set(key, (count.get(key) || 0) + 1);
  return lines
    .map((line) => ({ ...line, only: count.get(line.key) === 1 }))
    .sort((a, b) => compareStrings(a.surname, b.surname) || comparePeopleByBirthThenName(graph, a.headId, b.headId));
}

export async function createSplitChartDocuments(options = {}) {
  const previews = await previewChartSplit(options);
  const saved = [];
  for (const item of previews) {
    const name = splitChartName(options.namePrefix, item.name);
    saved.push(await saveChartDocument({
      id: newChartDocumentId(),
      name,
      chartType: item.chartType,
      rootId: item.rootPersonId,
      secondId: item.options.secondId,
      generations: item.generations,
      page: { title: name },
      builderConfig: {
        common: { generations: item.generations, privacyMode: 'public' },
        activeChart: item.chartType,
        ancestor: { compact: true, ...(item.options.branch ? { branch: item.options.branch } : {}) },
        descendant: { generations: item.generations },
      },
      metadata: {
        source: 'chart-split-wizard',
        splitMethod: options.method || 'generation',
      },
    }));
  }
  return saved;
}

export function splitChartName(prefix, name) {
  return prefix?.trim() ? text('chartSplit.name.withPrefix', { prefix: prefix.trim(), name }) : name;
}

function makePreview(id, name, chartType, rootPersonId, generations, options = {}) {
  return { id, name, chartType, rootPersonId, generations, options };
}

async function lineageBetween(startId, endId, graph) {
  if (!startId || !endId || startId === endId || !graph.getPerson(startId) || !graph.getPerson(endId)) return [];
  const descendantIds = new Set([startId, ...(await collectDescendantIds(startId, 30))]);
  if (!descendantIds.has(endId)) return [];
  const path = [];
  const found = walkDescendants(graph, startId, endId, path, new Set());
  return found ? path : [];
}

function walkDescendants(graph, currentId, targetId, path, visited) {
  if (!currentId || visited.has(currentId)) return false;
  visited.add(currentId);
  path.push(currentId);
  if (currentId === targetId) return true;
  for (const childId of graph.getChildren(currentId)) {
    if (walkDescendants(graph, childId, targetId, path, visited)) return true;
  }
  path.pop();
  return false;
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}
