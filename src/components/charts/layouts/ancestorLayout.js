/**
 * Pure layout function for the Ancestor chart.
 * Given a nested ancestor tree, produces { nodes[], links[], width, height }.
 *
 * `options.compact` leaves out the empty part of the lattice. Charts saved
 * before it existed are drawn without it, so that what was placed on them
 * still lines up.
 */
import { placeAncestors } from './compactAncestors.js';

const COL_GAP = 40;
const ROW_HEIGHT = 70;

export function layoutAncestors(tree, generations, theme, options = {}) {
  if (options.compact) return layoutCompact(tree, generations, theme, options);
  const slotsAtBottom = Math.pow(2, generations - 1);
  const totalHeight = slotsAtBottom * ROW_HEIGHT;
  const colWidth = theme.nodeWidth + COL_GAP;
  const totalWidth = generations * colWidth;
  const nodes = [];
  const links = [];

  function place(node, gen, slotStart, slotSize) {
    const x = gen * colWidth;
    const y = (slotStart + slotSize / 2) * ROW_HEIGHT - theme.nodeHeight / 2;
    const id = `${gen}-${slotStart}`;
    nodes.push({ id, x, y, person: node?.person || null, placeholder: !node?.person });
    const siblingScale = Number.isFinite(options.siblingScale) ? options.siblingScale : 0.5;
    (node?.siblings || []).forEach((sibling, index) => nodes.push({
      id: `${id}-sibling-${sibling.recordName || index}`,
      x,
      y: y + theme.nodeHeight + 6 + index * (theme.nodeHeight * siblingScale + 6),
      person: sibling,
      placeholder: false,
      collateral: true,
      scale: siblingScale,
    }));
    if (gen + 1 >= generations) return { id, x, y };

    const half = slotSize / 2;
    const father = place(node?.father || null, gen + 1, slotStart, half);
    const mother = place(node?.mother || null, gen + 1, slotStart + half, half);

    links.push({
      from: { x: x + theme.nodeWidth, y: y + theme.nodeHeight / 2 },
      toFather: { x: father.x, y: father.y + theme.nodeHeight / 2 },
      toMother: { x: mother.x, y: mother.y + theme.nodeHeight / 2 },
    });
    return { id, x, y };
  }

  place(tree, 0, 0, slotsAtBottom);
  return { nodes, links, width: totalWidth, height: totalHeight };
}

function layoutCompact(tree, generations, theme, options) {
  const siblingScale = Number.isFinite(options.siblingScale) ? options.siblingScale : 0.5;
  const siblingStep = theme.nodeHeight * siblingScale + 6;
  const colWidth = theme.nodeWidth + COL_GAP;
  const { items, size, depth } = placeAncestors(tree, generations, (node) => (
    // Siblings hang under a person, so the same room is kept above.
    ROW_HEIGHT + 2 * (node.siblings?.length || 0) * siblingStep
  ), options.branch);
  const nodes = [];
  const links = [];
  for (const { key, gen, slot, person, siblings, centre, parents } of items) {
    const x = gen * colWidth;
    const y = centre - theme.nodeHeight / 2;
    nodes.push({ id: key, x, y, person, placeholder: !person });
    siblings.forEach((sibling, index) => nodes.push({
      id: `${key}-sibling-${sibling.recordName || index}`,
      x,
      y: y + theme.nodeHeight + 6 + index * siblingStep,
      person: sibling,
      placeholder: false,
      collateral: true,
      scale: siblingScale,
    }));
    if (!parents) continue;
    // With one parent left out, both ends of the line are at the other.
    const [father, mother] = [parents[0] || parents[1], parents[1] || parents[0]];
    links.push({
      id: `${gen}-${slot}`,
      from: { x: x + theme.nodeWidth, y: centre },
      toFather: { x: x + colWidth, y: father.centre },
      toMother: { x: x + colWidth, y: mother.centre },
    });
  }
  return { nodes, links, width: depth * colWidth - COL_GAP, height: size };
}
