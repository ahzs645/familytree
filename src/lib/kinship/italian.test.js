import { describe, expect, it } from 'vitest';
import { italianKinshipName } from './italian.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const it_ = (...steps) => italianKinshipName(toKinshipPath(path(...steps)));

/** Every path of up to `length` steps through the given steps. */
function* allPaths(length, choices, prefix = []) {
  if (prefix.length) yield prefix;
  if (prefix.length === length) return;
  for (const step of choices) yield* allPaths(length, choices, [...prefix, step]);
}

describe('Italian kinship names', () => {
  it.each([
    [['Um'], 'Padre'], [['Uf'], 'Madre'], [['Um', 'Um'], 'Nonno'], [['Um', 'Uf'], 'Nonna'],
    [['Um', 'Um', 'Um'], 'Bisnonno'], [['Um', 'Um', 'Um', 'Uf'], 'Trisnonna'],
    [['Um', 'Um', 'Um', 'Um', 'Um'], 'Antenato di 5ª generazione'],
    [['Dm'], 'Figlio'], [['Df'], 'Figlia'], [['Dm', 'Dm'], 'Nipote (figlio del figlio)'], [['Df', 'Df'], 'Nipote (figlia della figlia)'],
    [['Dm', 'Dm', 'Df'], 'Pronipote'], [['Dm', 'Dm', 'Dm', 'Dm'], 'Trisnipote'],
    [['Dm', 'Dm', 'Dm', 'Dm', 'Dm'], 'Discendente di 5ª generazione'],
    [['Um', 'Dm'], 'Fratello'], [['Um', 'Df'], 'Sorella'],
  ])('direct line and siblings %j → %s', (steps, expected) => expect(it_(...steps)).toBe(expected));

  it('marks half siblings', () => {
    expect(it_('Um', { at: 'Dm', siblingKind: 'full' })).toBe('Fratello');
    expect(it_('Um', { at: 'Dm', siblingKind: 'paternal' })).toBe('Fratello da parte di padre');
    expect(it_('Uf', { at: 'Df', siblingKind: 'maternal' })).toBe('Sorella da parte di madre');
    expect(it_('Uf', { at: 'Du', siblingKind: 'maternal' })).toBe('Fratello o sorella da parte di madre');
  });

  it.each([
    [['Um', 'Um', 'Dm'], 'Zio'], [['Uf', 'Um', 'Df'], 'Zia'], [['Um', 'Um', 'Um', 'Dm'], 'Prozio'],
    [['Um', 'Um', 'Um', 'Df'], 'Prozia'], [['Um', 'Um', 'Um', 'Uf', 'Dm'], 'Fratello del bisnonno'],
    [['Um', 'Dm', 'Dm'], 'Nipote (figlio del fratello)'], [['Um', 'Df', 'Df'], 'Nipote (figlia della sorella)'],
    [['Um', 'Dm', 'Dm', 'Dm'], 'Pronipote (ramo del fratello)'], [['Um', 'Df', 'Dm', 'Df'], 'Pronipote (ramo della sorella)'],
    [['Um', 'Um', 'Dm', 'Dm'], 'Cugino di primo grado'], [['Um', 'Um', 'Dm', 'Df'], 'Cugina di primo grado'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'Cugino di primo grado del padre'],
    [['Uf', 'Um', 'Um', 'Dm', 'Df'], 'Cugina di primo grado della madre'],
    [['Um', 'Um', 'Um', 'Um', 'Dm', 'Dm'], 'Cugino di primo grado del nonno'],
    [['Um', 'Um', 'Dm', 'Df', 'Dm'], 'Figlio della cugina di primo grado'],
    [['Um', 'Um', 'Dm', 'Dm', 'Dm', 'Df'], 'Nipote del cugino di primo grado'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm', 'Df'], 'Cugina di secondo grado'],
    [['Um', 'Um', 'Um', 'Um', 'Dm', 'Dm', 'Dm', 'Dm'], 'Cugino di terzo grado'],
  ])('collateral line %j → %s', (steps, expected) => expect(it_(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Marito'], [['Sf'], 'Moglie'], [['Sf', 'Um'], 'Suocero'], [['Sm', 'Uf'], 'Suocera'],
    [['Df', 'Sm'], 'Genero'], [['Dm', 'Sf'], 'Nuora'],
    [['Sf', 'Um', 'Dm'], 'Cognato'], [['Um', 'Dm', 'Sf'], 'Cognata'], [['Sm', 'Sf'], 'Altra moglie del marito'],
    [['Uf', 'Sm'], 'Patrigno'], [['Um', 'Sf'], 'Matrigna'], [['Sf', 'Dm'], 'Figliastro'], [['Sm', 'Df'], 'Figliastra'],
    [['Um', 'Sf', 'Dm'], 'Fratellastro (figlio della moglie del padre)'],
    [['Um', 'Um', 'Dm', 'Sf'], 'Moglie dello zio'], [['Um', 'Um', 'Df', 'Sm'], 'Marito della zia'],
    [['Sf', 'Um', 'Um'], 'Nonno della moglie'], [['Sf', 'Um', 'Dm', 'Df'], 'Nipote della moglie (figlia del fratello)'],
    [['Sm', 'Um', 'Dm', 'Sf'], 'Moglie del fratello del marito'], [['Df', 'Um'], 'Padre della figlia'],
    [['Um', 'Sf', 'Um', 'Dm', 'Sf'], 'Parentela acquisita lontana'],
  ])('by marriage %j → %s', (steps, expected) => expect(it_(...steps)).toBe(expected));

  it('marks adoptive, foster, step and milk links', () => {
    expect(it_({ at: 'Uf', nature: 'adoptive' })).toBe('Madre adottiva');
    expect(it_({ at: 'Du', nature: 'adoptive' })).toBe('Figlio/a adottivo/a');
    expect(it_({ at: 'Uf', nature: 'adoptive' }, 'Uf')).toBe('Nonna (per adozione)');
    expect(it_({ at: 'Dm', nature: 'adoptive' }, 'Dm')).toBe('Nipote (figlio del figlio, per adozione)');
    expect(it_({ at: 'Um', nature: 'foster' })).toBe('Padre affidatario');
    expect(it_({ at: 'Df', nature: 'foster' })).toBe('Figlia in affidamento');
    expect(it_({ at: 'Um', nature: 'step' })).toBe('Patrigno');
    expect(it_('MUf')).toBe('Madre di latte');
    expect(it_('MUf', 'Dm')).toBe('Fratello di latte');
    expect(it_('MUf', 'Um', 'Dm', 'Sf')).toBe('Moglie dello zio (parentela di latte)');
    expect(it_('MUf', 'Um', 'Dm', 'Dm')).toBe('Cugino di primo grado (parentela di latte)');
  });

  it.each([
    [['Uu'], 'Genitore'], [['Du'], 'Figlio/a'], [['Su'], 'Coniuge'], [['Um', 'Uu'], 'Nonno/a'],
    [['Dm', 'Du'], 'Nipote (figlio/a del figlio)'], [['Um', 'Du'], 'Fratello o sorella'], [['Um', 'Um', 'Du'], 'Zio/a'],
    [['Um', 'Du', 'Dm'], 'Nipote (figlio del fratello o della sorella)'],
    [['Um', 'Um', 'Dm', 'Du'], 'Cugino/a di primo grado'], [['Dm', 'Su'], 'Genero o nuora'],
    [['Um', 'Um', 'Du', 'Sf'], 'Moglie dello zio o della zia'], [['Uu', 'Su'], 'Patrigno o matrigna'],
    [['Um', 'Um', 'Dm', 'Du', 'Dm'], 'Figlio del cugino o della cugina di primo grado'],
  ])('unknown gender %j → %s', (steps, expected) => expect(it_(...steps)).toBe(expected));

  it('names the person themselves and nothing for no path', () => {
    expect(it_()).toBe('Stessa persona');
    expect(italianKinshipName(null)).toBe('');
  });

  it('has a name for every path up to five steps', () => {
    for (const steps of allPaths(5, ['Um', 'Uf', 'Uu', 'Dm', 'Df', 'Du', 'Sm', 'Sf', 'Su'])) {
      const name = it_(...steps);
      if (!name || /undefined|null|NaN| {2}/.test(name)) throw new Error(`${steps}: ${name}`);
    }
    for (const steps of allPaths(5, ['MUf', 'MDu', 'Um', 'Du', 'Sf'])) {
      const name = it_(...steps);
      if (!name || /undefined|null|NaN| {2}/.test(name)) throw new Error(`${steps}: ${name}`);
    }
  });
});
