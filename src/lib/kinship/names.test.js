import { describe, expect, it } from 'vitest';
import { relationshipLabel } from '../relationshipPath.js';
import { kinshipName } from './index.js';

const GENDERS = { m: 0, f: 1, u: 2 };
const EDGES = { U: 'parent', D: 'child', S: 'spouse', MU: 'milkParent', MD: 'milkChild' };

/** 'Um Ud…' is unreadable, so: path('Um', 'Df') = my father's daughter. */
function path(...steps) {
  return [
    { recordName: 'me', edgeFromPrev: null, person: { gender: 0 } },
    ...steps.map((step, index) => {
      const spec = typeof step === 'string' ? { at: step } : step;
      const { at, year, ...rest } = spec;
      return {
        recordName: `p${index}`,
        edgeFromPrev: EDGES[at.slice(0, -1)],
        person: { gender: GENDERS[at.slice(-1)], birthDate: year ? String(year) : '' },
        ...rest,
      };
    }),
  ];
}
const ar = (...steps) => kinshipName(path(...steps), 'ar');
const en = (...steps) => kinshipName(path(...steps), 'en');
const vi = (...steps) => kinshipName(path(...steps), 'vi');

describe('relationships that used to be mislabelled in Arabic', () => {
  const label = (...steps) => relationshipLabel(path(...steps), 'ar');

  it('does not call a relative by marriage by the blood term', () => {
    expect(label('Um', 'Sf')).toBe('زوجة الأب');
    expect(label('Sf', 'Um')).toBe('حمو');
    expect(label('Um', 'Dm', 'Sf')).toBe('زوجة الأخ');
  });

  it('names ancestors past the grandparents', () => {
    expect(label('Um', 'Um', 'Um')).toBe('والد الجد');
  });

  it('offers both sides when the linking parent has no recorded gender', () => {
    expect(label('Uu', 'Um', 'Dm')).toBe('عم/خال');
    expect(label('Uu', 'Um', 'Dm', 'Dm')).toBe('ابن عم/خال');
  });
});

describe('Arabic terms', () => {
  it.each([
    [['Um'], 'أب'], [['Uf'], 'أم'], [['Uu'], 'أب/أم'],
    [['Um', 'Um'], 'جد لأب'], [['Uf', 'Um'], 'جد لأم'], [['Uf', 'Uf'], 'جدة لأم'], [['Uu', 'Um'], 'جد'],
    [['Um', 'Um', 'Uf'], 'والدة الجد'], [['Uf', 'Uf', 'Um'], 'والد الجدة'],
    [['Um', 'Um', 'Um', 'Um'], 'جد الجد'], [['Um', 'Um', 'Um', 'Um', 'Um'], 'والد جد الجد'],
    [['Dm'], 'ابن'], [['Df'], 'ابنة'], [['Dm', 'Dm'], 'حفيد'], [['Dm', 'Df'], 'حفيدة'],
    [['Dm', 'Df', 'Dm'], 'ابن الحفيدة'], [['Dm', 'Dm', 'Dm', 'Dm'], 'حفيد الحفيد'],
    [['Um', 'Dm'], 'أخ'], [['Um', 'Df'], 'أخت'], [['Um', 'Du'], 'أخ/أخت'],
  ])('direct line %j → %s', (steps, expected) => expect(ar(...steps)).toBe(expected));

  it('tells full siblings from half siblings', () => {
    expect(ar('Um', { at: 'Dm', siblingKind: 'full' })).toBe('أخ شقيق');
    expect(ar('Um', { at: 'Df', siblingKind: 'full' })).toBe('أخت شقيقة');
    expect(ar('Um', { at: 'Dm', siblingKind: 'paternal' })).toBe('أخ لأب');
    expect(ar('Uf', { at: 'Df', siblingKind: 'maternal' })).toBe('أخت لأم');
  });

  it.each([
    [['Um', 'Um', 'Dm'], 'عم'], [['Um', 'Um', 'Df'], 'عمة'], [['Uf', 'Um', 'Dm'], 'خال'], [['Uf', 'Uf', 'Df'], 'خالة'],
    [['Um', 'Um', 'Dm', 'Dm'], 'ابن عم'], [['Um', 'Um', 'Df', 'Df'], 'ابنة عمة'],
    [['Uf', 'Um', 'Dm', 'Dm'], 'ابن خال'], [['Uf', 'Uf', 'Df', 'Df'], 'ابنة خالة'],
    [['Um', 'Dm', 'Dm'], 'ابن الأخ'], [['Um', 'Df', 'Df'], 'ابنة الأخت'], [['Um', 'Dm', 'Dm', 'Df'], 'ابنة ابن الأخ'],
    [['Um', 'Um', 'Um', 'Dm'], 'عم الأب'], [['Uf', 'Um', 'Um', 'Df'], 'عمة الأم'], [['Um', 'Uf', 'Um', 'Dm'], 'خال الأب'],
    [['Um', 'Um', 'Um', 'Um', 'Dm'], 'عم الجد'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm'], 'ابن عم الأب'], [['Uf', 'Uf', 'Um', 'Df', 'Df'], 'ابنة خالة الأم'],
    [['Um', 'Um', 'Dm', 'Dm', 'Df'], 'ابنة ابن العم'],
    [['Um', 'Um', 'Um', 'Dm', 'Dm', 'Dm'], 'ابن ابن عم الأب'],
    [['Um', 'Um', 'Um', 'Um', 'Dm', 'Dm', 'Dm', 'Dm'], 'حفيد ابن عم الجد'],
  ])('collateral line %j → %s', (steps, expected) => expect(ar(...steps)).toBe(expected));

  it.each([
    [['Sm'], 'زوج'], [['Sf'], 'زوجة'], [['Su'], 'زوج/زوجة'],
    [['Sm', 'Um'], 'حمو'], [['Sm', 'Uf'], 'حماة'],
    [['Uf', 'Sm'], 'زوج الأم'], [['Um', 'Sf'], 'زوجة الأب'], [['Um', 'Sf', 'Dm'], 'ابن زوجة الأب'],
    [['Sm', 'Dm'], 'ابن الزوج (ربيب)'], [['Sf', 'Df'], 'ابنة الزوجة (ربيبة)'],
    [['Dm', 'Sf'], 'كنّة'], [['Df', 'Sm'], 'صهر'], [['Dm', 'Dm', 'Sf'], 'زوجة الحفيد'],
    [['Um', 'Df', 'Sm'], 'زوج الأخت'], [['Sf', 'Um', 'Dm'], 'أخو الزوجة'], [['Sm', 'Um', 'Df'], 'أخت الزوج'],
    [['Um', 'Um', 'Dm', 'Sf'], 'زوجة العم'], [['Uf', 'Um', 'Df', 'Sm'], 'زوج الخالة'],
    [['Um', 'Um', 'Dm', 'Dm', 'Sf'], 'زوجة ابن العم'],
    [['Sf', 'Um', 'Um'], 'جد الزوجة'], [['Sf', 'Um', 'Dm', 'Dm'], 'ابن أخي الزوجة'], [['Sf', 'Um', 'Um', 'Dm'], 'عم الزوجة'],
    [['Um', 'Dm', 'Sf', 'Um'], 'والد زوجة الأخ'],
    [['Sm', 'Um', 'Dm', 'Sf'], 'سلفة'], [['Sf', 'Um', 'Df', 'Sm'], 'عديل'], [['Sf', 'Um', 'Dm', 'Sf'], 'زوجة أخي الزوجة'],
    [['Sm', 'Sf'], 'ضرّة'],
  ])('by marriage %j → %s', (steps, expected) => expect(ar(...steps)).toBe(expected));

  it('marks milk, adoptive and step links', () => {
    expect(ar('MUf')).toBe('أم من الرضاعة');
    expect(ar('MUf', 'Dm')).toBe('أخ من الرضاعة');
    expect(ar('MUf', 'Um', 'Dm')).toBe('خال من الرضاعة');
    expect(ar('MUm', 'Um')).toBe('جد من الرضاعة');
    expect(ar({ at: 'Um', nature: 'adoptive' })).toBe('أب بالتبني');
    expect(ar({ at: 'Um', nature: 'adoptive' }, 'Um')).toBe('جد لأب (بالتبني)');
    expect(ar({ at: 'Um', nature: 'step' })).toBe('زوج الأم');
    expect(ar({ at: 'Dm', nature: 'step' })).toBe('ابن الزوجة (ربيب)');
  });

  it('counts generations once a chain would be unreadable', () => {
    const line = (step, n) => Array.from({ length: n }, () => step);
    expect(ar(...line('Um', 7), ...line('Dm', 7))).toBe('ابن عم من الدرجة السادسة');
    expect(ar(...line('Um', 7), ...line('Dm', 5))).toBe('ابن عم من الدرجة الرابعة (بفارق جيلين)');
    expect(ar(...line('Um', 11))).toBe('جد من الجيل 11');
    expect(ar(...line('Um', 7), ...line('Dm', 7), 'Sf')).toBe('قرابة مصاهرة بعيدة');
  });
});

describe('English terms', () => {
  it.each([
    [['Um'], 'Father'], [['Uu'], 'Parent'], [['Um', 'Um', 'Uf'], 'Great-Grandmother'], [['Um', 'Um', 'Um', 'Um'], '2×-Great-Grandfather'],
    [['Um', 'Um', 'Um', 'Df'], 'Great-Aunt'], [['Uf', 'Dm', 'Du', 'Df'], 'Great-Niece'],
    [['Um', 'Um', 'Dm', 'Dm', 'Df'], '1st Cousin Once Removed'],
    [['Sf'], 'Wife'], [['Su'], 'Spouse'], [['Sf', 'Um'], 'Father-in-law'], [['Um', 'Sf'], 'Stepmother'],
    [['Sf', 'Dm'], 'Stepson'], [['Df', 'Sm'], 'Son-in-law'], [['Um', 'Sf', 'Df'], 'Stepsister'],
    [['Um', 'Um', 'Dm', 'Sf'], "Uncle's wife"], [['Sf', 'Um', 'Um'], "Wife's grandfather"],
    [['Sm', 'Um', 'Dm', 'Sf'], "Husband's brother's wife"],
    [['MUf', 'Df'], 'Milk Sister'],
  ])('%j → %s', (steps, expected) => expect(en(...steps)).toBe(expected));

  it('marks half siblings and adoption', () => {
    expect(en('Um', { at: 'Dm', siblingKind: 'paternal' })).toBe('Half-Brother');
    expect(en('Um', { at: 'Dm', siblingKind: 'full' })).toBe('Brother');
    expect(en({ at: 'Uf', nature: 'adoptive' })).toBe('Adoptive Mother');
    expect(en({ at: 'Uf', nature: 'adoptive' }, 'Uf')).toBe('Grandmother (adoptive)');
  });
});

describe('Vietnamese terms', () => {
  it.each([
    [['Um'], 'cha'], [['Um', 'Uf'], 'bà nội'], [['Uf', 'Um'], 'ông ngoại'], [['Df', 'Dm'], 'cháu ngoại trai'],
    [['Um', 'Dm'], 'anh/em trai'], [['Um', 'Um', 'Dm'], 'chú/bác'], [['Uf', 'Um', 'Dm'], 'cậu'],
    [['Um', 'Um', 'Dm', 'Df'], 'anh/chị/em họ'],
    [['Sf', 'Um'], 'cha vợ'], [['Sm', 'Uf'], 'mẹ chồng'], [['Dm', 'Sf'], 'con dâu'], [['Um', 'Sf'], 'mẹ kế'],
    [['Uf', 'Um', 'Dm', 'Sf'], 'mợ'], [['Sf', 'Um', 'Um'], 'ông nội của vợ'],
  ])('%j → %s', (steps, expected) => expect(vi(...steps)).toBe(expected));

  it('separates elder from younger when birth years allow it', () => {
    const me = (year, ...steps) => {
      const steps_ = path(...steps);
      steps_[0].person.birthDate = String(year);
      return kinshipName(steps_, 'vi');
    };
    expect(me(1990, 'Um', { at: 'Dm', year: 1985 })).toBe('anh trai');
    expect(me(1990, 'Um', { at: 'Df', year: 1995 })).toBe('em gái');
    expect(me(1990, { at: 'Um', year: 1960 }, 'Um', { at: 'Dm', year: 1955 })).toBe('bác');
    expect(me(1990, { at: 'Um', year: 1960 }, 'Um', { at: 'Dm', year: 1965 })).toBe('chú');
  });
});

it('names the reference person themselves and nothing for no path', () => {
  expect(kinshipName(path(), 'ar')).toBe('نفس الشخص');
  expect(kinshipName(path(), 'en')).toBe('Same person');
  expect(kinshipName([], 'ar')).toBe('');
});
