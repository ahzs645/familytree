import { describe, expect, it } from 'vitest';
import { spanishKinshipName } from './spanish.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const name = (...steps) => spanishKinshipName(toKinshipPath(path(...steps)));

describe('Spanish kinship terms', () => {
  it.each([
    ['Um', 'Padre'],
    ['Uf', 'Madre'],
    ['Uu', 'Padre/madre'],
    ['Um Um', 'Abuelo paterno'],
    ['Uf Uf', 'Abuela materna'],
    ['Uu Um', 'Abuelo'],
    ['Um Uu', 'Abuelo/a paterno/a'],
    ['Um Um Uf', 'Bisabuela'],
    ['Um Um Um Um', 'Tatarabuelo'],
    ['Um Um Um Um Uf', 'Antepasada a 5 generaciones'],
    ['Um Um Um Um Um Um', 'Antepasado a 6 generaciones'],
    ['Dm', 'Hijo'],
    ['Df', 'Hija'],
    ['Du', 'Hijo/a'],
    ['Dm Df', 'Nieta'],
    ['Dm Df Dm', 'Bisnieto'],
    ['Dm Df Dm Du', 'Tataranieto/a'],
    ['Dm Dm Dm Dm Df', 'Chozna'],
    ['Dm Dm Dm Dm Dm Du', 'Descendiente a 6 generaciones'],
  ])('direct line: %s → %s', (steps, expected) => expect(name(...steps.split(' '))).toBe(expected));

  it.each([
    ['Um Dm', 'Hermano'],
    ['Um Df', 'Hermana'],
    ['Um Du', 'Hermano/a'],
    ['Um Um Dm', 'Tío paterno'],
    ['Uf Um Df', 'Tía materna'],
    ['Uu Um Du', 'Tío/a'],
    ['Um Um Um Dm', 'Tío abuelo'],
    ['Um Um Um Du', 'Tío/a abuelo/a'],
    ['Um Um Um Um Df', 'Tía bisabuela'],
    ['Um Dm Dm', 'Sobrino'],
    ['Uf Df Df', 'Sobrina'],
    ['Um Du Du', 'Sobrino/a'],
    ['Um Dm Dm Df', 'Sobrina nieta'],
    ['Um Dm Dm Df Dm', 'Sobrino bisnieto'],
    ['Um Um Dm Dm', 'Primo hermano'],
    ['Uf Uf Df Df', 'Prima hermana'],
    ['Um Um Dm Du', 'Primo/a hermano/a'],
    ['Um Um Um Dm Dm Dm', 'Primo segundo'],
    ['Um Um Um Dm Dm Df', 'Prima segunda'],
    ['Um Um Um Dm Dm', 'Tío segundo'],
    ['Um Um Dm Dm Df', 'Sobrina segunda'],
    ['Um Um Um Um Dm Df', 'Tía abuela segunda'],
    ['Um Um Dm Dm Dm Dm', 'Sobrino nieto segundo'],
    ['Um Um Um Um Dm Dm Dm', 'Tío tercero'],
    ['Um Um Um Um Um Um Df', 'Tía con 5 generaciones de diferencia'],
  ])('beside the line: %s → %s', (steps, expected) => expect(name(...steps.split(' '))).toBe(expected));

  it.each([
    ['Sm', 'Esposo'],
    ['Sf', 'Esposa'],
    ['Su', 'Cónyuge'],
    ['Sf Um', 'Suegro'],
    ['Sm Uf', 'Suegra'],
    ['Su Uu', 'Suegro/a'],
    ['Df Sm', 'Yerno'],
    ['Dm Sf', 'Nuera'],
    ['Dm Su', 'Yerno/nuera'],
    ['Dm Sf Um', 'Consuegro'],
    ['Sf Um Dm', 'Cuñado'],
    ['Um Dm Sf', 'Cuñada'],
    ['Sm Um Dm Sf', 'Concuñada'],
    ['Uf Sm', 'Padrastro'],
    ['Um Sf', 'Madrastra'],
    ['Uf Su', 'Padrastro/madrastra'],
    ['Sf Dm', 'Hijastro'],
    ['Sm Df', 'Hijastra'],
    ['Um Sf Df', 'Hermanastra'],
    ['Uf Sm Du', 'Hermanastro/a'],
    ['Uu Su Dm', 'Hermanastro'],
    ['Sm Sf', 'Coesposa'],
  ])('by marriage: %s → %s', (steps, expected) => expect(name(...steps.split(' '))).toBe(expected));

  it.each([
    ['Um Um Dm Sf', 'Esposa del tío'],
    ['Uf Um Df Sm', 'Esposo de la tía'],
    ['Um Um Du Su', 'Cónyuge del tío o la tía'],
    ['Sf Um Um', 'Abuelo de la esposa'],
    ['Su Um Dm Dm', 'Sobrino del cónyuge'],
    ['Um Dm Sf Um', 'Padre de la esposa del hermano'],
    ['Dm Uf', 'Madre del hijo'],
    ['Um Dm Sf Um Dm Sf', 'Pariente político'],
  ])('chains: %s → %s', (steps, expected) => expect(name(...steps.split(' '))).toBe(expected));

  it.each([
    ['MUf', 'Madre de leche'],
    ['MUf Dm', 'Hermano de leche'],
    ['MDf', 'Hija de leche'],
    ['MUf Um Dm', 'Tío materno de leche'],
    ['MUf Sm', 'Esposo de la madre (parentesco de leche)'],
  ])('milk: %s → %s', (steps, expected) => expect(name(...steps.split(' '))).toBe(expected));

  it('marks half siblings', () => {
    expect(name('Um', { at: 'Dm', siblingKind: 'paternal' })).toBe('Medio hermano paterno');
    expect(name('Uf', { at: 'Df', siblingKind: 'maternal' })).toBe('Media hermana materna');
    expect(name('Um', { at: 'Du', siblingKind: 'paternal' })).toBe('Medio/a hermano/a paterno/a');
    expect(name('Um', { at: 'Dm', siblingKind: 'full' })).toBe('Hermano');
  });

  it('marks adoptive, foster, guardian and step links', () => {
    expect(name({ at: 'Um', nature: 'adoptive' })).toBe('Padre adoptivo');
    expect(name({ at: 'Df', nature: 'adoptive' })).toBe('Hija adoptiva');
    expect(name({ at: 'Uu', nature: 'adoptive' })).toBe('Padre/madre adoptivo/a');
    expect(name({ at: 'Uf', nature: 'foster' })).toBe('Madre de acogida');
    expect(name({ at: 'Uf', nature: 'adoptive' }, 'Uf')).toBe('Abuela materna (por adopción)');
    expect(name({ at: 'Um', nature: 'guardian' })).toBe('Padre (por tutela)');
    expect(name({ at: 'Um', nature: 'step' })).toBe('Padrastro');
  });

  it('names the same person, and nothing for no path', () => {
    expect(name()).toBe('Misma persona');
    expect(spanishKinshipName(null)).toBe('');
  });

  it('has a name for every path of up to five steps', () => {
    const steps = ['U', 'D', 'S', 'MU', 'MD'].flatMap((dir) => ['m', 'f', 'u'].map((g) => dir + g));
    const bad = [];
    const visit = (taken) => {
      if (taken.length) {
        const text = name(...taken);
        if (!text.trim() || /undefined|null|NaN/.test(text)) bad.push(taken.join(' '));
      }
      // Milk links are tried on the short paths only, to keep the loop quick.
      if (taken.length < 5) for (const step of taken.length < 3 ? steps : steps.slice(0, 9)) visit([...taken, step]);
    };
    visit([]);
    expect(bad).toEqual([]);
  }, 30000);
});
