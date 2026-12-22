/**
 * The lines of a tree drawn with upright cards: couples joined between their
 * cards, and one shared line from each couple down to all of its children.
 *
 * `nodes` maps an id to its card, { x, y, width, height }, x and y being the
 * card's top left corner. Returns SVG path data, one string per family.
 */
const LANE = 7;
const LANES = 4;
const UNDER = 8;

const centreX = (card) => card.x + card.width / 2;

export function familyLines(families, nodes) {
  const lines = [];
  const lanesByRow = new Map();
  for (const family of families || []) {
    const parents = (family.parents || []).map((id) => nodes.get(id)).filter(Boolean).sort((a, b) => a.x - b.x);
    const children = (family.children || []).map((id) => nodes.get(id)).filter(Boolean).sort((a, b) => a.x - b.x);
    if (!parents.length || (parents.length < 2 && !children.length)) continue;

    const path = [];
    const [left] = parents;
    const right = parents[parents.length - 1];
    let from = { x: centreX(left), y: left.y + left.height };
    const between = right !== left && [...nodes.values()].some((card) => (
      card.y === left.y && card.x > left.x && card.x < right.x && !parents.includes(card)
    ));
    if (between) {
      // Someone stands between them: join the couple underneath, so that the
      // line does not seem to belong to that person.
      const y = left.y + left.height + UNDER;
      path.push(`M${centreX(left)} ${left.y + left.height}V${y}H${centreX(right)}V${right.y + right.height}`);
      from = { x: (centreX(left) + centreX(right)) / 2, y };
    } else if (right !== left && right.y === left.y) {
      const y = left.y + left.height / 2;
      path.push(`M${left.x + left.width} ${y}H${right.x}`);
      from = { x: (left.x + left.width + right.x) / 2, y };
    }
    if (children.length) {
      const top = Math.min(...children.map((child) => child.y));
      const row = `${left.y}`;
      // Families side by side use different heights, so that two lines that
      // cross are not read as one.
      const lane = lanesByRow.get(row) || 0;
      lanesByRow.set(row, lane + 1);
      const floor = left.y + left.height;
      const middle = (floor + top) / 2 + ((lane % LANES) - (LANES - 1) / 2) * LANE;
      const y = Math.min(top - 6, Math.max(floor + 6, middle));
      const xs = [from.x, ...children.map(centreX)];
      path.push(`M${from.x} ${from.y}V${y}`);
      if (Math.max(...xs) - Math.min(...xs) > 0.5) path.push(`M${Math.min(...xs)} ${y}H${Math.max(...xs)}`);
      for (const child of children) path.push(`M${centreX(child)} ${y}V${child.y}`);
    }
    lines.push({ id: family.id, d: path.join('') });
  }
  return lines;
}

/** The extent of a set of cards, with room around it. */
export function cardBounds(cards, margin = 0) {
  if (!cards.length) return { minX: 0, minY: 0, maxX: 400, maxY: 300 };
  return {
    minX: Math.min(...cards.map((card) => card.x)) - margin,
    minY: Math.min(...cards.map((card) => card.y)) - margin,
    maxX: Math.max(...cards.map((card) => card.x + card.width)) + margin,
    maxY: Math.max(...cards.map((card) => card.y + card.height)) + margin,
  };
}
