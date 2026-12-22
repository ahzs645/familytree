import { describe, expect, it } from 'vitest';
import { buildKinshipGraph, createKinshipFinder, describeKinship, routeNames } from './index.js';
import { treeTables } from './testTree.js';

const graphOf = (definition) => buildKinshipGraph(treeTables(definition));

const THREE_GENERATIONS = {
  people: {
    jad: 'm', jadda: 'f', father: 'm', mother: 'f', uncle: 'm', aunt: 'f', me: 'm', sister: 'f', half: 'm', second: 'f',
    cousin: 'f', wife: 'f', wifesFather: 'm', brotherInLaw: 'm',
  },
  families: [
    ['jad', 'jadda', ['father', 'uncle', 'aunt']],
    ['father', 'mother', ['me', 'sister']],
    ['father', 'second', ['half']],
    ['uncle', null, ['cousin']],
    ['me', 'wife', []],
    ['wifesFather', null, ['wife', 'brotherInLaw']],
  ],
};

describe('kinship routes', () => {
  it('describes each person relative to the reference person', () => {
    const graph = graphOf(THREE_GENERATIONS);
    const to = (id) => describeKinship(graph, 'me', id, 'ar');
    expect(to('sister')).toBe('أخت شقيقة');
    expect(to('half')).toBe('أخ لأب');
    expect(to('second')).toBe('زوجة الأب');
    expect(to('mother')).toBe('أم');
    expect(to('uncle')).toBe('عم');
    expect(to('cousin')).toBe('ابنة عم');
    expect(to('wifesFather')).toBe('حمو');
    expect(to('brotherInLaw')).toBe('أخو الزوجة');
    expect(to('me')).toBe('');
  });

  it('reports a wife who is also a cousin as both', () => {
    const graph = graphOf({
      people: { jad: 'm', a: 'm', b: 'm', me: 'm', wife: 'f' },
      families: [['jad', null, ['a', 'b']], ['a', null, ['me']], ['b', null, ['wife']], ['me', 'wife', []]],
    });
    expect(describeKinship(graph, 'me', 'wife', 'ar')).toBe('زوجة، ابنة عم');
    expect(describeKinship(graph, 'me', 'wife', 'en')).toBe('Wife, 1st Cousin');
  });

  it('returns every distinct closest route between double cousins', () => {
    const graph = graphOf({
      people: { p: 'm', q: 'm', p1: 'm', p2: 'm', q1: 'f', q2: 'f', me: 'm', cousin: 'm' },
      families: [['p', null, ['p1', 'p2']], ['q', null, ['q1', 'q2']], ['p1', 'q1', ['me']], ['p2', 'q2', ['cousin']]],
    });
    const routes = createKinshipFinder(graph, 'me').routesTo('cousin');
    expect(routes.map((route) => route.distance)).toEqual([4, 4]);
    expect(routeNames(routes, 'ar').sort()).toEqual(['ابن خالة', 'ابن عم']);
  });

  it('extends milk kinship to the right people only', () => {
    const graph = graphOf({
      people: { mum: 'f', nursed: 'm', sib: 'm', kid: 'f', nurse: 'f', nurseDad: 'm', nurseSon: 'm', other: 'f', otherMum: 'f' },
      families: [[null, 'mum', ['nursed', 'sib']], ['nursed', null, ['kid']], [null, 'nurse', ['nurseSon']], ['nurseDad', null, ['nurse']], [null, 'otherMum', ['other']]],
      milk: [['nursed', 'nurse'], ['other', 'nurse']],
    });
    const name = (from, to) => describeKinship(graph, from, to, 'ar');
    expect(name('nursed', 'nurse')).toBe('أم من الرضاعة');
    expect(name('nurse', 'nursed')).toBe('ابن من الرضاعة');
    expect(name('nursed', 'nurseSon')).toBe('أخ من الرضاعة');
    expect(name('nurseSon', 'nursed')).toBe('أخ من الرضاعة');
    expect(name('nursed', 'other')).toBe('أخت من الرضاعة');
    expect(name('kid', 'nurseSon')).toBe('عم من الرضاعة');
    expect(name('nursed', 'nurseDad')).toBe('جد من الرضاعة');
    // The nursed child's own brother gains no relatives from it.
    expect(name('sib', 'nurse')).toBe('');
  });

  it('keeps adoptive and step links out of the blood routes', () => {
    const graph = graphOf({
      people: { dad: 'm', stepdad: 'm', mum: 'f', kid: 'm', adopted: 'f' },
      families: [
        ['dad', 'mum', ['kid', { id: 'adopted', childRelationType: 'Adopted' }]],
        ['stepdad', 'mum', [{ id: 'kid', fatherRelationType: 'Step', motherRelationType: 'Natural' }]],
      ],
    });
    expect(describeKinship(graph, 'adopted', 'dad', 'ar')).toBe('أب بالتبني');
    expect(describeKinship(graph, 'kid', 'stepdad', 'ar')).toBe('زوج الأم');
    expect(graph.parents.get('adopted')).toBeUndefined();
    const routes = createKinshipFinder(graph, 'adopted').routesTo('kid');
    expect(routes.every((route) => route.kind === 'other')).toBe(true);
    expect(routeNames(routes, 'en')).toEqual(['Brother (adoptive)']);
  });

  it('leaves out private people and survives a loop in the data', () => {
    const graph = graphOf({
      people: { a: 'm', b: 'm', c: 'm' },
      families: [['a', null, ['b']], ['b', null, ['c']], ['c', null, ['a']]],
    });
    expect(describeKinship(graph, 'a', 'b', 'en')).toBeTruthy();
    const tables = treeTables(THREE_GENERATIONS);
    tables.persons.find((person) => person.recordName === 'uncle').fields.isPrivate = { value: true };
    expect(describeKinship(buildKinshipGraph(tables), 'me', 'cousin', 'en')).toBe('');
  });
});
