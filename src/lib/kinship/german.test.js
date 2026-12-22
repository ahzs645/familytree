import { describe, expect, it } from 'vitest';
import { germanKinshipName } from './german.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const de = (...steps) => germanKinshipName(toKinshipPath(path(...steps)));
const line = (step, n) => Array.from({ length: n }, () => step);

/** Every combination of direction and gender, up to `length` steps. */
function* allPaths(length, kinds = ['Um', 'Uf', 'Uu', 'Dm', 'Df', 'Du', 'Sm', 'Sf', 'Su']) {
  for (const kind of kinds) {
    yield [kind];
    if (length > 1) for (const rest of allPaths(length - 1, kinds)) yield [kind, ...rest];
  }
}

describe('German terms', () => {
  it.each([
    [['Um'], 'Vater'], [['Uf'], 'Mutter'], [['Uu'], 'Elternteil'],
    [['Uf', 'Um'], 'Großvater'], [['Um', 'Uf'], 'Großmutter'], [['Um', 'Uu'], 'Großelternteil'],
    [line('Um', 3), 'Urgroßvater'], [line('Uf', 4), 'Ururgroßmutter'], [line('Um', 5), '3× Ur-Großvater'],
    [['Dm'], 'Sohn'], [['Df'], 'Tochter'], [['Du'], 'Kind'],
    [['Df', 'Dm'], 'Enkel'], [['Dm', 'Df'], 'Enkelin'], [['Dm', 'Du'], 'Enkelkind'],
    [line('Dm', 3), 'Urenkel'], [line('Df', 4), 'Ururenkelin'], [line('Df', 5), '3× Ur-Enkelin'],
  ])('direct line %j → %s', (steps, expected) => expect(de(...steps)).toBe(expected));

  it.each([
    [['Um', 'Dm'], 'Bruder'], [['Um', 'Df'], 'Schwester'], [['Uf', 'Du'], 'Bruder/Schwester'],
    [['Um', { at: 'Dm', siblingKind: 'full' }], 'Bruder'],
    [['Um', { at: 'Dm', siblingKind: 'paternal' }], 'Halbbruder'],
    [['Uf', { at: 'Df', siblingKind: 'maternal' }], 'Halbschwester'],
    [['Uf', { at: 'Du', siblingKind: 'maternal' }], 'Halbbruder/Halbschwester'],
  ])('siblings %j → %s', (steps, expected) => expect(de(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm'], 'Onkel'], [['Uf', 'Uf', 'Df'], 'Tante'], [['Uf', 'Uf', 'Du'], 'Onkel/Tante'],
    [['Um', 'Um', 'Um', 'Dm'], 'Großonkel'], [['Um', 'Um', 'Um', 'Um', 'Df'], 'Urgroßtante'],
    [['Um', 'Um', 'Um', 'Du'], 'Großonkel/Großtante'],
    [[...line('Um', 6), 'Du'], '3× Ur-Großonkel/Ur-Großtante'],
    [['Um', 'Dm', 'Dm'], 'Neffe'], [['Um', 'Df', 'Df'], 'Nichte'], [['Um', 'Df', 'Du'], 'Neffe/Nichte'],
    [['Um', 'Dm', 'Dm', 'Df'], 'Großnichte'], [['Um', 'Dm', 'Dm', 'Dm', 'Dm'], 'Urgroßneffe'],
  ])('aunts, uncles, nieces and nephews %j → %s', (steps, expected) => expect(de(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm', 'Dm'], 'Cousin'], [['Um', 'Um', 'Dm', 'Df'], 'Cousine'], [['Um', 'Um', 'Dm', 'Du'], 'Cousin/Cousine'],
    [['Um', 'Um', 'Dm', 'Dm', 'Df'], 'Tochter des Cousins'], [['Um', 'Um', 'Dm', 'Df', 'Dm', 'Dm'], 'Enkel der Cousine'],
    [['Um', 'Um', 'Dm', 'Du', 'Dm'], 'Sohn des Cousins/der Cousine'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'Cousin des Vaters'], [['Uf', 'Uf', 'Um', 'Um', 'Dm', 'Df'], 'Cousine der Großmutter'],
    [['Uu', 'Um', 'Um', 'Dm', 'Dm'], 'Cousin des Elternteils'],
    [[...line('Um', 3), ...line('Dm', 3)], 'Cousin 2. Grades'],
    [[...line('Um', 3), ...line('Dm', 4)], 'Sohn des Cousins 2. Grades'],
    [[...line('Uf', 4), ...line('Df', 3)], 'Cousine 2. Grades der Mutter'],
    [[...line('Um', 7), ...line('Dm', 2)], 'Cousin des 3× Ur-Großvaters'],
  ])('cousins %j → %s', (steps, expected) => expect(de(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Ehemann'], [['Sf'], 'Ehefrau'], [['Su'], 'Ehepartner'],
    [['Sf', 'Um'], 'Schwiegervater'], [['Sm', 'Uf'], 'Schwiegermutter'], [['Sm', 'Uu'], 'Schwiegerelternteil'],
    [['Df', 'Sm'], 'Schwiegersohn'], [['Dm', 'Sf'], 'Schwiegertochter'], [['Dm', 'Su'], 'Schwiegerkind'],
    [['Sf', 'Um', 'Dm'], 'Schwager'], [['Um', 'Dm', 'Sf'], 'Schwägerin'], [['Um', 'Du', 'Su'], 'Schwager/Schwägerin'],
    [['Uf', 'Sm'], 'Stiefvater'], [['Um', 'Sf'], 'Stiefmutter'], [['Um', 'Su'], 'Stiefelternteil'],
    [[{ at: 'Um', nature: 'step' }], 'Stiefvater'],
    [['Sf', 'Dm'], 'Stiefsohn'], [['Sm', 'Df'], 'Stieftochter'], [['Sm', 'Du'], 'Stiefkind'],
    [['Uf', 'Sm', 'Dm'], 'Stiefbruder'], [['Um', 'Sf', 'Df'], 'Stiefschwester'], [['Um', 'Sf', 'Du'], 'Stiefbruder/Stiefschwester'],
    [['Sm', 'Sf'], 'Mitehefrau'],
  ])('by marriage %j → %s', (steps, expected) => expect(de(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm', 'Sf'], 'Ehefrau des Onkels'], [['Uf', 'Um', 'Df', 'Sm'], 'Ehemann der Tante'],
    [['Um', 'Um', 'Du', 'Su'], 'Ehepartner des Onkels/der Tante'],
    [['Um', 'Df', 'Dm', 'Sf'], 'Ehefrau des Neffen'], [['Dm', 'Df', 'Sm'], 'Ehemann der Enkelin'],
    [['Sm', 'Um', 'Um'], 'Großvater des Ehemannes'],
    [['Sf', 'Um', 'Dm', 'Sf'], 'Ehefrau des Bruders der Ehefrau'],
    [['Dm', 'Sf', 'Um'], 'Vater der Ehefrau des Sohnes'],
    [['Sf', 'Um', 'Dm', 'Sf', 'Um'], 'Angeheiratete Verwandtschaft'],
  ])('chains %j → %s', (steps, expected) => expect(de(...steps)).toBe(expected));

  it.each([
    [[{ at: 'Um', nature: 'adoptive' }], 'Adoptivvater'], [[{ at: 'Df', nature: 'adoptive' }], 'Adoptivtochter'],
    [[{ at: 'Uu', nature: 'adoptive' }], 'Adoptivelternteil'],
    [[{ at: 'Uf', nature: 'foster' }], 'Pflegemutter'], [[{ at: 'Du', nature: 'foster' }], 'Pflegekind'],
    [[{ at: 'Um', nature: 'adoptive' }, 'Um'], 'Großvater (durch Adoption)'],
    [[{ at: 'Um', nature: 'guardian' }], 'Vater (Vormundschaft)'],
    [[{ at: 'Dm', nature: 'other' }], 'Sohn (Verbindung unbestätigt)'],
    [['MUf'], 'Milchmutter'], [['MUf', 'MDm'], 'Milchbruder'], [['MUf', 'Du'], 'Milchbruder/Milchschwester'],
    [['MUf', 'Uf', 'Df'], 'Tante (Milchverwandtschaft)'],
    [['MUf', 'Sm'], 'Ehemann der Mutter (Milchverwandtschaft)'],
  ])('adoption, fostering and milk %j → %s', (steps, expected) => expect(de(...steps)).toBe(expected));

  it('names the person themselves, and nothing for no path', () => {
    expect(de()).toBe('Dieselbe Person');
    expect(germanKinshipName(null)).toBe('');
    expect(germanKinshipName({})).toBe('');
  });

  it('has a name for every path of up to five steps', () => {
    for (const steps of allPaths(5)) {
      const name = de(...steps);
      if (!name || /undefined|null|NaN/.test(name)) expect.fail(`${steps.join(' ')} → "${name}"`);
    }
  });
});
