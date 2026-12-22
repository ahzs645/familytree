import { describe, expect, it } from 'vitest';
import { norwegianKinshipName } from './norwegian.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const nb = (...steps) => norwegianKinshipName(toKinshipPath(path(...steps)));
const line = (step, n) => Array.from({ length: n }, () => step);

/** Every combination of direction and gender, up to `length` steps. */
function* allPaths(length, kinds = ['Um', 'Uf', 'Uu', 'Dm', 'Df', 'Du', 'Sm', 'Sf', 'Su']) {
  for (const kind of kinds) {
    yield [kind];
    if (length > 1) for (const rest of allPaths(length - 1, kinds)) yield [kind, ...rest];
  }
}

describe('Norwegian terms', () => {
  it.each([
    [['Um'], 'Far'], [['Uf'], 'Mor'], [['Uu'], 'Forelder'],
    [['Um', 'Um'], 'Farfar'], [['Um', 'Uf'], 'Farmor'], [['Uf', 'Um'], 'Morfar'], [['Uf', 'Uf'], 'Mormor'],
    [['Um', 'Um', 'Um'], 'Oldefar'], [['Uf', 'Um', 'Uf'], 'Oldemor'],
    [['Um', 'Um', 'Um', 'Um'], 'Tippoldefar'], [line('Uf', 5), 'Tipptippoldemor'], [line('Um', 8), '5× tippoldefar'],
    [['Dm'], 'Sønn'], [['Df'], 'Datter'], [['Du'], 'Barn'],
    [['Dm', 'Dm'], 'Sønnesønn'], [['Dm', 'Df'], 'Sønnedatter'], [['Df', 'Dm'], 'Dattersønn'], [['Df', 'Df'], 'Datterdatter'],
    [['Dm', 'Df', 'Dm'], 'Oldebarn'], [['Df', 'Dm', 'Dm', 'Df'], 'Tippoldebarn'],
  ])('direct line %j → %s', (steps, expected) => expect(nb(...steps)).toBe(expected));

  it.each([
    [['Um', 'Dm'], 'Bror'], [['Um', 'Df'], 'Søster'], [['Uf', 'Du'], 'Søsken'],
    [['Um', { at: 'Dm', siblingKind: 'full' }], 'Bror'],
    [['Um', { at: 'Dm', siblingKind: 'paternal' }], 'Halvbror'],
    [['Uf', { at: 'Df', siblingKind: 'maternal' }], 'Halvsøster'],
    [['Uf', { at: 'Du', siblingKind: 'maternal' }], 'Halvsøsken'],
  ])('siblings %j → %s', (steps, expected) => expect(nb(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm'], 'Onkel'], [['Uf', 'Uf', 'Df'], 'Tante'],
    [['Um', 'Um', 'Um', 'Dm'], 'Grandonkel'], [['Uf', 'Uf', 'Um', 'Df'], 'Grandtante'],
    [['Um', 'Um', 'Um', 'Um', 'Dm'], 'Oldefars bror'],
    [['Um', 'Dm', 'Dm'], 'Nevø'], [['Uf', 'Df', 'Df'], 'Niese'],
    [['Um', 'Dm', 'Df', 'Dm'], 'Grandnevø'], [['Um', 'Df', 'Dm', 'Df'], 'Grandniese'],
    [['Um', 'Df', 'Dm', 'Dm', 'Df'], 'Søsterens oldebarn'],
  ])('aunts, uncles, nieces and nephews %j → %s', (steps, expected) => expect(nb(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm', 'Dm'], 'Fetter'], [['Um', 'Um', 'Dm', 'Df'], 'Kusine'], [['Um', 'Um', 'Dm', 'Du'], 'Søskenbarn'],
    [['Um', 'Um', 'Dm', 'Dm', 'Df'], 'Fetterens datter'], [['Uf', 'Um', 'Dm', 'Df', 'Df', 'Dm'], 'Kusinens dattersønn'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'Fars fetter'], [['Uf', 'Uf', 'Um', 'Um', 'Dm', 'Df'], 'Mormors kusine'],
    [[...line('Um', 3), ...line('Dm', 3)], 'Tremenning'],
    [[...line('Um', 3), ...line('Dm', 4)], 'Tremenningens sønn'], [[...line('Uf', 4), ...line('Dm', 3)], 'Mors tremenning'],
    [[...line('Um', 4), ...line('Dm', 4)], 'Firmenning'],
    [[...line('Um', 12), ...line('Dm', 12)], '12-menning'],
  ])('cousins %j → %s', (steps, expected) => expect(nb(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Ektemann'], [['Sf'], 'Kone'], [['Su'], 'Ektefelle'],
    [['Sf', 'Um'], 'Svigerfar'], [['Sm', 'Uf'], 'Svigermor'], [['Sm', 'Uu'], 'Svigerforelder'],
    [['Df', 'Sm'], 'Svigersønn'], [['Dm', 'Sf'], 'Svigerdatter'], [['Dm', 'Su'], 'Svigerbarn'],
    [['Sf', 'Um', 'Dm'], 'Svoger'], [['Um', 'Dm', 'Sf'], 'Svigerinne'], [['Um', 'Du', 'Su'], 'Svoger/svigerinne'],
    [['Uf', 'Sm'], 'Stefar'], [['Um', 'Sf'], 'Stemor'], [['Um', 'Su'], 'Steforelder'],
    [['Sf', 'Dm'], 'Stesønn'], [['Sm', 'Df'], 'Stedatter'], [['Sm', 'Du'], 'Stebarn'],
    [['Um', 'Sf', 'Dm'], 'Stebror'], [['Um', 'Sf', 'Df'], 'Stesøster'], [['Um', 'Sf', 'Du'], 'Stesøsken'],
    [[{ at: 'Um', nature: 'step' }], 'Stefar'],
    [['Um', 'Um', 'Dm', 'Sf'], 'Onkelens kone'], [['Uf', 'Um', 'Df', 'Sm'], 'Tantens ektemann'],
    [['Sf', 'Um', 'Um'], 'Konens farfar'], [['Sm', 'Um', 'Dm', 'Sf'], 'Ektemannens brors kone'],
    [['Dm', 'Dm', 'Dm', 'Sf'], 'Oldebarnets kone'], [['Dm', 'Uf'], 'Sønnens mor'],
    [['Sm', 'Sf'], 'Medhustru'],
    [['Um', 'Dm', 'Sf', 'Um', 'Dm', 'Sf'], 'Inngiftet slektning'],
  ])('by marriage %j → %s', (steps, expected) => expect(nb(...steps)).toBe(expected));

  it.each([
    [[{ at: 'Uf', nature: 'adoptive' }], 'Adoptivmor'], [[{ at: 'Dm', nature: 'adoptive' }], 'Adoptivsønn'],
    [[{ at: 'Um', nature: 'foster' }], 'Fosterfar'], [[{ at: 'Um', nature: 'guardian' }], 'Far (vergemål)'],
    [[{ at: 'Uf', nature: 'adoptive' }, 'Uf'], 'Mormor (gjennom adopsjon)'],
    [['MUf'], 'Melkemor'], [['MUf', 'Dm'], 'Melkebror'], [['MUf', 'Um', 'Dm'], 'Onkel (melkeslektskap)'],
  ])('adoption, foster care and milk %j → %s', (steps, expected) => expect(nb(...steps)).toBe(expected));

  it.each([
    [['Uu', 'Um'], 'Bestefar'], [['Um', 'Uu'], 'Besteforelder'], [['Uu', 'Uu', 'Uu'], 'Oldeforelder'],
    [['Du', 'Df'], 'Barnebarn'], [['Dm', 'Du'], 'Barnebarn'],
    [['Uu', 'Um', 'Du'], 'Onkel/tante'], [['Uu', 'Uu', 'Uu', 'Du'], 'Grandonkel/grandtante'], [['Um', 'Du', 'Du'], 'Nevø/niese'],
    [['Uu', 'Uu', 'Uu', 'Du', 'Du'], 'Forelderens søskenbarn'], [['Su', 'Um', 'Um'], 'Ektefellens farfar'],
    [['Uu', 'Uu', 'Du', 'Su'], 'Onkelens/tantens ektefelle'],
  ])('unknown gender %j → %s', (steps, expected) => expect(nb(...steps)).toBe(expected));

  it('names the reference person and nothing for no path', () => {
    expect(nb()).toBe('Samme person');
    expect(norwegianKinshipName(toKinshipPath([]))).toBe('');
    expect(norwegianKinshipName({})).toBe('');
  });

  it('names every path of up to 5 steps', () => {
    for (const steps of allPaths(5)) {
      const name = nb(...steps);
      if (!name || /undefined|null/.test(name)) expect(`${steps} → ${name}`).toBe('a name');
    }
  });
});
