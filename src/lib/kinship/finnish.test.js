import { describe, expect, it } from 'vitest';
import { finnishKinshipName } from './finnish.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const fi = (...steps) => finnishKinshipName(toKinshipPath(path(...steps)));

describe('Finnish terms', () => {
  it.each([
    [['Um'], 'Isä'], [['Uf'], 'Äiti'], [['Uu'], 'Vanhempi'],
    [['Um', 'Um'], 'Isänisä'], [['Um', 'Uf'], 'Isänäiti'], [['Uf', 'Um'], 'Äidinisä'], [['Uf', 'Uf'], 'Äidinäiti'],
    [['Uu', 'Um'], 'Isoisä'], [['Uu', 'Uu'], 'Isovanhempi'], [['Um', 'Uu'], 'Isän vanhempi'],
    [['Um', 'Um', 'Um'], 'Isänisän isä'], [['Uu', 'Uf', 'Um'], 'Isoäidin isä'],
    [['Uf', 'Uf', 'Um', 'Uf'], 'Äidinäidin isänäiti'],
    [['Um', 'Um', 'Um', 'Um', 'Uf'], '5 polven takainen esiäiti'],
    [['Dm'], 'Poika'], [['Df'], 'Tytär'], [['Du'], 'Lapsi'],
    [['Dm', 'Dm'], 'Pojanpoika'], [['Df', 'Df'], 'Tyttärentytär'], [['Du', 'Du'], 'Lapsenlapsi'], [['Du', 'Dm'], 'Lapsen poika'],
    [['Dm', 'Df', 'Dm'], 'Pojantyttären poika'], [['Dm', 'Dm', 'Df', 'Df'], 'Pojanpojan tyttärentytär'],
    [['Dm', 'Dm', 'Dm', 'Dm', 'Dm'], '5. polven jälkeläinen'],
  ])('direct line %j → %s', (steps, expected) => expect(fi(...steps)).toBe(expected));

  it('names siblings and half siblings', () => {
    expect(fi('Um', 'Dm')).toBe('Veli');
    expect(fi('Um', 'Df')).toBe('Sisar');
    expect(fi('Um', 'Du')).toBe('Sisarus');
    expect(fi('Um', { at: 'Dm', siblingKind: 'full' })).toBe('Veli');
    expect(fi('Um', { at: 'Dm', siblingKind: 'paternal' })).toBe('Velipuoli');
    expect(fi('Uf', { at: 'Df', siblingKind: 'maternal' })).toBe('Sisarpuoli');
    expect(fi('Uf', { at: 'Du', siblingKind: 'maternal' })).toBe('Velipuoli/Sisarpuoli');
  });

  it.each([
    [['Um', 'Um', 'Dm'], 'Setä'], [['Uf', 'Um', 'Dm'], 'Eno'], [['Um', 'Uf', 'Df'], 'Täti'], [['Uf', 'Uf', 'Df'], 'Täti'],
    [['Uu', 'Um', 'Dm'], 'Setä/Eno'], [['Um', 'Um', 'Du'], 'Setä/Täti'], [['Uf', 'Um', 'Du'], 'Eno/Täti'], [['Uu', 'Um', 'Du'], 'Setä/Eno/Täti'],
    [['Um', 'Um', 'Um', 'Dm'], 'Isänisän veli'], [['Uu', 'Uf', 'Uf', 'Df'], 'Isoäidin sisar'],
    [['Um', 'Dm', 'Dm'], 'Veljenpoika'], [['Um', 'Df', 'Df'], 'Sisarentytär'], [['Um', 'Dm', 'Du'], 'Veljen lapsi'], [['Um', 'Du', 'Dm'], 'Sisaruksen poika'],
    [['Um', 'Dm', 'Dm', 'Df'], 'Veljen pojantytär'],
    [['Um', 'Um', 'Dm', 'Dm'], 'Serkku'], [['Uf', 'Uf', 'Df', 'Du'], 'Serkku'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'Isän serkku'], [['Uf', 'Uf', 'Um', 'Um', 'Dm', 'Dm'], 'Äidinäidin serkku'],
    [['Um', 'Um', 'Dm', 'Dm', 'Df'], 'Serkun tytär'], [['Um', 'Um', 'Dm', 'Dm', 'Df', 'Dm'], 'Serkun tyttärenpoika'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm', 'Dm'], 'Pikkuserkku'],
    [['Uf', 'Um', 'Um', 'Um', 'Dm', 'Dm', 'Df'], 'Äidin pikkuserkku'],
    [['Um', 'Um', 'Um', 'Um', 'Dm', 'Dm', 'Dm', 'Dm'], '3. serkku'],
  ])('collateral line %j → %s', (steps, expected) => expect(fi(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Aviomies'], [['Sf'], 'Vaimo'], [['Su'], 'Puoliso'],
    [['Sf', 'Um'], 'Appi'], [['Sm', 'Uf'], 'Anoppi'], [['Sm', 'Uu'], 'Appi/Anoppi'],
    [['Df', 'Sm'], 'Vävy'], [['Dm', 'Sf'], 'Miniä'], [['Dm', 'Su'], 'Vävy/Miniä'],
    [['Sf', 'Um', 'Dm'], 'Lanko'], [['Um', 'Df', 'Sm'], 'Lanko'], [['Sm', 'Um', 'Df'], 'Käly'], [['Um', 'Dm', 'Sf'], 'Käly'],
    [['Um', 'Du', 'Su'], 'Lanko/Käly'],
    [['Uf', 'Sm'], 'Isäpuoli'], [['Um', 'Sf'], 'Äitipuoli'], [['Um', 'Su'], 'Isäpuoli/Äitipuoli'],
    [['Sf', 'Dm'], 'Poikapuoli'], [['Sm', 'Df'], 'Tytärpuoli'], [['Su', 'Du'], 'Lapsipuoli'],
    [['Um', 'Sf', 'Dm'], 'Äitipuolen poika'], [['Uf', 'Sm', 'Df'], 'Isäpuolen tytär'], [['Uf', 'Su', 'Dm'], 'Isäpuolen/Äitipuolen poika'],
    [['Um', 'Um', 'Dm', 'Sf'], 'Sedän vaimo'], [['Uf', 'Um', 'Dm', 'Sf'], 'Enon vaimo'], [['Um', 'Um', 'Df', 'Sm'], 'Tädin aviomies'],
    [['Um', 'Um', 'Du', 'Su'], 'Sedän/Tädin puoliso'],
    [['Sf', 'Um', 'Um'], 'Vaimon isänisä'], [['Sm', 'Um', 'Dm', 'Sf'], 'Aviomiehen veljen vaimo'],
    [['Dm', 'Uf'], 'Pojan äiti'],
    [['Sm', 'Sf'], 'Aviomiehen toinen vaimo'],
    [['Um', 'Dm', 'Sf', 'Um', 'Dm', 'Sf'], 'Sukulainen avioliiton kautta'],
  ])('by marriage %j → %s', (steps, expected) => expect(fi(...steps)).toBe(expected));

  it('marks milk, adoptive, foster and step links', () => {
    expect(fi('MUf')).toBe('Maitoäiti');
    expect(fi('MUf', 'Dm')).toBe('Maitoveli');
    expect(fi('MUf', 'Um', 'Du')).toBe('Maitoeno/Maitotäti');
    expect(fi('MUm', 'Um')).toBe('Isänisä (maitosukulaisuus)');
    expect(fi({ at: 'Uf', nature: 'adoptive' })).toBe('Adoptioäiti');
    expect(fi({ at: 'Uf', nature: 'adoptive' }, 'Uf')).toBe('Äidinäiti (adoptio)');
    expect(fi({ at: 'Um', nature: 'foster' })).toBe('Kasvatti-isä');
    expect(fi({ at: 'Uf', nature: 'foster' })).toBe('Kasvattiäiti');
    expect(fi({ at: 'Um', nature: 'guardian' })).toBe('Isä (huoltajuus)');
    expect(fi({ at: 'Um', nature: 'step' })).toBe('Isäpuoli');
  });

  it('names the person themselves and nothing for no path', () => {
    expect(fi()).toBe('Sama henkilö');
    expect(finnishKinshipName(null)).toBe('');
  });

  it('has a name for every path of up to five steps', () => {
    const edges = ['Um', 'Uf', 'Uu', 'Dm', 'Df', 'Du', 'Sm', 'Sf', 'Su'];
    const bad = [];
    let paths = [[]];
    for (let length = 1; length <= 5; length += 1) {
      paths = paths.flatMap((steps) => edges.map((edge) => [...steps, edge]));
      for (const steps of paths) {
        const name = fi(...steps);
        if (!name.trim() || /undefined|null|object/.test(name)) bad.push([steps, name]);
      }
    }
    expect(bad).toEqual([]);
  });
});
