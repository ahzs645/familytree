/**
 * Kinship coefficients.
 *
 *   φ(a, b)  coefficient of kinship — the chance that one gene drawn from each
 *            is a copy of the same ancestral gene. Full siblings: 1/4.
 *   F(x)     coefficient of inbreeding — φ of x's parents.
 *   r(a, b)  coefficient of relationship (Wright) — the share of genes two
 *            people have in common: 2φ / √((1 + Fa)(1 + Fb)). Full siblings: 1/2.
 *
 * φ is computed by the standard recursion rather than by adding up common
 * ancestors: siblings share their parents *and* every ancestor of those
 * parents, but the grandparents only count when there is a separate line to
 * them. The recursion gets that right, along with cousin marriage, by
 * construction. All values are lower bounds when ancestors are unrecorded.
 */

/**
 * Order the pedigree by generation and cut any loop in it. A person recorded
 * as their own ancestor is a data error; the link that closes the loop is
 * dropped so the rest of the tree still computes.
 *
 * @param {Map<string, { father: string|null, mother: string|null }>} parents
 */
export function createKinshipCalculator(parents) {
  const pedigree = new Map();
  const depth = new Map();
  const open = new Set();
  const loops = [];

  const settle = (id) => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    open.add(id);
    const own = parents.get(id);
    const kept = [];
    let deepest = -1;
    for (const parent of [own?.father, own?.mother]) {
      if (!parent) continue;
      if (open.has(parent)) { loops.push({ child: id, parent }); continue; }
      deepest = Math.max(deepest, settle(parent));
      kept.push(parent);
    }
    open.delete(id);
    pedigree.set(id, { list: kept, father: kept.includes(own?.father) ? own.father : null, mother: kept.includes(own?.mother) ? own.mother : null });
    depth.set(id, deepest + 1);
    return deepest + 1;
  };

  const memo = new Map();
  const remembered = (a, b) => memo.get(a)?.get(b);
  const remember = (a, b, value) => {
    if (!memo.has(a)) memo.set(a, new Map());
    memo.get(a).set(b, value);
    return value;
  };

  const kinship = (a, b) => {
    if (!a || !b) return 0;
    // Expand whichever person sits lower in the tree: they cannot be an
    // ancestor of the other, which is what makes the recursion valid.
    const [low, high] = settle(a) > settle(b) || (settle(a) === settle(b) && a < b) ? [a, b] : [b, a];
    const known = remembered(low, high);
    if (known !== undefined) return known;
    if (low === high) return remember(low, high, (1 + inbreeding(low)) / 2);
    let value = 0;
    for (const parent of pedigree.get(low).list) value += kinship(parent, high) / 2;
    return remember(low, high, value);
  };

  const inbreeding = (id) => {
    settle(id);
    const { father, mother } = pedigree.get(id);
    return father && mother ? kinship(father, mother) : 0;
  };

  const relationship = (a, b) => (
    (2 * kinship(a, b)) / Math.sqrt((1 + inbreeding(a)) * (1 + inbreeding(b)))
  );

  /** Every way up from a person, as lists of ids starting with themselves. */
  const lines = (rootId, maxGenerations, limit) => {
    const out = [];
    let truncated = false;
    const visit = (id, line, sides) => {
      if (out.length >= limit) { truncated = true; return; }
      out.push({ id, line, sides });
      const { father, mother } = pedigree.get(id);
      if (!father && !mother) return;
      if (line.length > maxGenerations) { truncated = true; return; }
      if (father) visit(father, [...line, father], `${sides}F`);
      if (mother) visit(mother, [...line, mother], `${sides}M`);
    };
    settle(rootId);
    visit(rootId, [rootId], '');
    return { out, truncated };
  };

  /**
   * The independent lines of descent behind a relationship: one entry per pair
   * of lines that meet at an ancestor and nowhere before. Their `kinship`
   * values add up to φ(a, b) unless `truncated`.
   */
  const contributions = (a, b, { maxGenerations = 12, limit = 4000 } = {}) => {
    const fromA = lines(a, maxGenerations, limit);
    const fromB = lines(b, maxGenerations, limit);
    const byAncestor = new Map();
    for (const entry of fromB.out) {
      if (!byAncestor.has(entry.id)) byAncestor.set(entry.id, []);
      byAncestor.get(entry.id).push(entry);
    }
    const entries = [];
    for (const up of fromA.out) {
      const others = byAncestor.get(up.id);
      if (!others) continue;
      const before = new Set(up.line.slice(0, -1));
      for (const other of others) {
        if (other.line.some((id, index) => index < other.line.length - 1 && before.has(id))) continue;
        const distanceA = up.line.length - 1;
        const distanceB = other.line.length - 1;
        const value = 0.5 ** (distanceA + distanceB + 1) * (1 + inbreeding(up.id));
        entries.push({
          ancestorId: up.id,
          distanceA,
          distanceB,
          pathA: up.sides,
          pathB: other.sides,
          relationship: value * 2,
          kinship: value,
        });
      }
    }
    entries.sort((x, y) => y.kinship - x.kinship || String(x.ancestorId).localeCompare(String(y.ancestorId)));
    return { entries, truncated: fromA.truncated || fromB.truncated };
  };

  return { kinship, inbreeding, relationship, contributions, loops };
}
