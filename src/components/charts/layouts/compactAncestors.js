/**
 * Which boxes a pedigree needs. The full lattice has 2^n boxes in its last
 * generation whether anybody is known there or not; this keeps the recorded
 * people, plus an empty box where one parent of a couple is recorded and the
 * other is missing.
 */

/** Is slot `slot` of its generation worth drawing? Siblings in slots 2k and 2k+1 are a couple. */
export function visibleSlots(nodes) {
  const recorded = new Set(nodes.filter((node) => node.person).map((node) => `${node.gen}:${node.slot}`));
  return nodes.filter((node) => node.gen === 0
    || recorded.has(`${node.gen}:${node.slot}`)
    || recorded.has(`${node.gen}:${node.slot ^ 1}`));
}

/**
 * Measure and place the drawn part of the tree along one axis.
 *
 *   sizeOf(node, isLeaf)   room a person needs by themselves
 *
 * Returns { items: [{ key, gen, slot, person, siblings, centre, parents }], size }
 * where `parents` are the items of the father and the mother, or null.
 */
export function placeAncestors(tree, generations, sizeOf) {
  const items = [];

  function measure(node, gen) {
    const hasParents = gen + 1 < generations && (node?.father?.person || node?.mother?.person);
    const parents = hasParents ? [measure(node.father, gen + 1), measure(node.mother, gen + 1)] : null;
    const own = sizeOf(node || {});
    return { node, gen, parents, size: Math.max(own, parents ? parents[0].size + parents[1].size : 0) };
  }

  function place(box, slot, start) {
    const item = {
      key: `${box.gen}-${slot}`,
      gen: box.gen,
      slot,
      person: box.node?.person || null,
      siblings: box.node?.siblings || [],
      centre: start + box.size / 2,
      parents: null,
    };
    items.push(item);
    if (box.parents) {
      const used = box.parents[0].size + box.parents[1].size;
      const first = start + (box.size - used) / 2;
      item.parents = [
        place(box.parents[0], slot * 2, first),
        place(box.parents[1], slot * 2 + 1, first + box.parents[0].size),
      ];
      // Between the parents, not in the middle of a lopsided branch.
      item.centre = (item.parents[0].centre + item.parents[1].centre) / 2;
    }
    return item;
  }

  const root = measure(tree, 0);
  place(root, 0, 0);
  return { items, size: root.size, depth: Math.max(...items.map((item) => item.gen)) + 1 };
}
