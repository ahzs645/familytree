import { loadFamilyGraph, surnameOf, personDisplayName } from './familyGraph.js';
import { collectAncestorIds, collectDescendantIds } from './subtree.js';
import { formatInteger, getCurrentLocalization } from './i18n.js';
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
    return ids.length ? [makePreview('lineage', text('chartSplit.name.lineage', { from: nameOf(ids[0]), to: nameOf(ids.at(-1)) }), 'tree', ids[0], maxGenerations, { focusPersonIds: ids })] : [];
  }

  if (method === 'surname') {
    const surnames = new Set(String(options.surnames || '').split(/[,،]/).map((s) => s.trim().toLowerCase()).filter(Boolean));
    const groups = new Map();
    for (const person of graph.persons) {
      const surname = surnameOf(person);
      if (!surname) continue;
      if (surnames.size && !surnames.has(surname.toLowerCase())) continue;
      if (!groups.has(surname)) groups.set(surname, []);
      groups.get(surname).push(person.recordName);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([surname, ids]) => makePreview(`surname-${surname}`, text('chartSplit.name.surname', { name: surname }), 'tree', ids[0], maxGenerations, { focusPersonIds: ids }));
  }

  if (method === 'ancestor-descendant') {
    return [
      makePreview('ancestors', text('chartSplit.name.ancestors', { name }), 'ancestor', rootId, maxGenerations),
      makePreview('descendants', text('chartSplit.name.descendants', { name }), 'descendant', rootId, maxGenerations),
    ];
  }

  const chunks = [];
  const per = clampNumber(options.generationsPerChart, 1, 6, 3);
  for (let start = 0; start < maxGenerations; start += per) {
    const end = Math.min(maxGenerations, start + per - 1);
    chunks.push(makePreview(`gen-${start}-${end}`, text('chartSplit.name.generations', { from: formatInteger(start + 1), to: formatInteger(end + 1) }), start === 0 ? 'hourglass' : 'ancestor', rootId, end + 1, { generationRange: [start, end] }));
  }
  return chunks;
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
      generations: item.generations,
      page: { title: name },
      builderConfig: {
        common: { generations: item.generations, privacyMode: 'public' },
        activeChart: item.chartType,
        ancestor: { compact: true, ...(item.options?.branch ? { branch: item.options.branch } : {}) },
        splitWizard: item.options || {},
      },
      metadata: {
        source: 'chart-split-wizard',
        splitMethod: options.method || 'generation',
        focusPersonIds: item.options?.focusPersonIds || [],
        generationRange: item.options?.generationRange || null,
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
