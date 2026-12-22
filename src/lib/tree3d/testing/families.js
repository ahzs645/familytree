/**
 * Invented families for the tests of the 3D tree. `family(father, mother,
 * children)` with single words; a leading '+' marks a woman.
 */
export function makeGraph(rootId, list, extra = {}) {
  const nodes = new Map();
  const add = (word) => {
    if (!word) return null;
    const id = word.replace('+', '');
    if (!nodes.has(id)) {
      nodes.set(id, { id, person: { recordName: id, fullName: `${id[0].toUpperCase()}${id.slice(1)} Example`, gender: word.startsWith('+') ? 1 : 0, ...extra[id] }, roles: [], more: {} });
    }
    if (word.startsWith('+')) nodes.get(id).person.gender = 1;
    return id;
  };
  const families = list.map(([father, mother, children], index) => ({
    id: `f${index}`, parents: [father, mother].map(add).filter(Boolean), children: children.map(add),
  }));
  add(rootId);
  return { rootId, nodes: [...nodes.values()], families };
}

const many = (word, count) => Array.from({ length: count }, (_, index) => `${index % 2 ? '+' : ''}${word}${index}`);

export const FAMILIES = {
  alone: makeGraph('ada', []),
  couple: makeGraph('ada', [['ben', '+ada', []]]),
  oneParent: makeGraph('ada', [['ben', null, ['+ada']], [null, '+ada', ['cleo', 'dan']]]),
  manyChildren: makeGraph('ben', [['ben', '+ada', many('kid', 11)], ['kid0', '+wife', many('grand', 4)], ['kid4', '+wifey', ['g9']]]),
  severalPartners: makeGraph('ben', [
    ['ben', '+ada', ['a1', '+a2']], ['ben', '+bea', ['b1', '+b2', 'b3']], ['ben', '+cam', ['c1']], ['ben', '+dot', ['d1', 'd2']],
    ['dad', '+mum', ['ben', 'bro', '+sis']],
  ]),
  halfSiblings: makeGraph('ben', [
    ['dad', '+mum', ['ben', '+sis']], ['dad', '+step', ['half1', 'half2']], ['other', '+mum', ['half3']],
    ['opa', '+oma', ['dad', 'uncle']], ['opa2', '+oma2', ['+mum', '+aunt']], ['opa', '+second', ['late']],
    ['ben', '+ada', ['kid']],
  ]),
  /** Two brothers' children marry: their grandparents are the same people. */
  cousinsMarry: makeGraph('ben', [
    ['dad', '+mum', ['ben', '+sis']], ['opa', '+oma', ['dad', 'dada']], ['opa2', '+oma2', ['+mum']],
    ['old', '+olda', ['opa', 'opa2', '+opa3']], ['ben', '+ada', ['kid']], ['dada', '+wed', ['+ada']],
  ]),
  /** An uncle marries his niece, so the partners belong to two generations. */
  uncleAndNiece: makeGraph('kid', [
    ['uncle', '+niece', ['kid', '+kid2']], ['opa', '+oma', ['uncle', 'father']], ['father', '+mother', ['+niece', 'nephew']],
  ]),
  deep: makeGraph('p0', Array.from({ length: 6 }, (_, level) => (
    Array.from({ length: 2 ** level }, (__, index) => {
      const child = level === 0 ? 'p0' : `${index % 2 ? '+' : ''}p${2 ** level - 1 + index}`;
      const base = 2 ** (level + 1) - 1 + index * 2;
      return [`p${base}`, `+p${base + 1}`, [child, ...(index % 3 === 0 ? [`sib${level}x${index}`] : [])]];
    }))).flat()),
  /** Partner's parents and the family of an uncle were opened in place. */
  opened: makeGraph('ben', [
    ['dad', '+mum', ['ben', 'bro']], ['opa', '+oma', ['dad', 'uncle']], ['uncle', '+auntie', ['cousin1', '+cousin2']],
    ['ben', '+ada', ['kid1', '+kid2']], ['hisdad', '+hermum', ['+ada', 'brother']], ['bro', '+lia', ['nephew']], ['kid1', '+eve', ['tiny']],
  ]),
};

/** A wide, deep tree of about `count` people for the size limits. */
export function bigGraph(count = 830) {
  const list = [];
  let total = 1;
  const grow = (id, depth) => {
    if (total >= count || depth > 6) return;
    const kids = Array.from({ length: 4 }, (_, index) => `${index % 2 ? '+' : ''}${id}${index}`);
    list.push([id, `+w${id}`, kids]);
    total += 5;
    kids.forEach((kid) => { if (!kid.startsWith('+')) grow(kid, depth + 1); });
    if (depth < 5) kids.forEach((kid) => { if (kid.startsWith('+')) { list.push([`h${kid.slice(1)}`, kid, [`${kid.slice(1)}k`, `+${kid.slice(1)}l`]]); total += 3; } });
  };
  grow('r', 0);
  return makeGraph('r', list);
}
