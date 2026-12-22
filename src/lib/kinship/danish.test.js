import { describe, expect, it } from 'vitest';
import { danishKinshipName } from './danish.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const da = (...steps) => danishKinshipName(toKinshipPath(path(...steps)));

describe('Danish terms', () => {
  it.each([
    [['Um'], 'Far'], [['Uf'], 'Mor'], [['Uu'], 'Forælder'],
    [['Um', 'Um'], 'Farfar'], [['Um', 'Uf'], 'Farmor'], [['Uf', 'Um'], 'Morfar'], [['Uf', 'Uf'], 'Mormor'],
    [['Uu', 'Um'], 'Bedstefar'], [['Um', 'Uu'], 'Bedsteforælder'],
    [['Um', 'Um', 'Um'], 'Oldefar'], [['Uf', 'Uf', 'Uf'], 'Oldemor'], [['Um', 'Um', 'Uu'], 'Oldeforælder'],
    [['Um', 'Um', 'Um', 'Um'], 'Tipoldefar'], [['Um', 'Um', 'Um', 'Um', 'Uf'], 'Tiptipoldemor'],
    [['Um', 'Um', 'Um', 'Um', 'Um', 'Um'], '3 × tipoldefar'],
    [['Dm'], 'Søn'], [['Df'], 'Datter'], [['Du'], 'Barn'],
    [['Dm', 'Dm'], 'Sønnesøn'], [['Dm', 'Df'], 'Sønnedatter'], [['Df', 'Dm'], 'Dattersøn'], [['Df', 'Df'], 'Datterdatter'],
    [['Du', 'Dm'], 'Barnebarn'], [['Dm', 'Du'], 'Barnebarn'],
    [['Dm', 'Dm', 'Df'], 'Oldebarn'], [['Dm', 'Dm', 'Dm', 'Dm'], 'Tipoldebarn'],
  ])('direct line %j → %s', (steps, expected) => expect(da(...steps)).toBe(expected));

  it('names siblings and half siblings', () => {
    expect(da('Um', 'Dm')).toBe('Bror');
    expect(da('Um', 'Df')).toBe('Søster');
    expect(da('Um', 'Du')).toBe('Bror/Søster');
    expect(da('Um', { at: 'Dm', siblingKind: 'full' })).toBe('Bror');
    expect(da('Um', { at: 'Dm', siblingKind: 'paternal' })).toBe('Halvbror');
    expect(da('Uf', { at: 'Df', siblingKind: 'maternal' })).toBe('Halvsøster');
    expect(da('Uf', { at: 'Du', siblingKind: 'maternal' })).toBe('Halvbror/Halvsøster');
  });

  it.each([
    [['Um', 'Um', 'Dm'], 'Farbror'], [['Um', 'Uf', 'Df'], 'Faster'], [['Uf', 'Um', 'Dm'], 'Morbror'], [['Uf', 'Uf', 'Df'], 'Moster'],
    [['Uu', 'Um', 'Dm'], 'Onkel'], [['Uu', 'Um', 'Df'], 'Tante'], [['Uu', 'Uu', 'Du'], 'Onkel/Tante'], [['Um', 'Um', 'Du'], 'Farbror/Faster'],
    [['Um', 'Um', 'Um', 'Dm'], 'Grandonkel'], [['Uf', 'Uf', 'Uf', 'Df'], 'Grandtante'],
    [['Um', 'Um', 'Um', 'Um', 'Dm'], 'Oldefars bror'],
    [['Um', 'Dm', 'Dm'], 'Nevø'], [['Um', 'Df', 'Df'], 'Niece'], [['Um', 'Dm', 'Du'], 'Nevø/Niece'],
    [['Um', 'Dm', 'Dm', 'Df'], 'Grandniece'], [['Um', 'Df', 'Dm', 'Dm', 'Dm'], 'Søsters oldebarn'],
    [['Um', 'Um', 'Dm', 'Dm'], 'Fætter'], [['Uf', 'Um', 'Dm', 'Df'], 'Kusine'], [['Um', 'Um', 'Dm', 'Du'], 'Fætter/Kusine'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'Fars fætter'], [['Uf', 'Um', 'Um', 'Dm', 'Df'], 'Mors kusine'],
    [['Um', 'Uf', 'Um', 'Um', 'Dm', 'Dm'], 'Farmors fætter'],
    [['Um', 'Um', 'Dm', 'Dm', 'Df'], 'Fætters datter'], [['Um', 'Um', 'Dm', 'Df', 'Dm', 'Dm'], 'Kusines sønnesøn'],
    [['Um', 'Um', 'Dm', 'Du', 'Dm'], 'Fætters/Kusines søn'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm', 'Dm'], 'Grandfætter'], [['Um', 'Um', 'Um', 'Dm', 'Dm', 'Df'], 'Grandkusine'],
    [['Um', 'Um', 'Um', 'Um', 'Dm', 'Dm', 'Df'], 'Fars grandkusine'],
    [['Um', 'Um', 'Um', 'Um', 'Dm', 'Dm', 'Dm', 'Dm'], 'Firmenning'],
  ])('collateral line %j → %s', (steps, expected) => expect(da(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Ægtemand'], [['Sf'], 'Hustru'], [['Su'], 'Ægtefælle'],
    [['Sf', 'Um'], 'Svigerfar'], [['Sm', 'Uf'], 'Svigermor'], [['Sm', 'Uu'], 'Svigerforælder'],
    [['Df', 'Sm'], 'Svigersøn'], [['Dm', 'Sf'], 'Svigerdatter'], [['Dm', 'Su'], 'Svigersøn/Svigerdatter'],
    [['Sf', 'Um', 'Dm'], 'Svoger'], [['Um', 'Df', 'Sm'], 'Svoger'], [['Sm', 'Um', 'Df'], 'Svigerinde'], [['Um', 'Dm', 'Sf'], 'Svigerinde'],
    [['Um', 'Du', 'Su'], 'Svoger/Svigerinde'],
    [['Uf', 'Sm'], 'Stedfar'], [['Um', 'Sf'], 'Stedmor'], [['Um', 'Su'], 'Stedforælder'],
    [['Sf', 'Dm'], 'Stedsøn'], [['Sm', 'Df'], 'Steddatter'], [['Su', 'Du'], 'Stedbarn'],
    [['Um', 'Sf', 'Dm'], 'Stedbror'], [['Uf', 'Sm', 'Df'], 'Stedsøster'],
    [['Um', 'Um', 'Dm', 'Sf'], 'Farbrors hustru'], [['Sf', 'Um', 'Um'], 'Hustrus farfar'],
    [['Sm', 'Um', 'Dm', 'Sf'], 'Ægtemands brors hustru'],
    [['Uu', 'Um', 'Du', 'Su'], 'Onkels/Tantes ægtefælle'],
    [['Dm', 'Uf'], 'Søns mor'],
    [['Sm', 'Sf'], 'Medhustru'],
    [['Um', 'Dm', 'Sf', 'Um', 'Dm', 'Sf'], 'Slægtning gennem ægteskab'],
  ])('by marriage %j → %s', (steps, expected) => expect(da(...steps)).toBe(expected));

  it('marks milk, adoptive, foster and step links', () => {
    expect(da('MUf')).toBe('Mælkemor');
    expect(da('MUf', 'Dm')).toBe('Mælkebror');
    expect(da('MUf', 'Du')).toBe('Mælkebror/Mælkesøster');
    expect(da('MUf', 'Um', 'Dm', 'Sf')).toBe('Morbrors hustru (mælkeslægtskab)');
    expect(da({ at: 'Uf', nature: 'adoptive' })).toBe('Adoptivmor');
    expect(da({ at: 'Uf', nature: 'adoptive' }, 'Uf')).toBe('Mormor (adoption)');
    expect(da({ at: 'Um', nature: 'foster' })).toBe('Plejefar');
    expect(da({ at: 'Dm', nature: 'foster' })).toBe('Plejesøn');
    expect(da({ at: 'Um', nature: 'guardian' })).toBe('Far (værgemål)');
    expect(da({ at: 'Um', nature: 'step' })).toBe('Stedfar');
  });

  it('names the person themselves and nothing for no path', () => {
    expect(da()).toBe('Samme person');
    expect(danishKinshipName(null)).toBe('');
  });

  it('has a name for every path of up to five steps', () => {
    const edges = ['Um', 'Uf', 'Uu', 'Dm', 'Df', 'Du', 'Sm', 'Sf', 'Su'];
    const bad = [];
    let paths = [[]];
    for (let length = 1; length <= 5; length += 1) {
      paths = paths.flatMap((steps) => edges.map((edge) => [...steps, edge]));
      for (const steps of paths) {
        const name = da(...steps);
        if (!name.trim() || /undefined|null|object/.test(name)) bad.push([steps, name]);
      }
    }
    expect(bad).toEqual([]);
  });
});
