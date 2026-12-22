import { describe, expect, it } from 'vitest';
import { polishKinshipName } from './polish.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const pl = (...steps) => polishKinshipName(toKinshipPath(path(...steps)));
const line = (step, n) => Array.from({ length: n }, () => step);

describe('Polish terms', () => {
  it.each([
    [['Um'], 'Ojciec'], [['Uf'], 'Matka'], [['Uu'], 'Rodzic'],
    [['Um', 'Um'], 'Dziadek'], [['Uf', 'Uf'], 'Babcia'], [['Um', 'Uu'], 'Dziadek/babcia'],
    [['Um', 'Um', 'Um'], 'Pradziadek'], [['Uf', 'Um', 'Uf'], 'Prababcia'], [['Um', 'Um', 'Uu'], 'Pradziadek/prababcia'],
    [line('Um', 4), 'Prapradziadek'], [line('Uf', 4), 'Praprababcia'], [line('Um', 5), '3× pradziadek'],
    [['Dm'], 'Syn'], [['Df'], 'Córka'], [['Du'], 'Dziecko'],
    [['Df', 'Dm'], 'Wnuk'], [['Dm', 'Df'], 'Wnuczka'], [['Dm', 'Du'], 'Wnuk/wnuczka'],
    [line('Dm', 3), 'Prawnuk'], [line('Df', 3), 'Prawnuczka'], [line('Dm', 4), 'Praprawnuk'], [line('Df', 5), '3× prawnuczka'],
  ])('direct line %j → %s', (steps, expected) => expect(pl(...steps)).toBe(expected));

  it.each([
    [['Um', 'Dm'], 'Brat'], [['Uf', 'Df'], 'Siostra'], [['Um', 'Du'], 'Brat/siostra'],
    [['Um', { at: 'Dm', siblingKind: 'full' }], 'Brat'],
    [['Um', { at: 'Dm', siblingKind: 'paternal' }], 'Brat przyrodni'],
    [['Uf', { at: 'Df', siblingKind: 'maternal' }], 'Siostra przyrodnia'],
    [['Uf', { at: 'Du', siblingKind: 'maternal' }], 'Brat przyrodni/siostra przyrodnia'],
    [['Um', 'Um', 'Dm'], 'Stryj'], [['Uf', 'Um', 'Dm'], 'Wuj'], [['Uu', 'Um', 'Dm'], 'Stryj/wuj'],
    [['Um', 'Um', 'Df'], 'Ciotka'], [['Uf', 'Uf', 'Df'], 'Ciotka'],
    [['Um', 'Um', 'Du'], 'Stryj/ciotka'], [['Uu', 'Um', 'Du'], 'Stryj/wuj/ciotka'],
    [['Um', 'Um', 'Um', 'Dm'], 'Brat dziadka'], [['Um', 'Uf', 'Um', 'Df'], 'Siostra babci'],
    [['Um', 'Uu', 'Um', 'Dm'], 'Brat dziadka/babci'], [[...line('Um', 4), 'Df'], 'Siostra pradziadka'],
    [['Um', 'Dm', 'Dm'], 'Bratanek'], [['Um', 'Dm', 'Df'], 'Bratanica'], [['Um', 'Dm', 'Du'], 'Bratanek/bratanica'],
    [['Um', 'Df', 'Dm'], 'Siostrzeniec'], [['Um', 'Df', 'Df'], 'Siostrzenica'],
    [['Um', 'Du', 'Dm'], 'Bratanek/siostrzeniec'], [['Um', 'Du', 'Du'], 'Dziecko brata/siostry'],
    [['Um', 'Dm', 'Df', 'Dm'], 'Wnuk brata'], [['Um', 'Df', 'Dm', 'Dm', 'Df'], 'Prawnuczka siostry'],
  ])('side line %j → %s', (steps, expected) => expect(pl(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm', 'Dm'], 'Brat stryjeczny'], [['Um', 'Um', 'Dm', 'Df'], 'Siostra stryjeczna'],
    [['Uf', 'Um', 'Dm', 'Dm'], 'Brat wujeczny'], [['Uf', 'Um', 'Df', 'Df'], 'Siostra cioteczna'],
    [['Um', 'Um', 'Df', 'Dm'], 'Brat cioteczny'], [['Uu', 'Um', 'Dm', 'Df'], 'Kuzynka'],
    [['Um', 'Um', 'Du', 'Dm'], 'Kuzyn'], [['Um', 'Um', 'Dm', 'Du'], 'Kuzyn/kuzynka'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'Brat stryjeczny ojca'], [['Uf', 'Um', 'Um', 'Df', 'Df'], 'Siostra cioteczna matki'],
    [[...line('Um', 4), 'Dm', 'Dm'], 'Brat stryjeczny dziadka'],
    [['Um', 'Um', 'Dm', 'Dm', 'Df'], 'Córka brata stryjecznego'], [['Uf', 'Um', 'Df', 'Df', 'Dm', 'Dm'], 'Wnuk siostry ciotecznej'],
    [[...line('Um', 3), ...line('Dm', 3)], 'Kuzyn 2. stopnia'], [[...line('Um', 3), ...line('Df', 3)], 'Kuzynka 2. stopnia'],
    [[...line('Um', 4), ...line('Dm', 3)], 'Kuzyn 2. stopnia ojca'], [[...line('Um', 3), ...line('Df', 4)], 'Córka kuzynki 2. stopnia'],
    [[...line('Um', 3), ...line('Dm', 5)], 'Wnuk kuzyna 2. stopnia'],
  ])('cousins %j → %s', (steps, expected) => expect(pl(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Mąż'], [['Sf'], 'Żona'], [['Su'], 'Mąż/żona'],
    [['Sf', 'Um'], 'Teść'], [['Sm', 'Uf'], 'Teściowa'], [['Sf', 'Uu'], 'Teść/teściowa'],
    [['Df', 'Sm'], 'Zięć'], [['Dm', 'Sf'], 'Synowa'], [['Du', 'Su'], 'Zięć/synowa'],
    [['Sf', 'Um', 'Dm'], 'Szwagier'], [['Sm', 'Um', 'Df'], 'Szwagierka'], [['Sm', 'Um', 'Du'], 'Szwagier/szwagierka'],
    [['Um', 'Df', 'Sm'], 'Szwagier'], [['Um', 'Dm', 'Sf'], 'Bratowa'], [['Um', 'Du', 'Sf'], 'Szwagierka'],
    [['Uf', 'Sm'], 'Ojczym'], [['Um', 'Sf'], 'Macocha'], [['Uu', 'Su'], 'Ojczym/macocha'],
    [['Sf', 'Dm'], 'Pasierb'], [['Sf', 'Df'], 'Pasierbica'], [['Sf', 'Du'], 'Pasierb/pasierbica'],
    [['Um', 'Sf', 'Dm'], 'Syn macochy'], [['Uf', 'Sm', 'Df'], 'Córka ojczyma'], [['Uu', 'Su', 'Du'], 'Dziecko ojczyma/macochy'],
    [['Sm', 'Sf'], 'Współżona'],
    [['Um', 'Um', 'Dm', 'Sf'], 'Stryjenka'], [['Uf', 'Um', 'Dm', 'Sf'], 'Wujenka'], [['Uf', 'Um', 'Df', 'Sm'], 'Mąż ciotki'],
    [['Uu', 'Um', 'Dm', 'Sf'], 'Żona stryja/wuja'],
    [['Sf', 'Um', 'Um'], 'Dziadek żony'], [['Sm', 'Um', 'Dm', 'Dm'], 'Bratanek męża'],
    [['Sm', 'Um', 'Dm', 'Sf'], 'Żona brata męża'], [['Um', 'Dm', 'Sf', 'Um'], 'Ojciec żony brata'],
    [['Dm', 'Uf'], 'Matka syna'], [['Um', 'Sf', 'Um', 'Dm', 'Sf'], 'Dalekie powinowactwo'],
  ])('by marriage %j → %s', (steps, expected) => expect(pl(...steps)).toBe(expected));

  it.each([
    [[{ at: 'Um', nature: 'adoptive' }], 'Ojciec adopcyjny'], [[{ at: 'Df', nature: 'adoptive' }], 'Adoptowana córka'],
    [[{ at: 'Uf', nature: 'foster' }], 'Matka zastępcza'], [[{ at: 'Du', nature: 'foster' }], 'Dziecko w rodzinie zastępczej'],
    [[{ at: 'Uf', nature: 'adoptive' }, 'Uf'], 'Babcia (adopcja)'], [[{ at: 'Um', nature: 'guardian' }], 'Ojciec (opieka prawna)'],
    [[{ at: 'Um', nature: 'step' }], 'Ojczym'], [[{ at: 'Df', nature: 'step' }], 'Pasierbica'],
    [['MUf'], 'Matka mleczna'], [['MDu'], 'Dziecko mleczne'], [['MUf', 'Dm'], 'Brat mleczny'], [['MUf', 'Df'], 'Siostra mleczna'],
    [['MUf', 'Du'], 'Brat/siostra (pokrewieństwo mleczne)'], [['MUf', 'Um', 'Um', 'Dm'], 'Brat dziadka (pokrewieństwo mleczne)'],
  ])('milk, adoptive, foster and step links %j → %s', (steps, expected) => expect(pl(...steps)).toBe(expected));

  it('names the reference person themselves and nothing for no path', () => {
    expect(pl()).toBe('Ta sama osoba');
    expect(polishKinshipName(null)).toBe('');
  });

  it('has a name for every path of up to five steps', () => {
    const options = ['U', 'D', 'S'].flatMap((dir) => ['m', 'f', 'u'].map((g) => dir + g));
    const bad = [];
    const visit = (steps) => {
      if (steps.length) {
        const name = pl(...steps);
        if (!name || /undefined|null|NaN|\s{2}|\[object/.test(name)) bad.push([steps.join(' '), name]);
      }
      if (steps.length < 5) options.forEach((step) => visit([...steps, step]));
    };
    visit([]);
    expect(bad).toEqual([]);
  });
});
