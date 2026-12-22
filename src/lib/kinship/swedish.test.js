import { describe, expect, it } from 'vitest';
import { toKinshipPath } from './steps.js';
import { swedishKinshipName } from './swedish.js';
import { path } from './testPath.js';

const sv = (...steps) => swedishKinshipName(toKinshipPath(path(...steps)));
const line = (step, n) => Array.from({ length: n }, () => step);

/** Every combination of direction and gender, up to `length` steps. */
function* allPaths(length, kinds = ['Um', 'Uf', 'Uu', 'Dm', 'Df', 'Du', 'Sm', 'Sf', 'Su']) {
  for (const kind of kinds) {
    yield [kind];
    if (length > 1) for (const rest of allPaths(length - 1, kinds)) yield [kind, ...rest];
  }
}

describe('Swedish terms', () => {
  it.each([
    [['Um'], 'Far'], [['Uf'], 'Mor'], [['Uu'], 'Förälder'],
    [['Um', 'Um'], 'Farfar'], [['Um', 'Uf'], 'Farmor'], [['Uf', 'Um'], 'Morfar'], [['Uf', 'Uf'], 'Mormor'],
    [['Um', 'Um', 'Um'], 'Farfars far'], [['Uf', 'Um', 'Uf'], 'Morfars mor'],
    [['Um', 'Um', 'Um', 'Um'], 'Farfars farfar'], [['Uf', 'Uf', 'Um', 'Uf'], 'Mormors farmor'],
    [['Dm'], 'Son'], [['Df'], 'Dotter'], [['Du'], 'Barn'],
    [['Dm', 'Dm'], 'Sonson'], [['Dm', 'Df'], 'Sondotter'], [['Df', 'Dm'], 'Dotterson'], [['Df', 'Df'], 'Dotterdotter'],
    [['Dm', 'Df', 'Dm'], 'Sondotters son'], [['Df', 'Dm', 'Dm', 'Df'], 'Dottersons sondotter'],
  ])('direct line %j → %s', (steps, expected) => expect(sv(...steps)).toBe(expected));

  it.each([
    [['Um', 'Dm'], 'Bror'], [['Um', 'Df'], 'Syster'], [['Uf', 'Du'], 'Syskon'],
    [['Um', { at: 'Dm', siblingKind: 'full' }], 'Bror'],
    [['Um', { at: 'Dm', siblingKind: 'paternal' }], 'Halvbror'],
    [['Uf', { at: 'Df', siblingKind: 'maternal' }], 'Halvsyster'],
    [['Uf', { at: 'Du', siblingKind: 'maternal' }], 'Halvsyskon'],
  ])('siblings %j → %s', (steps, expected) => expect(sv(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm'], 'Farbror'], [['Um', 'Um', 'Df'], 'Faster'], [['Uf', 'Um', 'Dm'], 'Morbror'], [['Uf', 'Uf', 'Df'], 'Moster'],
    [['Um', 'Um', 'Um', 'Dm'], 'Farfars bror'], [['Uf', 'Uf', 'Um', 'Df'], 'Mormors syster'],
    [['Um', 'Um', 'Um', 'Um', 'Dm'], 'Farfars fars bror'],
    [['Um', 'Dm', 'Dm'], 'Brorson'], [['Um', 'Dm', 'Df'], 'Brorsdotter'], [['Uf', 'Df', 'Dm'], 'Systerson'], [['Uf', 'Df', 'Df'], 'Systerdotter'],
    [['Um', 'Dm', 'Df', 'Dm'], 'Brorsdotters son'], [['Um', 'Df', 'Dm', 'Dm', 'Df'], 'Systersons sondotter'],
  ])('aunts, uncles, nieces and nephews %j → %s', (steps, expected) => expect(sv(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm', 'Df'], 'Kusin'],
    [['Um', 'Um', 'Dm', 'Dm', 'Df'], 'Kusins dotter'], [['Uf', 'Um', 'Dm', 'Df', 'Df', 'Dm'], 'Kusins dotterson'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'Fars kusin'], [['Uf', 'Uf', 'Um', 'Um', 'Dm', 'Df'], 'Mormors kusin'],
    [[...line('Um', 3), ...line('Dm', 3)], 'Syssling'],
    [[...line('Um', 3), ...line('Dm', 4)], 'Sysslings son'], [[...line('Uf', 4), ...line('Dm', 3)], 'Mors syssling'],
    [[...line('Um', 4), ...line('Dm', 4)], 'Fyrmänning'],
    [[...line('Um', 12), ...line('Dm', 12)], '12-männing'],
  ])('cousins %j → %s', (steps, expected) => expect(sv(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Make'], [['Sf'], 'Maka'], [['Su'], 'Make/maka'],
    [['Sf', 'Um'], 'Svärfar'], [['Sm', 'Uf'], 'Svärmor'], [['Sm', 'Uu'], 'Svärförälder'],
    [['Df', 'Sm'], 'Svärson'], [['Dm', 'Sf'], 'Svärdotter'], [['Dm', 'Su'], 'Svärbarn'],
    [['Sf', 'Um', 'Dm'], 'Svåger'], [['Um', 'Dm', 'Sf'], 'Svägerska'], [['Um', 'Du', 'Su'], 'Svåger/svägerska'],
    [['Uf', 'Sm'], 'Styvfar'], [['Um', 'Sf'], 'Styvmor'], [['Um', 'Su'], 'Styvförälder'],
    [['Sf', 'Dm'], 'Styvson'], [['Sm', 'Df'], 'Styvdotter'], [['Sm', 'Du'], 'Styvbarn'],
    [['Um', 'Sf', 'Dm'], 'Styvbror'], [['Um', 'Sf', 'Df'], 'Styvsyster'], [['Um', 'Sf', 'Du'], 'Styvsyskon'],
    [[{ at: 'Um', nature: 'step' }], 'Styvfar'],
    [['Um', 'Um', 'Dm', 'Sf'], 'Farbrors maka'], [['Uf', 'Um', 'Df', 'Sm'], 'Mosters make'],
    [['Sf', 'Um', 'Um'], 'Makas farfar'], [['Sm', 'Um', 'Dm', 'Sf'], 'Makes brors maka'],
    [['Um', 'Um', 'Dm', 'Dm', 'Sf'], 'Kusins maka'], [['Dm', 'Uf'], 'Sons mor'],
    [['Sm', 'Sf'], 'Medhustru'],
    [['Um', 'Dm', 'Sf', 'Um', 'Dm', 'Sf'], 'Ingift släkting'],
  ])('by marriage %j → %s', (steps, expected) => expect(sv(...steps)).toBe(expected));

  it.each([
    [[{ at: 'Uf', nature: 'adoptive' }], 'Adoptivmor'], [[{ at: 'Dm', nature: 'adoptive' }], 'Adoptivson'],
    [[{ at: 'Um', nature: 'foster' }], 'Fosterfar'], [[{ at: 'Um', nature: 'guardian' }], 'Far (förmyndarskap)'],
    [[{ at: 'Uf', nature: 'adoptive' }, 'Uf'], 'Mormor (genom adoption)'],
    [['MUf'], 'Mjölkmor'], [['MUf', 'Dm'], 'Mjölkbror'], [['MUf', 'Um', 'Dm'], 'Morbror (mjölksläktskap)'],
  ])('adoption, foster care and milk %j → %s', (steps, expected) => expect(sv(...steps)).toBe(expected));

  it.each([
    [['Uu', 'Um'], 'Farfar/morfar'], [['Um', 'Uu'], 'Farförälder'], [['Uu', 'Uu'], 'Far- eller morförälder'],
    [['Uu', 'Um', 'Uf'], 'Farfars/morfars mor'], [['Du', 'Df'], 'Sondotter/dotterdotter'], [['Dm', 'Du'], 'Barnbarn'],
    [['Du', 'Du', 'Du'], 'Barnbarnsbarn'], [['Du', 'Du', 'Du', 'Du'], 'Barnbarnsbarnbarn'],
    [['Uu', 'Um', 'Dm'], 'Farbror/morbror'], [['Um', 'Um', 'Du'], 'Farbror/faster'], [['Uu', 'Uu', 'Du'], 'Förälders syskon'],
    [['Uu', 'Du', 'Dm'], 'Brorson/systerson'], [['Um', 'Du', 'Du'], 'Syskonbarn'],
    [['Uu', 'Uu', 'Uu', 'Du', 'Du'], 'Förälders kusin'], [['Su', 'Um', 'Um'], 'Makes/makas farfar'],
  ])('unknown gender %j → %s', (steps, expected) => expect(sv(...steps)).toBe(expected));

  it('counts generations when the line gets long', () => {
    expect(sv(...line('Um', 9))).toBe('Anfader 9 generationer bakåt');
    expect(sv(...line('Du', 7))).toBe('Ättling 7 generationer framåt');
    expect(sv(...line('Um', 9), 'Dm')).toBe('Bror till anfader 8 generationer bakåt');
  });

  it('names the reference person and nothing for no path', () => {
    expect(sv()).toBe('Samma person');
    expect(swedishKinshipName(toKinshipPath([]))).toBe('');
    expect(swedishKinshipName({})).toBe('');
  });

  it('names every path of up to 5 steps', () => {
    for (const steps of allPaths(5)) {
      const name = sv(...steps);
      if (!name || /undefined|null/.test(name)) expect(`${steps} → ${name}`).toBe('a name');
    }
  });
});
