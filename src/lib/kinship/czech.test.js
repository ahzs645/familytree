import { describe, expect, it } from 'vitest';
import { czechKinshipName } from './czech.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const cs = (...steps) => czechKinshipName(toKinshipPath(path(...steps)));
const line = (step, n) => Array.from({ length: n }, () => step);

describe('Czech terms', () => {
  it.each([
    [['Um'], 'Otec'], [['Uf'], 'Matka'], [['Uu'], 'Rodič'],
    [['Um', 'Um'], 'Dědeček'], [['Uf', 'Uf'], 'Babička'], [['Um', 'Uu'], 'Prarodič'],
    [['Um', 'Um', 'Um'], 'Pradědeček'], [['Uf', 'Um', 'Uf'], 'Prababička'], [['Um', 'Um', 'Uu'], 'Praprarodič'],
    [line('Um', 4), 'Prapradědeček'], [line('Uf', 4), 'Praprababička'], [line('Um', 5), '3× pradědeček'],
    [['Dm'], 'Syn'], [['Df'], 'Dcera'], [['Du'], 'Dítě'],
    [['Df', 'Dm'], 'Vnuk'], [['Dm', 'Df'], 'Vnučka'], [['Dm', 'Du'], 'Vnouče'],
    [line('Dm', 3), 'Pravnuk'], [line('Df', 3), 'Pravnučka'], [line('Dm', 4), 'Prapravnuk'], [line('Df', 5), '3× pravnučka'],
  ])('direct line %j → %s', (steps, expected) => expect(cs(...steps)).toBe(expected));

  it.each([
    [['Um', 'Dm'], 'Bratr'], [['Uf', 'Df'], 'Sestra'], [['Um', 'Du'], 'Sourozenec'],
    [['Um', { at: 'Dm', siblingKind: 'full' }], 'Bratr'],
    [['Um', { at: 'Dm', siblingKind: 'paternal' }], 'Polorodý bratr'],
    [['Uf', { at: 'Df', siblingKind: 'maternal' }], 'Polorodá sestra'],
    [['Uf', { at: 'Du', siblingKind: 'maternal' }], 'Polorodý sourozenec'],
    [['Um', 'Um', 'Dm'], 'Strýc'], [['Uf', 'Um', 'Dm'], 'Strýc'], [['Uf', 'Uf', 'Df'], 'Teta'], [['Uu', 'Um', 'Du'], 'Strýc/teta'],
    [['Um', 'Um', 'Um', 'Dm'], 'Prastrýc'], [['Um', 'Uf', 'Um', 'Df'], 'Prateta'], [[...line('Um', 4), 'Df'], 'Praprateta'],
    [['Um', 'Dm', 'Dm'], 'Synovec'], [['Um', 'Df', 'Df'], 'Neteř'], [['Um', 'Df', 'Du'], 'Synovec/neteř'],
    [['Um', 'Dm', 'Df', 'Dm'], 'Prasynovec'], [['Um', 'Df', 'Dm', 'Df'], 'Praneteř'],
  ])('side line %j → %s', (steps, expected) => expect(cs(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm', 'Dm'], 'Bratranec'], [['Uf', 'Um', 'Dm', 'Df'], 'Sestřenice'], [['Um', 'Um', 'Dm', 'Du'], 'Bratranec/sestřenice'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'Bratranec otce'], [['Uf', 'Um', 'Um', 'Df', 'Df'], 'Sestřenice matky'],
    [[...line('Um', 4), 'Dm', 'Dm'], 'Bratranec dědečka'],
    [['Um', 'Um', 'Dm', 'Dm', 'Df'], 'Dcera bratrance'], [['Uf', 'Um', 'Df', 'Df', 'Dm', 'Dm'], 'Vnuk sestřenice'],
    [[...line('Um', 3), ...line('Dm', 3)], 'Bratranec z 2. kolena'], [[...line('Um', 3), ...line('Df', 3)], 'Sestřenice z 2. kolena'],
    [[...line('Um', 4), ...line('Dm', 3)], 'Bratranec otce z 2. kolena'],
    [[...line('Um', 3), ...line('Df', 4)], 'Dcera sestřenice z 2. kolena'],
    [[...line('Um', 3), ...line('Dm', 5)], 'Vnuk bratrance z 2. kolena'],
  ])('cousins %j → %s', (steps, expected) => expect(cs(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Manžel'], [['Sf'], 'Manželka'], [['Su'], 'Manžel/manželka'],
    [['Sf', 'Um'], 'Tchán'], [['Sm', 'Uf'], 'Tchyně'], [['Sf', 'Uu'], 'Tchán/tchyně'],
    [['Df', 'Sm'], 'Zeť'], [['Dm', 'Sf'], 'Snacha'], [['Du', 'Su'], 'Zeť/snacha'],
    [['Sf', 'Um', 'Dm'], 'Švagr'], [['Sm', 'Um', 'Df'], 'Švagrová'], [['Sm', 'Um', 'Du'], 'Švagr/švagrová'],
    [['Um', 'Df', 'Sm'], 'Švagr'], [['Um', 'Dm', 'Sf'], 'Švagrová'],
    [['Uf', 'Sm'], 'Nevlastní otec'], [['Um', 'Sf'], 'Nevlastní matka'], [['Uu', 'Su'], 'Nevlastní rodič'],
    [['Sf', 'Dm'], 'Nevlastní syn'], [['Sf', 'Df'], 'Nevlastní dcera'], [['Sf', 'Du'], 'Nevlastní dítě'],
    [['Um', 'Sf', 'Dm'], 'Nevlastní bratr'], [['Uf', 'Sm', 'Df'], 'Nevlastní sestra'], [['Uu', 'Su', 'Du'], 'Nevlastní sourozenec'],
    [['Sm', 'Sf'], 'Spolumanželka'],
    [['Um', 'Um', 'Dm', 'Sf'], 'Manželka strýce'], [['Uf', 'Um', 'Df', 'Sm'], 'Manžel tety'],
    [['Sf', 'Um', 'Um'], 'Dědeček manželky'], [['Sm', 'Um', 'Dm', 'Dm'], 'Synovec manžela'],
    [['Sm', 'Um', 'Dm', 'Sf'], 'Manželka bratra manžela'], [['Um', 'Dm', 'Sf', 'Um'], 'Otec manželky bratra'],
    [['Dm', 'Uf'], 'Matka syna'], [['Um', 'Sf', 'Um', 'Dm', 'Sf'], 'Vzdálené příbuzenství sňatkem'],
  ])('by marriage %j → %s', (steps, expected) => expect(cs(...steps)).toBe(expected));

  it.each([
    [[{ at: 'Um', nature: 'adoptive' }], 'Adoptivní otec'], [[{ at: 'Df', nature: 'adoptive' }], 'Adoptivní dcera'],
    [[{ at: 'Uf', nature: 'foster' }], 'Pěstounka'], [[{ at: 'Du', nature: 'foster' }], 'Dítě v pěstounské péči'],
    [[{ at: 'Uf', nature: 'adoptive' }, 'Uf'], 'Babička (adopce)'], [[{ at: 'Um', nature: 'guardian' }], 'Otec (poručnictví)'],
    [[{ at: 'Um', nature: 'step' }], 'Nevlastní otec'], [[{ at: 'Df', nature: 'step' }], 'Nevlastní dcera'],
    [['MUf'], 'Mléčná matka'], [['MDu'], 'Mléčné dítě'], [['MUf', 'Dm'], 'Mléčný bratr'], [['MUf', 'Df'], 'Mléčná sestra'],
    [['MUf', 'Du'], 'Mléčný sourozenec'], [['MUf', 'Um', 'Um', 'Dm', 'Dm'], 'Bratranec matky (mléčné příbuzenství)'],
  ])('milk, adoptive, foster and step links %j → %s', (steps, expected) => expect(cs(...steps)).toBe(expected));

  it('names the reference person themselves and nothing for no path', () => {
    expect(cs()).toBe('Tatáž osoba');
    expect(czechKinshipName(null)).toBe('');
  });

  it('has a name for every path of up to five steps', () => {
    const options = ['U', 'D', 'S'].flatMap((dir) => ['m', 'f', 'u'].map((g) => dir + g));
    const bad = [];
    const visit = (steps) => {
      if (steps.length) {
        const name = cs(...steps);
        if (!name || /undefined|null|NaN|\s{2}|\[object/.test(name)) bad.push([steps.join(' '), name]);
      }
      if (steps.length < 5) options.forEach((step) => visit([...steps, step]));
    };
    visit([]);
    expect(bad).toEqual([]);
  });
});
