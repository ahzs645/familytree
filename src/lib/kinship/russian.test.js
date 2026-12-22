import { describe, expect, it } from 'vitest';
import { russianKinshipName } from './russian.js';
import { toKinshipPath } from './steps.js';
import { path } from './testPath.js';

const ru = (...steps) => russianKinshipName(toKinshipPath(path(...steps)));
const line = (step, n) => Array.from({ length: n }, () => step);

/** Every combination of direction and gender, up to `length` steps. */
function* allPaths(length, kinds = ['Um', 'Uf', 'Uu', 'Dm', 'Df', 'Du', 'Sm', 'Sf', 'Su']) {
  for (const kind of kinds) {
    yield [kind];
    if (length > 1) for (const rest of allPaths(length - 1, kinds)) yield [kind, ...rest];
  }
}

describe('Russian terms', () => {
  it.each([
    [['Um'], 'Отец'], [['Uf'], 'Мать'], [['Uu'], 'Родитель'],
    [['Um', 'Um'], 'Дед'], [['Uf', 'Uf'], 'Бабушка'], [['Um', 'Uu'], 'Дед или бабушка'],
    [['Um', 'Um', 'Um'], 'Прадед'], [['Um', 'Um', 'Uf'], 'Прабабушка'],
    [line('Um', 4), 'Прапрадед'], [line('Uf', 4), 'Прапрабабушка'], [line('Um', 7), '5× пра-дед'],
    [['Dm'], 'Сын'], [['Df'], 'Дочь'], [['Du'], 'Ребёнок'],
    [['Df', 'Dm'], 'Внук'], [['Dm', 'Df'], 'Внучка'], [['Dm', 'Du'], 'Внук или внучка'],
    [line('Dm', 3), 'Правнук'], [line('Df', 3), 'Правнучка'], [line('Dm', 4), 'Праправнук'], [line('Df', 4), 'Праправнучка'],
  ])('direct line %j → %s', (steps, expected) => expect(ru(...steps)).toBe(expected));

  it.each([
    [['Um', 'Dm'], 'Брат'], [['Um', 'Df'], 'Сестра'], [['Uf', 'Du'], 'Брат или сестра'],
    [['Um', { at: 'Dm', siblingKind: 'full' }], 'Брат'],
    [['Um', { at: 'Dm', siblingKind: 'paternal' }], 'Единокровный брат'],
    [['Uf', { at: 'Df', siblingKind: 'maternal' }], 'Единоутробная сестра'],
    [['Uf', { at: 'Du', siblingKind: 'maternal' }], 'Единоутробный брат или сестра'],
  ])('siblings %j → %s', (steps, expected) => expect(ru(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm'], 'Дядя'], [['Uf', 'Uf', 'Df'], 'Тётя'], [['Uu', 'Um', 'Du'], 'Дядя или тётя'],
    [['Um', 'Um', 'Um', 'Dm'], 'Двоюродный дед'], [['Um', 'Um', 'Um', 'Df'], 'Двоюродная бабушка'],
    [[...line('Um', 4), 'Dm'], 'Двоюродный прадед'], [[...line('Um', 4), 'Du'], 'Двоюродный прадед или прабабушка'],
    [['Um', 'Dm', 'Dm'], 'Племянник'], [['Uf', 'Df', 'Df'], 'Племянница'], [['Um', 'Df', 'Du'], 'Племянник или племянница'],
    [['Um', 'Dm', 'Dm', 'Dm'], 'Внучатый племянник'], [['Um', 'Dm', 'Dm', 'Df'], 'Внучатая племянница'],
    [['Um', ...line('Dm', 4)], 'Правнучатый племянник'],
    [['Um', 'Um', 'Dm', 'Dm'], 'Двоюродный брат'], [['Uf', 'Um', 'Dm', 'Df'], 'Двоюродная сестра'],
    [['Uf', 'Um', 'Dm', 'Du'], 'Двоюродный брат или сестра'],
    [[...line('Um', 3), 'Dm', 'Dm'], 'Двоюродный дядя'], [[...line('Um', 3), 'Dm', 'Df'], 'Двоюродная тётя'],
    [[...line('Um', 4), 'Dm', 'Dm'], 'Троюродный дед'],
    [['Um', 'Um', ...line('Dm', 3)], 'Двоюродный племянник'], [['Um', 'Um', 'Dm', 'Dm', 'Df'], 'Двоюродная племянница'],
    [['Um', 'Um', ...line('Df', 4)], 'Двоюродная внучатая племянница'],
    [[...line('Um', 3), ...line('Dm', 3)], 'Троюродный брат'], [[...line('Um', 3), ...line('Df', 3)], 'Троюродная сестра'],
    [[...line('Um', 4), ...line('Dm', 3)], 'Троюродный дядя'], [[...line('Um', 3), ...line('Dm', 4)], 'Троюродный племянник'],
    [[...line('Um', 4), ...line('Dm', 4)], 'Четвероюродный брат'], [[...line('Um', 5), ...line('Df', 5)], 'Пятиюродная сестра'],
    [[...line('Um', 12), ...line('Dm', 12)], '12-юродный брат'],
  ])('side line %j → %s', (steps, expected) => expect(ru(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'Муж'], [['Sf'], 'Жена'], [['Su'], 'Супруг(а)'],
    [['Sm', 'Um'], 'Свёкор'], [['Sm', 'Uf'], 'Свекровь'], [['Sf', 'Um'], 'Тесть'], [['Sf', 'Uf'], 'Тёща'],
    [['Sf', 'Uu'], 'Тесть или тёща'], [['Su', 'Um'], 'Тесть или свёкор'], [['Su', 'Uu'], 'Родитель супруга (супруги)'],
    [['Df', 'Sm'], 'Зять'], [['Dm', 'Sf'], 'Невестка'], [['Du', 'Su'], 'Зять или невестка'],
    [['Sm', 'Um', 'Dm'], 'Деверь'], [['Sm', 'Um', 'Df'], 'Золовка'], [['Sf', 'Um', 'Dm'], 'Шурин'], [['Sf', 'Uf', 'Df'], 'Свояченица'],
    [['Su', 'Um', 'Df'], 'Свояченица или золовка'], [['Su', 'Um', 'Du'], 'Брат или сестра супруга (супруги)'],
    [['Um', 'Dm', 'Sf'], 'Жена брата'], [['Um', 'Df', 'Sm'], 'Муж сестры'], [['Um', 'Du', 'Su'], 'Супруг(а) брата или сестры'],
    [['Sf', 'Um', 'Df', 'Sm'], 'Свояк'], [['Sm', 'Um', 'Dm', 'Sf'], 'Жена деверя'], [['Sf', 'Um', 'Dm', 'Sf'], 'Жена шурина'],
    [['Dm', 'Sf', 'Um'], 'Сват'], [['Df', 'Sm', 'Uf'], 'Сватья'],
    [['Sm', 'Sf'], 'Другая жена мужа'], [['Sf', 'Sm'], 'Другой муж жены'],
  ])('by marriage %j → %s', (steps, expected) => expect(ru(...steps)).toBe(expected));

  it.each([
    [['Uf', 'Sm'], 'Отчим'], [['Um', 'Sf'], 'Мачеха'], [['Uu', 'Su'], 'Отчим или мачеха'],
    [['Sf', 'Dm'], 'Пасынок'], [['Sm', 'Df'], 'Падчерица'], [['Sf', 'Du'], 'Пасынок или падчерица'],
    [['Um', 'Sf', 'Dm'], 'Сводный брат'], [['Uf', 'Sm', 'Df'], 'Сводная сестра'], [['Uf', 'Sm', 'Du'], 'Сводный брат или сестра'],
    [[{ at: 'Um', nature: 'step' }], 'Отчим'], [[{ at: 'Df', nature: 'step' }], 'Падчерица'],
  ])('step relatives %j → %s', (steps, expected) => expect(ru(...steps)).toBe(expected));

  it.each([
    [['Um', 'Um', 'Dm', 'Sf'], 'Жена дяди'], [['Um', 'Um', 'Du', 'Sf'], 'Жена дяди или тёти'],
    [['Sf', 'Um', 'Um'], 'Дед жены'], [['Sm', 'Um', 'Dm', 'Df'], 'Племянница мужа'],
    [['Um', 'Dm', 'Sf', 'Um'], 'Тесть брата'], [['Um', 'Sf', 'Um'], 'Отец мачехи'], [['Dm', 'Uf'], 'Мать сына'],
    [['Um', 'Um', 'Dm', 'Df', 'Sm'], 'Муж двоюродной сестры'],
    [['Sm', 'Um', 'Um', 'Dm', 'Sf'], 'Жена дяди мужа'],
    [['Sm', 'Um', 'Um', 'Dm', 'Sf', 'Um', 'Um'], 'Родственник по браку'],
    [['Sm', 'Um', 'Um', 'Dm', 'Sf', 'Um', 'Uf'], 'Родственница по браку'],
  ])('chain %j → %s', (steps, expected) => expect(ru(...steps)).toBe(expected));

  it.each([
    [[{ at: 'Um', nature: 'adoptive' }], 'Отец-усыновитель'], [[{ at: 'Df', nature: 'adoptive' }], 'Удочерённая дочь'],
    [[{ at: 'Uf', nature: 'foster' }], 'Приёмная мать'], [[{ at: 'Du', nature: 'foster' }], 'Приёмный ребёнок'],
    [[{ at: 'Uf', nature: 'adoptive' }, 'Uf'], 'Бабушка (через усыновление)'],
    [[{ at: 'Um', nature: 'guardian' }], 'Отец (опека)'], [[{ at: 'Um', nature: 'other' }], 'Отец (связь не подтверждена)'],
    [['MUf'], 'Кормилица'], [['MUm'], 'Молочный отец'], [['MDf'], 'Молочная дочь'],
    [['MUf', 'Dm'], 'Молочный брат'], [['MUf', 'Df'], 'Молочная сестра'], [['MUf', 'Um', 'Dm'], 'Молочный дядя'],
    [['MUf', 'Dm', 'Sf'], 'Жена брата (по молочному родству)'],
  ])('other links %j → %s', (steps, expected) => expect(ru(...steps)).toBe(expected));

  it('names the same person, and nothing for no path', () => {
    expect(ru()).toBe('Тот же человек');
    expect(russianKinshipName(null)).toBe('');
  });

  it('has a name for every path up to five steps', () => {
    const wrong = [];
    for (const steps of allPaths(5)) {
      const name = ru(...steps);
      if (!name || /undefined|null|NaN|\s\s|^\s|\s$/.test(name)) wrong.push([steps.join(' '), name]);
    }
    expect(wrong).toEqual([]);
  });
});
