/**
 * Russian kinship terms. Every word is kept as [nominative, genitive], because
 * a chain puts the last person first and the others in the genitive:
 * «жена дяди», «дед жены». The words for relatives by marriage depend on
 * whose relative it is: a wife's father is «тесть», a husband's «свёкор».
 */
import { kinshipRuns } from './steps.js';

const PARENT = { m: ['отец', 'отца'], f: ['мать', 'матери'], u: ['родитель', 'родителя'] };
const CHILD = { m: ['сын', 'сына'], f: ['дочь', 'дочери'], u: ['ребёнок', 'ребёнка'] };
const SPOUSE = { m: ['муж', 'мужа'], f: ['жена', 'жены'], u: ['супруг(а)', 'супруга (супруги)'] };
const SIBLING = { m: ['брат', 'брата'], f: ['сестра', 'сестры'] };
const GRANDPARENT = { m: ['дед', 'деда'], f: ['бабушка', 'бабушки'] };
const GRANDCHILD = { m: ['внук', 'внука'], f: ['внучка', 'внучки'] };
const UNCLE = { m: ['дядя', 'дяди'], f: ['тётя', 'тёти'] };
const NEPHEW = { m: ['племянник', 'племянника'], f: ['племянница', 'племянницы'] };

const STEP_PARENT = { m: ['отчим', 'отчима'], f: ['мачеха', 'мачехи'] };
const STEP_CHILD = { m: ['пасынок', 'пасынка'], f: ['падчерица', 'падчерицы'] };
const CHILD_IN_LAW = { m: ['зять', 'зятя'], f: ['невестка', 'невестки'] };
const CHILDS_PARENT_IN_LAW = { m: ['сват', 'свата'], f: ['сватья', 'сватьи'] };

/** By the gender of the spouse, then of the relative. */
const PARENT_IN_LAW = {
  m: { m: ['свёкор', 'свёкра'], f: ['свекровь', 'свекрови'] },
  f: { m: ['тесть', 'тестя'], f: ['тёща', 'тёщи'] },
};
const SIBLING_IN_LAW = {
  m: { m: ['деверь', 'деверя'], f: ['золовка', 'золовки'] },
  f: { m: ['шурин', 'шурина'], f: ['свояченица', 'свояченицы'] },
};

const either = (a, b) => a.map((form, index) => `${form} или ${b[index]}`);
const word = (forms, g) => forms[g] || either(forms.m, forms.f);

const adjective = (stem) => ({ m: [`${stem}ый`, `${stem}ого`], f: [`${stem}ая`, `${stem}ой`] });

/** «двоюродный брат», «двоюродная сестра», «двоюродный брат или сестра» */
function described(stem, forms, g) {
  const own = adjective(stem)[g === 'f' ? 'f' : 'm'];
  return word(forms, g).map((form, index) => `${own[index]} ${form}`);
}

const pra = (n) => (n > 3 ? `${n}× пра-` : 'пра'.repeat(Math.max(n, 0)));

function withPra(n, forms) {
  const add = (pair) => pair.map((form) => pra(n) + form);
  return { m: add(forms.m), f: add(forms.f) };
}

const DEGREES = [null, null, 'двою', 'трою', 'четверою', 'пятию', 'шестию', 'семию', 'восьмию', 'девятию', 'десятию'];
const degree = (n) => `${DEGREES[n] || `${n}-ю`}родн`;

const lastGender = (steps) => steps[steps.length - 1].g;

function bloodWord({ ups, downs, steps }) {
  const g = lastGender(steps);
  if (downs === 0) return ups === 1 ? word(PARENT, g) : word(withPra(ups - 2, GRANDPARENT), g);
  if (ups === 0) return downs === 1 ? word(CHILD, g) : word(withPra(downs - 2, GRANDCHILD), g);
  const older = ups - downs;
  if (older === 0) return ups === 1 ? word(SIBLING, g) : described(degree(ups), SIBLING, g);
  if (older === 1) return downs === 1 ? word(UNCLE, g) : described(degree(downs), UNCLE, g);
  // A grandfather's brother is already «двоюродный дед», his cousin «троюродный».
  if (older > 1) return described(degree(downs + 1), withPra(older - 2, GRANDPARENT), g);
  const nephew = older === -1 ? word(NEPHEW, g) : described(`${pra(-older - 2)}внучат`, NEPHEW, g);
  if (ups === 1) return nephew;
  const cousin = adjective(degree(ups))[g === 'f' ? 'f' : 'm'];
  return nephew.map((form, index) => `${cousin[index]} ${form}`);
}

function byMarriage(forms, plain, spouse, relative) {
  if (forms[spouse]) return word(forms[spouse], relative);
  if (relative !== 'u') return either(forms.f[relative], forms.m[relative]);
  return word(plain, 'u').map((form) => `${form} ${SPOUSE.u[1]}`);
}

const WHOLE_PATH = {
  DS: ([, b]) => word(CHILD_IN_LAW, b.g),
  DSU: ([, , c]) => word(CHILDS_PARENT_IN_LAW, c.g),
  USD: ([, , c]) => described('сводн', SIBLING, c.g),
  SUDS: ([a, , c, d]) => (a.g === 'f' && c.g === 'f' && d.g === 'm' ? ['свояк', 'свояка'] : null),
  SS: ([a, b]) => {
    if (a.g === 'm' && b.g === 'f') return ['другая жена мужа'];
    if (a.g === 'f' && b.g === 'm') return ['другой муж жены'];
    return null;
  },
};

/** The relatives of a spouse, and step relatives, have a word of their own inside a chain too. */
function wordForTwoRuns(first, second, atStart) {
  if (atStart && first.ups === 1 && first.downs === 0 && second.kind === 'spouse') {
    return word(STEP_PARENT, second.steps[0].g);
  }
  if (first.kind !== 'spouse' || second.kind !== 'blood') return null;
  const spouse = first.steps[0].g;
  const relative = lastGender(second.steps);
  if (second.ups === 1 && second.downs === 0) return byMarriage(PARENT_IN_LAW, PARENT, spouse, relative);
  if (second.ups === 1 && second.downs === 1) return byMarriage(SIBLING_IN_LAW, SIBLING, spouse, relative);
  if (second.ups === 0 && second.downs === 1) return word(STEP_CHILD, relative);
  return null;
}

function chainWords(runs) {
  const words = [];
  for (let index = 0; index < runs.length; index += 1) {
    const joined = runs[index + 1] && wordForTwoRuns(runs[index], runs[index + 1], index === 0);
    if (joined) {
      words.push(joined);
      index += 1;
    } else {
      words.push(runs[index].kind === 'spouse' ? word(SPOUSE, runs[index].steps[0].g) : bloodWord(runs[index]));
    }
  }
  return words;
}

const MAX_WORDS = 3;

const HALF = { paternal: 'единокровн', maternal: 'единоутробн' };

function plainName({ steps, shape, siblingKind, milk }) {
  const whole = WHOLE_PATH[shape]?.(steps);
  if (whole) return whole[0];
  const g = lastGender(steps);
  if (shape === 'UD' && !milk && HALF[siblingKind]) return described(HALF[siblingKind], SIBLING, g)[0];
  const words = chainWords(kinshipRuns(steps));
  if (words.length > MAX_WORDS) return g === 'f' ? 'родственница по браку' : 'родственник по браку';
  return words.reverse().map((forms, index) => forms[index ? 1 : 0]).join(' ');
}

function milkName(path) {
  if (path.shape === 'U' && path.steps[0].g === 'f') return 'кормилица';
  const name = plainName(path);
  if (kinshipRuns(path.steps).length > 1) return `${name} (по молочному родству)`;
  return `${lastGender(path.steps) === 'f' ? 'молочная' : 'молочный'} ${name}`;
}

const NATURE = {
  adoptive: 'через усыновление',
  foster: 'через приёмную семью',
  guardian: 'опека',
  other: 'связь не подтверждена',
};

const ONE_STEP = {
  adoptive: {
    U: { m: 'отец-усыновитель', f: 'мать-усыновительница', u: 'родитель-усыновитель' },
    D: { m: 'усыновлённый сын', f: 'удочерённая дочь', u: 'усыновлённый ребёнок' },
  },
  foster: {
    U: { m: 'приёмный отец', f: 'приёмная мать', u: 'приёмный родитель' },
    D: { m: 'приёмный сын', f: 'приёмная дочь', u: 'приёмный ребёнок' },
  },
};

const capitalized = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** @param {import('./steps.js').KinshipPath} path */
export function russianKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Тот же человек';
  const oneStep = !path.milk && ONE_STEP[path.nature]?.[path.shape]?.[path.steps[0].g];
  if (oneStep) return capitalized(oneStep);
  const name = capitalized(path.milk ? milkName(path) : plainName(path));
  return NATURE[path.nature] ? `${name} (${NATURE[path.nature]})` : name;
}
