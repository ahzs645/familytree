/**
 * Which boxes a pedigree needs. The full lattice has 2^n boxes in its last
 * generation whether anybody is known there or not; this keeps the recorded
 * people, plus an empty box where one parent of a couple is recorded and the
 * other is missing.
 */

/**
 * Does a chart of only fathers or only mothers leave out this parent on purpose?
 * Then there is no empty box for them: they may well be recorded. The rules
 * are those of `buildAncestorTree`; `gen` is the generation of the child.
 */
export function leavesOutParent(branch, gen, parent) {
  if (gen === 0 && String(branch).endsWith('-from-start')) return false;
  if (branch === 'paternal' || branch === 'paternal-from-start') return parent === 'mother';
  if (branch === 'maternal' || branch === 'maternal-from-start') return parent === 'father';
  return false;
}

/** Is slot `slot` of its generation worth drawing? Siblings in slots 2k and 2k+1 are a couple. */
export function visibleSlots(nodes) {
  const recorded = new Set(nodes.filter((node) => node.person).map((node) => `${node.gen}:${node.slot}`));
  return nodes.filter((node) => node.gen === 0
    || recorded.has(`${node.gen}:${node.slot}`)
    || recorded.has(`${node.gen}:${node.slot ^ 1}`));
}

const roomOf = (parents) => parents.reduce((sum, parent) => sum + (parent?.size || 0), 0);

/**
 * Measure and place the drawn part of the tree along one axis.
 *
 *   sizeOf(node)   room a person needs by themselves
 *   branch         see `leavesOutParent`
 *
 * Returns { items: [{ key, gen, slot, person, siblings, centre, parents }], size }
 * where `parents` are the items of the father and the mother, or null. One of
 * the two is null where `branch` leaves that parent out.
 */
export function placeAncestors(tree, generations, sizeOf, branch) {
  const items = [];

  function measure(node, gen) {
    const hasParents = gen + 1 < generations && (node?.father?.person || node?.mother?.person);
    const parents = hasParents
      ? ['father', 'mother'].map((parent) => (leavesOutParent(branch, gen, parent) ? null : measure(node[parent], gen + 1)))
      : null;
    const own = sizeOf(node || {});
    return { node, gen, parents, size: Math.max(own, parents ? roomOf(parents) : 0) };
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
      let next = start + (box.size - roomOf(box.parents)) / 2;
      item.parents = box.parents.map((parent, index) => {
        if (!parent) return null;
        const placed = place(parent, slot * 2 + index, next);
        next += parent.size;
        return placed;
      });
      // Between the parents, not in the middle of a lopsided branch.
      const centres = item.parents.filter(Boolean).map((parent) => parent.centre);
      item.centre = centres.reduce((sum, centre) => sum + centre, 0) / centres.length;
    }
    return item;
  }

  const root = measure(tree, 0);
  place(root, 0, 0);
  return { items, size: root.size, depth: Math.max(...items.map((item) => item.gen)) + 1 };
}
