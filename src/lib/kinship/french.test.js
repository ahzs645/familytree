import { describe, expect, it } from 'vitest';
import { frenchKinshipName } from './french.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const fr = (...steps) => frenchKinshipName(toKinshipPath(path(...steps)));

/** Every path of up to `length` steps through the given steps. */
function* allPaths(length, choices, prefix = []) {
  if (prefix.length) yield prefix;
  if (prefix.length === length) return;
  for (const step of choices) yield* allPaths(length, choices, [...prefix, step]);
}

describe('French kinship names', () => {
  it.each([
    [['Um'], 'Père'], [['Uf'], 'Mère'], [['Um', 'Um'], 'Grand-père'], [['Um', 'Uf'], 'Grand-mère'],
    [['Um', 'Um', 'Um'], 'Arrière-grand-père'], [['Um', 'Um', 'Um', 'Uf'], 'Arrière-arrière-grand-mère'],
    [['Um', 'Um', 'Um', 'Um', 'Um'], '3× arrière-grand-père'],
    [['Dm'], 'Fils'], [['Df'], 'Fille'], [['Dm', 'Dm'], 'Petit-fils'], [['Dm', 'Df'], 'Petite-fille'],
    [['Dm', 'Dm', 'Df'], 'Arrière-petite-fille'], [['Dm', 'Dm', 'Dm', 'Dm'], 'Arrière-arrière-petit-fils'],
    [['Um', 'Dm'], 'Frère'], [['Um', 'Df'], 'Sœur'],
  ])('direct line and siblings %j → %s', (steps, expected) => expect(fr(...steps)).toBe(expected));

  it('marks half siblings', () => {
    expect(fr('Um', { at: 'Dm', siblingKind: 'full' })).toBe('Frère');
    expect(fr('Um', { at: 'Dm', siblingKind: 'paternal' })).toBe('Demi-frère (côté paternel)');
    expect(fr('Uf', { at: 'Df', siblingKind: 'maternal' })).toBe('Demi-sœur (côté maternel)');
    expect(fr('Uf', { at: 'Du', siblingKind: 'maternal' })).toBe('Demi-frère ou demi-sœur (côté maternel)');
  });

  it.each([
    [['Um', 'Um', 'Dm'], 'Oncle'], [['Uf', 'Um', 'Df'], 'Tante'], [['Um', 'Um', 'Um', 'Dm'], 'Grand-oncle'],
    [['Um', 'Um', 'Um', 'Df'], 'Grand-tante'], [['Um', 'Um', 'Um', 'Um', 'Dm'], 'Arrière-grand-oncle'],
    [['Um', 'Dm', 'Dm'], 'Neveu'], [['Um', 'Df', 'Df'], 'Nièce'], [['Um', 'Dm', 'Dm', 'Dm'], 'Petit-neveu'],
    [['Um', 'Dm', 'Dm', 'Df'], 'Petite-nièce'], [['Um', 'Dm', 'Dm', 'Dm', 'Df'], 'Arrière-petite-nièce'],
    [['Um', 'Um', 'Dm', 'Dm'], 'Cousin germain'], [['Um', 'Um', 'Dm', 'Df'], 'Cousine germaine'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'Cousin germain du père'], [['Uf', 'Um', 'Um', 'Dm', 'Df'], 'Cousine germaine de la mère'],
    [['Um', 'Um', 'Um', 'Um', 'Dm', 'Dm'], 'Cousin germain du grand-père'],
    [['Um', 'Um', 'Dm', 'Df', 'Dm'], 'Fils de la cousine germaine'], [['Um', 'Um', 'Dm', 'Dm', 'Dm', 'Df'], 'Petite-fille du cousin germain'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm', 'Df'], 'Cousine issue de germain'],
    [['Um', 'Um', 'Um', 'Um', 'Dm', 'Dm', 'Dm', 'Dm'], 'Cousin au 3e degré'],
  ])('collateral line %j → %s', (steps, expected) => expect(fr(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Mari'], [['Sf'], 'Femme'], [['Sf', 'Um'], 'Beau-père'], [['Sm', 'Uf'], 'Belle-mère'],
    [['Df', 'Sm'], 'Gendre'], [['Dm', 'Sf'], 'Belle-fille'],
    [['Sf', 'Um', 'Dm'], 'Beau-frère'], [['Um', 'Dm', 'Sf'], 'Belle-sœur'], [['Sm', 'Sf'], 'Co-épouse'],
    [['Uf', 'Sm'], 'Beau-père (mari de la mère)'], [['Um', 'Sf'], 'Belle-mère (femme du père)'],
    [['Sf', 'Dm'], 'Beau-fils (fils de la femme)'], [['Sm', 'Df'], 'Belle-fille (fille du mari)'],
    [['Um', 'Sf', 'Dm'], 'Fils de la femme du père'],
    [['Um', 'Um', 'Dm', 'Sf'], 'Femme de l’oncle'], [['Sf', 'Um', 'Um'], 'Grand-père de la femme'],
    [['Sm', 'Um', 'Dm', 'Sf'], 'Femme du frère du mari'], [['Df', 'Um'], 'Père de la fille'],
    [['Um', 'Um', 'Um', 'Sf'], 'Femme de l’arrière-grand-père'],
    [['Um', 'Sf', 'Um', 'Dm', 'Sf'], 'Parenté éloignée par alliance'],
  ])('by marriage %j → %s', (steps, expected) => expect(fr(...steps)).toBe(expected));

  it('marks adoptive, foster, step and milk links', () => {
    expect(fr({ at: 'Uf', nature: 'adoptive' })).toBe('Mère adoptive');
    expect(fr({ at: 'Du', nature: 'adoptive' })).toBe('Enfant adoptif');
    expect(fr({ at: 'Uf', nature: 'adoptive' }, 'Uf')).toBe('Grand-mère (par adoption)');
    expect(fr({ at: 'Um', nature: 'foster' })).toBe('Père d’accueil');
    expect(fr({ at: 'Df', nature: 'foster' })).toBe('Fille placée');
    expect(fr({ at: 'Um', nature: 'guardian' })).toBe('Père (tutelle)');
    expect(fr({ at: 'Um', nature: 'step' })).toBe('Beau-père (mari de la mère)');
    expect(fr('MUf')).toBe('Mère de lait');
    expect(fr('MUf', 'Dm')).toBe('Frère de lait');
    expect(fr('MUf', 'Dm', 'Sf')).toBe('Belle-sœur de lait');
    expect(fr('MUf', 'Um', 'Dm', 'Sf')).toBe('Femme de l’oncle (parenté de lait)');
  });

  it.each([
    [['Uu'], 'Parent'], [['Du'], 'Enfant'], [['Su'], 'Conjoint'], [['Um', 'Uu'], 'Grand-parent'], [['Dm', 'Du'], 'Petit-enfant'],
    [['Um', 'Du'], 'Frère ou sœur'], [['Um', 'Um', 'Du'], 'Oncle ou tante'], [['Um', 'Dm', 'Du'], 'Neveu ou nièce'],
    [['Um', 'Um', 'Dm', 'Du'], 'Cousin(e) germain(e)'], [['Dm', 'Su'], 'Gendre ou belle-fille'],
    [['Um', 'Um', 'Du', 'Sf'], 'Femme de l’oncle ou de la tante'], [['Uu', 'Su'], 'Beau-parent (conjoint du parent)'],
    [['Um', 'Um', 'Dm', 'Du', 'Dm'], 'Fils du cousin germain ou de la cousine germaine'],
  ])('unknown gender %j → %s', (steps, expected) => expect(fr(...steps)).toBe(expected));

  it('names the person themselves and nothing for no path', () => {
    expect(fr()).toBe('Même personne');
    expect(frenchKinshipName(null)).toBe('');
  });

  it('has a name for every path up to five steps', () => {
    for (const steps of allPaths(5, ['Um', 'Uf', 'Uu', 'Dm', 'Df', 'Du', 'Sm', 'Sf', 'Su'])) {
      const name = fr(...steps);
      if (!name || /undefined|null|NaN| {2}/.test(name)) throw new Error(`${steps}: ${name}`);
    }
    for (const steps of allPaths(5, ['MUf', 'MDu', 'Um', 'Du', 'Sf'])) {
      const name = fr(...steps);
      if (!name || /undefined|null|NaN| {2}/.test(name)) throw new Error(`${steps}: ${name}`);
    }
  });
});
