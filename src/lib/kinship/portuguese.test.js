import { describe, expect, it } from 'vitest';
import { portugueseKinshipName } from './portuguese.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const name = (...steps) => portugueseKinshipName(toKinshipPath(path(...steps)));

describe('Portuguese kinship terms', () => {
  it.each([
    ['Um', 'Pai'],
    ['Uf', 'Mãe'],
    ['Uu', 'Pai/mãe'],
    ['Um Um', 'Avô paterno'],
    ['Uf Uf', 'Avó materna'],
    ['Uu Um', 'Avô'],
    ['Um Uu', 'Avô/avó paterno(a)'],
    ['Um Um Uf', 'Bisavó'],
    ['Um Um Um Um', 'Trisavô'],
    ['Um Um Um Um Uf', 'Tetravó'],
    ['Um Um Um Um Um Um', 'Antepassado a 6 gerações'],
    ['Dm', 'Filho'],
    ['Df', 'Filha'],
    ['Du', 'Filho(a)'],
    ['Dm Df', 'Neta'],
    ['Dm Df Dm', 'Bisneto'],
    ['Dm Df Dm Du', 'Trineto(a)'],
    ['Dm Dm Dm Dm Df', 'Tetraneta'],
    ['Dm Dm Dm Dm Dm Du', 'Descendente a 6 gerações'],
  ])('direct line: %s → %s', (steps, expected) => expect(name(...steps.split(' '))).toBe(expected));

  it.each([
    ['Um Dm', 'Irmão'],
    ['Um Df', 'Irmã'],
    ['Um Du', 'Irmão/irmã'],
    ['Um Um Dm', 'Tio paterno'],
    ['Uf Um Df', 'Tia materna'],
    ['Uu Um Du', 'Tio(a)'],
    ['Um Um Um Dm', 'Tio-avô'],
    ['Um Um Um Du', 'Tio-avô/tia-avó'],
    ['Um Um Um Um Df', 'Tia-bisavó'],
    ['Um Dm Dm', 'Sobrinho'],
    ['Uf Df Df', 'Sobrinha'],
    ['Um Du Du', 'Sobrinho(a)'],
    ['Um Dm Dm Df', 'Sobrinha-neta'],
    ['Um Dm Dm Df Dm', 'Sobrinho-bisneto'],
    ['Um Um Dm Dm', 'Primo de 1º grau'],
    ['Uf Uf Df Df', 'Prima de 1º grau'],
    ['Um Um Dm Du', 'Primo(a) de 1º grau'],
    ['Um Um Um Dm Dm Dm', 'Primo de 2º grau'],
    ['Um Um Um Dm Dm Df', 'Prima de 2º grau'],
    ['Um Um Um Dm Dm', 'Tio de 2º grau'],
    ['Um Um Dm Dm Df', 'Sobrinha de 2º grau'],
    ['Um Um Um Um Dm Df', 'Tia-avó de 2º grau'],
    ['Um Um Dm Dm Dm Dm', 'Sobrinho-neto de 2º grau'],
    ['Um Um Um Um Dm Dm Dm', 'Tio de 3º grau'],
    ['Um Um Um Um Um Um Df', 'Tia com 5 gerações de diferença'],
  ])('beside the line: %s → %s', (steps, expected) => expect(name(...steps.split(' '))).toBe(expected));

  it.each([
    ['Sm', 'Marido'],
    ['Sf', 'Esposa'],
    ['Su', 'Cônjuge'],
    ['Sf Um', 'Sogro'],
    ['Sm Uf', 'Sogra'],
    ['Su Uu', 'Sogro(a)'],
    ['Df Sm', 'Genro'],
    ['Dm Sf', 'Nora'],
    ['Dm Su', 'Genro/nora'],
    ['Dm Sf Um', 'Consogro'],
    ['Sf Um Dm', 'Cunhado'],
    ['Um Dm Sf', 'Cunhada'],
    ['Sm Um Dm Sf', 'Concunhada'],
    ['Uf Sm', 'Padrasto'],
    ['Um Sf', 'Madrasta'],
    ['Uf Su', 'Padrasto/madrasta'],
    ['Sf Dm', 'Enteado'],
    ['Sm Df', 'Enteada'],
    ['Um Sf Df', 'Filha da madrasta'],
    ['Uf Sm Du', 'Filho(a) do padrasto'],
    ['Uu Su Dm', 'Filho do padrasto ou da madrasta'],
    ['Sm Sf', 'Coesposa'],
  ])('by marriage: %s → %s', (steps, expected) => expect(name(...steps.split(' '))).toBe(expected));

  it.each([
    ['Um Um Dm Sf', 'Esposa do tio'],
    ['Uf Um Df Sm', 'Marido da tia'],
    ['Um Um Du Su', 'Cônjuge do tio ou da tia'],
    ['Sf Um Um', 'Avô da esposa'],
    ['Su Um Dm Dm', 'Sobrinho do cônjuge'],
    ['Um Dm Sf Um', 'Pai da esposa do irmão'],
    ['Dm Uf', 'Mãe do filho'],
    ['Um Dm Sf Um Dm Sf', 'Parente por afinidade'],
  ])('chains: %s → %s', (steps, expected) => expect(name(...steps.split(' '))).toBe(expected));

  it.each([
    ['MUf', 'Mãe de leite'],
    ['MUf Dm', 'Irmão de leite'],
    ['MDf', 'Filha de leite'],
    ['MUf Um Dm', 'Tio materno de leite'],
    ['MUf Sm', 'Marido da mãe (parentesco de leite)'],
  ])('milk: %s → %s', (steps, expected) => expect(name(...steps.split(' '))).toBe(expected));

  it('marks half siblings', () => {
    expect(name('Um', { at: 'Dm', siblingKind: 'paternal' })).toBe('Meio-irmão paterno');
    expect(name('Uf', { at: 'Df', siblingKind: 'maternal' })).toBe('Meia-irmã materna');
    expect(name('Um', { at: 'Du', siblingKind: 'paternal' })).toBe('Meio-irmão/meia-irmã paterno(a)');
    expect(name('Um', { at: 'Dm', siblingKind: 'full' })).toBe('Irmão');
  });

  it('marks adoptive, foster, guardian and step links', () => {
    expect(name({ at: 'Um', nature: 'adoptive' })).toBe('Pai adotivo');
    expect(name({ at: 'Df', nature: 'adoptive' })).toBe('Filha adotiva');
    expect(name({ at: 'Uu', nature: 'adoptive' })).toBe('Pai/mãe adotivo(a)');
    expect(name({ at: 'Uf', nature: 'foster' })).toBe('Mãe de criação');
    expect(name({ at: 'Uf', nature: 'adoptive' }, 'Uf')).toBe('Avó materna (por adoção)');
    expect(name({ at: 'Um', nature: 'guardian' })).toBe('Pai (por tutela)');
    expect(name({ at: 'Um', nature: 'step' })).toBe('Padrasto');
  });

  it('names the same person, and nothing for no path', () => {
    expect(name()).toBe('Mesma pessoa');
    expect(portugueseKinshipName(null)).toBe('');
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
