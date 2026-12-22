/**
 * Arrangement of the canvas view: every person of the family graph in a row for
 * their generation, father's side to the left and mother's side to the right,
 * with a box around the people who share a group.
 */
import { familyLines, cardBounds } from './treeLines.js';

export const CANVAS_CARD = { width: 190, height: 72 };
const COLUMN_GAP = 34;
const ROW_GAP = 72;
const MAX_GROUPS = 8;

export function buildCanvasLayout(graph) {
  const rows = new Map();
  for (const node of graph?.nodes || []) {
    const generation = Number.isFinite(node.generation) ? node.generation : 0;
    if (!rows.has(generation)) rows.set(generation, []);
    rows.get(generation).push(node);
  }
  const generations = [...rows.keys()].sort((a, b) => a - b);
  const cards = generations.flatMap((generation, rowIndex) => {
    const row = couplesTogether(rows.get(generation).sort(compareNodes), graph?.families);
    const start = -(row.length * (CANVAS_CARD.width + COLUMN_GAP) - COLUMN_GAP) / 2;
    return row.map((node, index) => ({
      id: node.id,
      person: node.person,
      node,
      generation,
      x: start + index * (CANVAS_CARD.width + COLUMN_GAP),
      y: rowIndex * (CANVAS_CARD.height + ROW_GAP),
      ...CANVAS_CARD,
    }));
  });
  const byId = new Map(cards.map((card) => [card.id, card]));
  const adopted = (family) => {
    const kinds = Object.values(family.childRelations || {}).map((relation) => relation?.kind);
    return kinds.length > 0 && kinds.every((kind) => kind === 'secondary');
  };
  const dashed = new Set((graph?.families || []).filter(adopted).map((family) => family.id));
  return {
    cards,
    lines: familyLines(graph?.families, byId).map((line) => ({ ...line, dashed: dashed.has(line.id) })),
    generations: generations.map((generation, index) => ({ generation, y: index * (CANVAS_CARD.height + ROW_GAP) })),
    groups: groupBoxes(cards),
    bounds: cardBounds(cards, 48),
  };
}

function side(node) {
  if (node.featured) return -2;
  if (node.branches?.includes('paternal')) return -1;
  return node.branches?.includes('maternal') ? 1 : 0;
}

function compareNodes(a, b) {
  return side(a) - side(b) || String(a.person?.fullName || '').localeCompare(String(b.person?.fullName || ''));
}

/** Partners next to each other, in the order the row already has. */
export function couplesTogether(row, families = []) {
  const byId = new Map(row.map((node) => [node.id, node]));
  const partners = new Map();
  for (const { parents = [] } of families || []) {
    for (const id of parents) partners.set(id, [...(partners.get(id) || []), ...parents.filter((other) => other !== id)]);
  }
  const placed = new Set();
  const place = (id) => {
    if (!byId.has(id) || placed.has(id)) return;
    placed.add(id);
    (partners.get(id) || []).forEach(place);
  };
  row.forEach((node) => place(node.id));
  return [...placed].map((id) => byId.get(id));
}

function groupBoxes(cards) {
  const groups = new Map();
  for (const card of cards) {
    for (const group of card.node.groups || []) {
      if (!group?.id || !group?.name) continue;
      if (!groups.has(group.id)) groups.set(group.id, { id: group.id, name: group.name, cards: [] });
      groups.get(group.id).cards.push(card);
    }
  }
  return [...groups.values()].filter((group) => group.cards.length > 1).slice(0, MAX_GROUPS).map(({ id, name, cards: members }) => {
    const box = cardBounds(members, 14);
    return { id, name, x: box.minX, y: box.minY - 12, width: box.maxX - box.minX, height: box.maxY - box.minY + 12 };
  });
}
