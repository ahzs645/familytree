import { describe, expect, it } from 'vitest';
import { hungarianKinshipName } from './hungarian.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const hu = (...steps) => hungarianKinshipName(toKinshipPath(path(...steps)));
const line = (step, n) => Array.from({ length: n }, () => step);

/** Every combination of direction and gender, up to `length` steps. */
function* allPaths(length, kinds = ['Um', 'Uf', 'Uu', 'Dm', 'Df', 'Du', 'Sm', 'Sf', 'Su']) {
  for (const kind of kinds) {
    yield [kind];
    if (length > 1) for (const rest of allPaths(length - 1, kinds)) yield [kind, ...rest];
  }
}

describe('Hungarian terms', () => {
  it.each([
    [['Um'], 'Apa'], [['Uf'], 'Anya'], [['Uu'], 'Szülő'],
    [['Um', 'Um'], 'Nagyapa'], [['Uf', 'Uf'], 'Nagyanya'], [['Um', 'Uu'], 'Nagyszülő'],
    [line('Um', 3), 'Dédapa'], [line('Uf', 3), 'Dédanya'], [line('Um', 4), 'Ükapa'], [line('Uf', 4), 'Ükanya'],
    [line('Um', 5), 'Szépapa'], [line('Um', 6), '4× dédapa'],
    [['Dm'], 'Fiú'], [['Df'], 'Lány'], [['Du'], 'Gyermek'],
    [['Df', 'Dm'], 'Unoka'], [line('Dm', 3), 'Dédunoka'], [line('Df', 4), 'Ükunoka'], [line('Df', 6), '4× dédunoka'],
  ])('direct line %j → %s', (steps, expected) => expect(hu(...steps)).toBe(expected));

  it.each([
    [['Um', 'Dm'], 'Fiútestvér'], [['Um', 'Df'], 'Lánytestvér'], [['Uf', 'Du'], 'Testvér'],
    [['Um', { at: 'Dm', siblingKind: 'full' }], 'Fiútestvér'],
    [['Um', { at: 'Dm', siblingKind: 'paternal' }], 'Apai féltestvér'],
    [['Uf', { at: 'Df', siblingKind: 'maternal' }], 'Anyai féltestvér'],
  ])('siblings %j → %s', (steps, expected) => expect(hu(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm'], 'Nagybácsi'], [['Uf', 'Uf', 'Df'], 'Nagynéni'], [['Uu', 'Um', 'Du'], 'Nagybácsi vagy nagynéni'],
    [['Um', 'Um', 'Um', 'Dm'], 'Nagyapa fiútestvére'], [['Um', 'Uf', 'Um', 'Df'], 'Nagyanya lánytestvére'],
    [[...line('Um', 4), 'Du'], 'Dédapa testvére'],
    [['Um', 'Dm', 'Dm'], 'Unokaöcs'], [['Uf', 'Df', 'Df'], 'Unokahúg'], [['Um', 'Df', 'Du'], 'Unokaöcs vagy unokahúg'],
    [['Um', 'Dm', 'Dm', 'Dm'], 'Fiútestvér unokája'], [['Um', 'Df', 'Dm', 'Df', 'Df'], 'Lánytestvér dédunokája'],
    [['Um', 'Um', 'Dm', 'Dm'], 'Unokatestvér'], [['Uf', 'Um', 'Dm', 'Du'], 'Unokatestvér'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'Apa unokatestvére'], [['Uf', 'Uf', 'Um', 'Dm', 'Df'], 'Anya unokatestvére'],
    [[...line('Um', 4), 'Dm', 'Dm'], 'Nagyapa unokatestvére'],
    [['Um', 'Um', 'Dm', 'Dm', 'Df'], 'Unokatestvér lánya'], [['Um', 'Um', 'Dm', 'Dm', 'Du'], 'Unokatestvér gyermeke'],
    [['Um', 'Um', ...line('Dm', 4)], 'Unokatestvér unokája'],
    [[...line('Um', 3), ...line('Dm', 3)], 'Másodunokatestvér'], [[...line('Um', 4), ...line('Dm', 3)], 'Apa másodunokatestvére'],
    [[...line('Um', 3), ...line('Dm', 4)], 'Másodunokatestvér fia'], [[...line('Um', 4), ...line('Dm', 4)], 'Harmadunokatestvér'],
    [[...line('Um', 7), ...line('Dm', 7)], '6. fokú unokatestvér'],
  ])('side line %j → %s', (steps, expected) => expect(hu(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Férj'], [['Sf'], 'Feleség'], [['Su'], 'Házastárs'],
    [['Sf', 'Um'], 'Após'], [['Sm', 'Uf'], 'Anyós'], [['Su', 'Uu'], 'Após vagy anyós'],
    [['Df', 'Sm'], 'Vő'], [['Dm', 'Sf'], 'Meny'], [['Du', 'Su'], 'Vő vagy meny'],
    [['Sf', 'Um', 'Dm'], 'Sógor'], [['Sm', 'Um', 'Df'], 'Sógornő'], [['Um', 'Df', 'Sm'], 'Sógor'], [['Um', 'Dm', 'Sf'], 'Sógornő'],
    [['Su', 'Um', 'Du'], 'Sógor vagy sógornő'],
    [['Dm', 'Sf', 'Um'], 'Nász'], [['Df', 'Sm', 'Uf'], 'Nászasszony'],
    [['Sm', 'Sf'], 'Férj másik felesége'], [['Sf', 'Sm'], 'Feleség másik férje'],
  ])('by marriage %j → %s', (steps, expected) => expect(hu(...steps)).toBe(expected));

  it.each([
    [['Uf', 'Sm'], 'Mostohaapa'], [['Um', 'Sf'], 'Mostohaanya'], [['Uu', 'Su'], 'Mostohaszülő'],
    [['Sf', 'Dm'], 'Mostohafiú'], [['Sm', 'Df'], 'Mostohalány'], [['Sf', 'Du'], 'Mostohagyermek'],
    [['Um', 'Sf', 'Dm'], 'Mostohatestvér'],
    [[{ at: 'Um', nature: 'step' }], 'Mostohaapa'], [[{ at: 'Df', nature: 'step' }], 'Mostohalány'],
  ])('step relatives %j → %s', (steps, expected) => expect(hu(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm', 'Sf'], 'Nagybácsi felesége'], [['Um', 'Um', 'Du', 'Sf'], 'Nagybácsi vagy nagynéni felesége'],
    [['Sf', 'Um', 'Um'], 'Feleség nagyapja'], [['Sm', 'Um', 'Dm', 'Df'], 'Férj unokahúga'],
    [['Sm', 'Um', 'Dm', 'Sf'], 'Sógor felesége'], [['Um', 'Dm', 'Sf', 'Um'], 'Fiútestvér apósa'],
    [['Um', 'Sf', 'Um'], 'Mostohaanya apja'], [['Dm', 'Uf'], 'Fiú anyja'],
    [['Sm', 'Um', 'Um', 'Dm', 'Sf'], 'Férj nagybátyjának felesége'],
    [['Um', 'Um', 'Um', 'Dm', 'Sf'], 'Nagyapa fiútestvérének felesége'],
    [['Sf', 'Um', 'Um', 'Um', 'Dm', 'Sf'], 'Feleség nagyapja fiútestvérének felesége'],
    [['Sf', 'Um', 'Um', 'Um', 'Dm', 'Sf', 'Um', 'Um'], 'Házasság révén rokon'],
  ])('chain %j → %s', (steps, expected) => expect(hu(...steps)).toBe(expected));

  it.each([
    [[{ at: 'Um', nature: 'adoptive' }], 'Örökbe fogadó apa'], [[{ at: 'Df', nature: 'adoptive' }], 'Örökbe fogadott lány'],
    [[{ at: 'Uf', nature: 'foster' }], 'Nevelőanya'], [[{ at: 'Du', nature: 'foster' }], 'Nevelt gyermek'],
    [[{ at: 'Uf', nature: 'adoptive' }, 'Uf'], 'Nagyanya (örökbefogadás révén)'],
    [[{ at: 'Um', nature: 'guardian' }], 'Apa (gyámság)'], [[{ at: 'Um', nature: 'other' }], 'Apa (nem megerősített kapcsolat)'],
    [['MUf'], 'Szoptató anya'], [['MUm'], 'Tejapa'], [['MDu'], 'Szoptatott gyermek'],
    [['MUf', 'Dm'], 'Tejtestvér'], [['MUf', 'Um', 'Dm'], 'Nagybácsi (tejrokonság)'],
  ])('other links %j → %s', (steps, expected) => expect(hu(...steps)).toBe(expected));

  it('names the same person, and nothing for no path', () => {
    expect(hu()).toBe('Ugyanaz a személy');
    expect(hungarianKinshipName(null)).toBe('');
  });

  it('has a name for every path up to five steps', () => {
    const wrong = [];
    for (const steps of allPaths(5)) {
      const name = hu(...steps);
      if (!name || /undefined|null|NaN|\s\s|^\s|\s$/.test(name)) wrong.push([steps.join(' '), name]);
    }
    expect(wrong).toEqual([]);
  });
});
