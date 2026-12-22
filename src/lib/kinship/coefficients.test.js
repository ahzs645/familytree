import { describe, expect, it } from 'vitest';
import { buildKinshipGraph, createKinshipCalculator } from './index.js';
import { treeTables } from './testTree.js';

const calculator = (definition) => createKinshipCalculator(buildKinshipGraph(treeTables(definition)).parents);

const FAMILY = {
  people: { gp: 'm', gm: 'f', op: 'm', om: 'f', dad: 'm', mum: 'f', uncle: 'm', a: 'm', b: 'f', half: 'm', w2: 'f', cousin: 'f' },
  families: [
    ['gp', 'gm', ['dad', 'uncle']],
    ['op', 'om', ['mum']],
    ['dad', 'mum', ['a', 'b']],
    ['dad', 'w2', ['half']],
    ['uncle', null, ['cousin']],
  ],
};

describe('kinship coefficients', () => {
  it('does not count grandparents again for siblings', () => {
    const calc = calculator(FAMILY);
    expect(calc.kinship('a', 'b')).toBe(0.25);
    expect(calc.relationship('a', 'b')).toBe(0.5);
  });

  it('gives the textbook values for close relatives', () => {
    const calc = calculator(FAMILY);
    expect(calc.kinship('a', 'a')).toBe(0.5);
    expect(calc.relationship('a', 'dad')).toBe(0.5);
    expect(calc.relationship('a', 'half')).toBe(0.25);
    expect(calc.relationship('a', 'uncle')).toBe(0.25);
    expect(calc.relationship('a', 'cousin')).toBe(0.125);
    expect(calc.relationship('a', 'w2')).toBe(0);
  });

  it('accounts for cousin marriage among the ancestors', () => {
    // Two brothers' children marry; their children are siblings with F = 1/16.
    const calc = calculator({
      people: { g: 'm', h: 'f', x: 'm', y: 'm', c1: 'm', c2: 'f', kid: 'm', kid2: 'f' },
      families: [['g', 'h', ['x', 'y']], ['x', null, ['c1']], ['y', null, ['c2']], ['c1', 'c2', ['kid', 'kid2']]],
    });
    expect(calc.inbreeding('kid')).toBe(1 / 16);
    expect(calc.kinship('kid', 'kid')).toBe((1 + 1 / 16) / 2);
    // ½·½(φ(c1,c1) + 2φ(c1,c2) + φ(c2,c2)) = ¼(½ + ⅛ + ½)
    expect(calc.kinship('kid', 'kid2')).toBe(9 / 32);
    expect(calc.relationship('kid', 'kid2')).toBeCloseTo((2 * 9 / 32) / (1 + 1 / 16), 12);
  });

  it('lists independent lines that add up to the coefficient', () => {
    const calc = calculator(FAMILY);
    const { entries, truncated } = calc.contributions('a', 'b');
    expect(truncated).toBe(false);
    expect(entries.map((entry) => entry.ancestorId).sort()).toEqual(['dad', 'mum']);
    expect(entries.reduce((sum, entry) => sum + entry.kinship, 0)).toBe(calc.kinship('a', 'b'));
  });

  it('ends when someone is recorded as their own ancestor', () => {
    const calc = calculator({
      people: { a: 'm', b: 'm', c: 'm', d: 'f' },
      families: [['a', null, ['b']], ['b', null, ['c', 'd']], ['c', null, ['a']]],
    });
    expect(calc.relationship('c', 'd')).toBeGreaterThan(0);
    expect(calc.relationship('c', 'd')).toBeLessThanOrEqual(1);
    expect(calc.loops).toHaveLength(1);
    expect(calc.contributions('c', 'd').entries.length).toBeGreaterThan(0);
  });
});
