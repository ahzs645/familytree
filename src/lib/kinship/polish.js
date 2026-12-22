/**
 * Polish kinship terms. The father's and the mother's side have their own
 * words (stryj/wuj, bratanek/siostrzeniec, brat stryjeczny/wujeczny/cioteczny);
 * where Polish has no single word everybody knows, the name is a chain of
 * genitives, last person first: «brat dziadka», «żona brata męża».
 *
 * Every term is kept as [nominative, genitive] in lower case; the finished
 * name gets its capital at the end.
 */
import { kinshipRuns } from './steps.js';

const pick = (g, male, female, neutral) => (g === 'm' ? male : g === 'f' ? female : neutral);

/** «brat/siostra», in both cases */
const either = (...terms) => [0, 1].map((i) => [...new Set(terms.map((term) => term[i]))].join('/'));

/** «brat» + «dziadek» → «brat dziadka» */
const of = (term, owner) => term.map((form) => `${form} ${owner[1]}`);

const FATHER = ['ojciec', 'ojca'];
const MOTHER = ['matka', 'matki'];
const PARENT = ['rodzic', 'rodzica'];
const SON = ['syn', 'syna'];
const DAUGHTER = ['córka', 'córki'];
const CHILD = ['dziecko', 'dziecka'];
const BROTHER = ['brat', 'brata'];
const SISTER = ['siostra', 'siostry'];
const GRANDFATHER = ['dziadek', 'dziadka'];
const GRANDMOTHER = ['babcia', 'babci'];
const GRANDSON = ['wnuk', 'wnuka'];
const GRANDDAUGHTER = ['wnuczka', 'wnuczki'];
const FATHERS_BROTHER = ['stryj', 'stryja'];
const MOTHERS_BROTHER = ['wuj', 'wuja'];
const AUNT = ['ciotka', 'ciotki'];
const BROTHERS_SON = ['bratanek', 'bratanka'];
const BROTHERS_DAUGHTER = ['bratanica', 'bratanicy'];
const SISTERS_SON = ['siostrzeniec', 'siostrzeńca'];
const SISTERS_DAUGHTER = ['siostrzenica', 'siostrzenicy'];
const COUSIN_M = ['kuzyn', 'kuzyna'];
const COUSIN_F = ['kuzynka', 'kuzynki'];
const HUSBAND = ['mąż', 'męża'];
const WIFE = ['żona', 'żony'];
const STEPFATHER = ['ojczym', 'ojczyma'];
const STEPMOTHER = ['macocha', 'macochy'];

/** pradziadek, prapradziadek, then «3× pradziadek» */
const withPra = (n, term) => {
  const prefix = n > 2 ? `${n}× pra` : 'pra'.repeat(n);
  return term.map((form) => prefix + form);
};

const sibling = (g) => pick(g, BROTHER, SISTER, either(BROTHER, SISTER));
const spouse = (g) => pick(g, HUSBAND, WIFE, either(HUSBAND, WIFE));

function ancestor(n, g) {
  if (n === 1) return pick(g, FATHER, MOTHER, PARENT);
  const [m, f] = [GRANDFATHER, GRANDMOTHER].map((term) => withPra(n - 2, term));
  return pick(g, m, f, either(m, f));
}

function descendant(n, g) {
  if (n === 1) return pick(g, SON, DAUGHTER, CHILD);
  const [m, f] = [GRANDSON, GRANDDAUGHTER].map((term) => withPra(n - 2, term));
  return pick(g, m, f, either(m, f));
}

function parentsSibling(parent, g) {
  const uncle = pick(parent, FATHERS_BROTHER, MOTHERS_BROTHER, either(FATHERS_BROTHER, MOTHERS_BROTHER));
  return pick(g, uncle, AUNT, either(uncle, AUNT));
}

function siblingsChild(link, g) {
  if (link === 'u' && g === 'u') return of(CHILD, sibling('u'));
  const nephew = pick(link, BROTHERS_SON, SISTERS_SON, either(BROTHERS_SON, SISTERS_SON));
  const niece = pick(link, BROTHERS_DAUGHTER, SISTERS_DAUGHTER, either(BROTHERS_DAUGHTER, SISTERS_DAUGHTER));
  return pick(g, nephew, niece, either(nephew, niece));
}

/** Cousins of the same generation: `steps` goes up and down equally far. */
function cousin(steps) {
  const { g } = steps[steps.length - 1];
  const degree = steps.length / 2 - 1;
  const plain = pick(g, COUSIN_M, COUSIN_F, either(COUSIN_M, COUSIN_F));
  if (degree > 1) return plain.map((form) => `${form} ${degree}. stopnia`);
  const [parent, , uncle] = steps.map((step) => step.g);
  const line = uncle === 'f' ? 'ciotecz' : uncle === 'm' ? pick(parent, 'stryjecz', 'wujecz', null) : null;
  if (!line || g === 'u') return plain;
  return g === 'm' ? [`brat ${line}ny`, `brata ${line}nego`] : [`siostra ${line}na`, `siostry ${line}nej`];
}

function bloodTerm({ ups, downs, steps }) {
  const { g } = steps[steps.length - 1];
  if (downs === 0) return ancestor(ups, g);
  if (ups === 0) return descendant(downs, g);
  if (ups === 1 && downs === 1) return sibling(g);
  if (ups === 2 && downs === 1) return parentsSibling(steps[0].g, g);
  if (downs === 1) return of(sibling(g), ancestor(ups - 1, steps[ups - 2].g));
  if (ups === 1 && downs === 2) return siblingsChild(steps[1].g, g);
  if (ups === 1) return of(descendant(downs - 1, g), sibling(steps[1].g));
  const apart = Math.abs(ups - downs);
  if (ups > downs) return of(cousin(steps.slice(apart)), ancestor(apart, steps[apart - 1].g));
  const same = cousin(steps.slice(0, 2 * ups));
  return apart ? of(descendant(apart, g), same) : same;
}

const siblingInLaw = (g) => pick(g, 'szwagier', 'szwagierka', 'szwagier/szwagierka');
const stepParent = (g) => pick(g, STEPFATHER, STEPMOTHER, either(STEPFATHER, STEPMOTHER));

const WHOLE_PATH = {
  SU: ([, b]) => pick(b.g, 'teść', 'teściowa', 'teść/teściowa'),
  DS: ([, b]) => pick(b.g, 'zięć', 'synowa', 'zięć/synowa'),
  SUD: ([, , c]) => siblingInLaw(c.g),
  UDS: ([, b, c]) => (b.g === 'm' && c.g === 'f' ? 'bratowa' : siblingInLaw(c.g)),
  US: ([, b]) => stepParent(b.g)[0],
  SD: ([, b]) => pick(b.g, 'pasierb', 'pasierbica', 'pasierb/pasierbica'),
  // «Brat przyrodni» shares a parent, so a step-sibling is named by the step-parent.
  USD: ([, b, c]) => of(descendant(1, c.g), stepParent(b.g))[0],
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? 'współżona' : null),
  UUDS: ([a, , c, d]) => (c.g === 'm' && d.g === 'f' ? pick(a.g, 'stryjenka', 'wujenka', null) : null),
};

const HALF_SIBLING = { m: 'brat przyrodni', f: 'siostra przyrodnia', u: 'brat przyrodni/siostra przyrodnia' };

/** «Żona brata męża» still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName({ steps, shape, siblingKind, milk }) {
  const whole = WHOLE_PATH[shape]?.(steps);
  if (whole) return whole;
  const runs = kinshipRuns(steps);
  if (shape === 'UD' && !milk && (siblingKind === 'paternal' || siblingKind === 'maternal')) return HALF_SIBLING[steps[1].g];
  if (runs.length > MAX_RUNS) return 'dalekie powinowactwo';
  return runs
    .map((run) => (run.kind === 'spouse' ? spouse(run.steps[0].g) : bloodTerm(run)))
    .reduce((owner, term) => of(term, owner))[0];
}

/** «Brat mleczny», but «brat dziadka (pokrewieństwo mleczne)». */
function milkName({ steps, shape }, name) {
  if (shape.includes('S') || /[ /]/.test(name)) return `${name} (pokrewieństwo mleczne)`;
  const { g } = steps[steps.length - 1];
  return `${name} ${name === CHILD[0] ? 'mleczne' : g === 'f' ? 'mleczna' : 'mleczny'}`;
}

const NATURE = {
  adoptive: {
    U: (g) => pick(g, 'ojciec adopcyjny', 'matka adopcyjna', 'rodzic adopcyjny'),
    D: (g) => pick(g, 'adoptowany syn', 'adoptowana córka', 'adoptowane dziecko'),
    note: 'adopcja',
  },
  foster: {
    U: (g) => pick(g, 'ojciec zastępczy', 'matka zastępcza', 'rodzic zastępczy'),
    D: (g) => `${descendant(1, g)[0]} w rodzinie zastępczej`,
    note: 'rodzina zastępcza',
  },
  guardian: { note: 'opieka prawna' },
  other: { note: 'powiązanie niepotwierdzone' },
};

const capitalized = (name) => name.charAt(0).toUpperCase() + name.slice(1);

/** @param {import('./steps.js').KinshipPath} path */
export function polishKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Ta sama osoba';
  const nature = NATURE[path.nature];
  const single = !path.milk && nature?.[path.shape];
  if (single) return capitalized(single(path.steps[0].g));
  const base = plainName(path);
  const name = path.milk ? milkName(path, base) : base;
  return capitalized(nature ? `${name} (${nature.note})` : name);
}
