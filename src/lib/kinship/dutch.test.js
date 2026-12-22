import { describe, expect, it } from 'vitest';
import { dutchKinshipName } from './dutch.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const nl = (...steps) => dutchKinshipName(toKinshipPath(path(...steps)));
const line = (step, n) => Array.from({ length: n }, () => step);

/** Every combination of direction and gender, up to `length` steps. */
function* allPaths(length, kinds = ['Um', 'Uf', 'Uu', 'Dm', 'Df', 'Du', 'Sm', 'Sf', 'Su']) {
  for (const kind of kinds) {
    yield [kind];
    if (length > 1) for (const rest of allPaths(length - 1, kinds)) yield [kind, ...rest];
  }
}

describe('Dutch terms', () => {
  it.each([
    [['Um'], 'Vader'], [['Uf'], 'Moeder'], [['Uu'], 'Ouder'],
    [['Uf', 'Um'], 'Grootvader'], [['Um', 'Uf'], 'Grootmoeder'], [['Um', 'Uu'], 'Grootouder'],
    [line('Um', 3), 'Overgrootvader'], [line('Uf', 4), 'Betovergrootmoeder'], [line('Um', 5), 'Oudvader'],
    [line('Um', 6), 'Oudgrootvader'], [line('Uf', 9), 'Stammoeder'], [line('Uu', 17), 'Voorouder (17 generaties terug)'],
    [['Dm'], 'Zoon'], [['Df'], 'Dochter'], [['Du'], 'Kind'],
    [['Df', 'Dm'], 'Kleinzoon'], [['Dm', 'Df'], 'Kleindochter'], [['Dm', 'Du'], 'Kleinkind'],
    [line('Dm', 3), 'Achterkleinzoon'], [line('Df', 4), 'Betachterkleindochter'], [line('Df', 5), 'Nakomeling (5 generaties later)'],
  ])('direct line %j → %s', (steps, expected) => expect(nl(...steps)).toBe(expected));

  it.each([
    [['Um', 'Dm'], 'Broer'], [['Um', 'Df'], 'Zus'], [['Uf', 'Du'], 'Broer/zus'],
    [['Um', { at: 'Dm', siblingKind: 'full' }], 'Broer'],
    [['Um', { at: 'Dm', siblingKind: 'paternal' }], 'Halfbroer'],
    [['Uf', { at: 'Df', siblingKind: 'maternal' }], 'Halfzus'],
    [['Uf', { at: 'Du', siblingKind: 'maternal' }], 'Halfbroer/halfzus'],
  ])('siblings %j → %s', (steps, expected) => expect(nl(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm'], 'Oom'], [['Uf', 'Uf', 'Df'], 'Tante'], [['Uf', 'Uf', 'Du'], 'Oom/tante'],
    [['Um', 'Um', 'Um', 'Dm'], 'Oudoom'], [['Um', 'Um', 'Um', 'Um', 'Df'], 'Overoudtante'],
    [['Um', 'Um', 'Um', 'Du'], 'Oudoom/oudtante'],
    [[...line('Um', 6), 'Du'], 'Broer/zus van oudvader'],
    [['Um', 'Dm', 'Dm'], 'Neef (zoon van broer)'], [['Um', 'Df', 'Df'], 'Nicht (dochter van zus)'], [['Um', 'Df', 'Du'], 'Neef/nicht (kind van zus)'],
    [['Um', 'Dm', 'Dm', 'Df'], 'Kleindochter van broer'], [['Um', 'Dm', 'Dm', 'Dm', 'Dm'], 'Achterkleinzoon van broer'],
  ])('aunts, uncles, nieces and nephews %j → %s', (steps, expected) => expect(nl(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm', 'Dm'], 'Volle neef'], [['Um', 'Um', 'Dm', 'Df'], 'Volle nicht'], [['Um', 'Um', 'Dm', 'Du'], 'Volle neef/nicht'],
    [['Um', 'Um', 'Dm', 'Dm', 'Df'], 'Dochter van volle neef'], [['Um', 'Um', 'Dm', 'Df', 'Dm', 'Dm'], 'Kleinzoon van volle nicht'],
    [['Um', 'Um', 'Dm', 'Du', 'Dm'], 'Zoon van volle neef/nicht'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'Volle neef van vader'], [['Uf', 'Uf', 'Um', 'Um', 'Dm', 'Df'], 'Volle nicht van grootmoeder'],
    [['Uu', 'Um', 'Um', 'Dm', 'Dm'], 'Volle neef van ouder'],
    [[...line('Um', 3), ...line('Dm', 3)], 'Achterneef'],
    [[...line('Um', 3), ...line('Dm', 4)], 'Zoon van achterneef'],
    [[...line('Uf', 4), ...line('Df', 3)], 'Achternicht van moeder'],
    [[...line('Um', 4), ...line('Dm', 4)], 'Achterachterneef'], [[...line('Um', 5), ...line('Df', 5)], '3× achternicht'],
    [[...line('Um', 7), ...line('Dm', 2)], 'Volle neef van oudvader'],
  ])('cousins %j → %s', (steps, expected) => expect(nl(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Echtgenoot'], [['Sf'], 'Echtgenote'], [['Su'], 'Echtgenoot/echtgenote'],
    [['Sf', 'Um'], 'Schoonvader'], [['Sm', 'Uf'], 'Schoonmoeder'], [['Sm', 'Uu'], 'Schoonouder'],
    [['Df', 'Sm'], 'Schoonzoon'], [['Dm', 'Sf'], 'Schoondochter'], [['Dm', 'Su'], 'Schoonkind'],
    [['Sf', 'Um', 'Dm'], 'Zwager'], [['Um', 'Dm', 'Sf'], 'Schoonzus'], [['Um', 'Du', 'Su'], 'Zwager/schoonzus'],
    [['Uf', 'Sm'], 'Stiefvader'], [['Um', 'Sf'], 'Stiefmoeder'], [['Um', 'Su'], 'Stiefouder'],
    [[{ at: 'Um', nature: 'step' }], 'Stiefvader'],
    [['Sf', 'Dm'], 'Stiefzoon'], [['Sm', 'Df'], 'Stiefdochter'], [['Sm', 'Du'], 'Stiefkind'],
    [['Uf', 'Sm', 'Dm'], 'Stiefbroer'], [['Um', 'Sf', 'Df'], 'Stiefzus'], [['Um', 'Sf', 'Du'], 'Stiefbroer/stiefzus'],
    [['Sm', 'Sf'], 'Mede-echtgenote'],
  ])('by marriage %j → %s', (steps, expected) => expect(nl(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm', 'Sf'], 'Echtgenote van oom'], [['Uf', 'Um', 'Df', 'Sm'], 'Echtgenoot van tante'],
    [['Um', 'Um', 'Du', 'Su'], 'Echtgenoot/echtgenote van oom/tante'],
    [['Um', 'Df', 'Dm', 'Sf'], 'Echtgenote van neef (zoon van zus)'], [['Dm', 'Df', 'Sm'], 'Echtgenoot van kleindochter'],
    [['Sm', 'Um', 'Um'], 'Grootvader van echtgenoot'],
    [['Sf', 'Um', 'Dm', 'Sf'], 'Echtgenote van broer van echtgenote'],
    [['Dm', 'Sf', 'Um'], 'Vader van echtgenote van zoon'],
    [['Sf', 'Um', 'Dm', 'Sf', 'Um'], 'Aangetrouwd familielid'],
  ])('chains %j → %s', (steps, expected) => expect(nl(...steps)).toBe(expected));

  it.each([
    [[{ at: 'Um', nature: 'adoptive' }], 'Adoptievader'], [[{ at: 'Df', nature: 'adoptive' }], 'Adoptiedochter'],
    [[{ at: 'Uu', nature: 'adoptive' }], 'Adoptieouder'],
    [[{ at: 'Uf', nature: 'foster' }], 'Pleegmoeder'], [[{ at: 'Du', nature: 'foster' }], 'Pleegkind'],
    [[{ at: 'Um', nature: 'adoptive' }, 'Um'], 'Grootvader (via adoptie)'],
    [[{ at: 'Um', nature: 'guardian' }], 'Vader (voogdij)'],
    [[{ at: 'Dm', nature: 'other' }], 'Zoon (verband niet bevestigd)'],
    [['MUf'], 'Melkmoeder'], [['MUf', 'MDm'], 'Melkbroer'], [['MUf', 'Du'], 'Melkbroer/melkzus'],
    [['MUf', 'Uf', 'Df'], 'Tante (melkverwantschap)'],
    [['MUf', 'Sm'], 'Echtgenoot van moeder (melkverwantschap)'],
  ])('adoption, fostering and milk %j → %s', (steps, expected) => expect(nl(...steps)).toBe(expected));

  it('names the person themselves, and nothing for no path', () => {
    expect(nl()).toBe('Dezelfde persoon');
    expect(dutchKinshipName(null)).toBe('');
    expect(dutchKinshipName({})).toBe('');
  });

  it('has a name for every path of up to five steps', () => {
    for (const steps of allPaths(5)) {
      const name = nl(...steps);
      if (!name || /undefined|null|NaN/.test(name)) expect.fail(`${steps.join(' ')} → "${name}"`);
    }
  });
});
