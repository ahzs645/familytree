/**
 * Czech kinship terms. One word where Czech has one (prastrýc, praneteř,
 * švagrová); everything else is a chain of genitives, last person first:
 * «bratranec otce», «manželka bratra manžela».
 *
 * Every term is kept as [nominative, genitive] in lower case; the finished
 * name gets its capital at the end.
 */
import { kinshipRuns } from './steps.js';

const pick = (g, male, female, neutral) => (g === 'm' ? male : g === 'f' ? female : neutral);

/** «strýc/teta», in both cases */
const either = (male, female) => male.map((form, i) => `${form}/${female[i]}`);

/** «syn» + «bratranec» → «syn bratrance» */
const of = (term, owner) => term.map((form) => `${form} ${owner[1]}`);

const FATHER = ['otec', 'otce'];
const MOTHER = ['matka', 'matky'];
const PARENT = ['rodič', 'rodiče'];
const SON = ['syn', 'syna'];
const DAUGHTER = ['dcera', 'dcery'];
const CHILD = ['dítě', 'dítěte'];
const BROTHER = ['bratr', 'bratra'];
const SISTER = ['sestra', 'sestry'];
const SIBLING = ['sourozenec', 'sourozence'];
const GRANDFATHER = ['dědeček', 'dědečka'];
const GRANDMOTHER = ['babička', 'babičky'];
const GRANDPARENT = ['prarodič', 'prarodiče'];
const GRANDSON = ['vnuk', 'vnuka'];
const GRANDDAUGHTER = ['vnučka', 'vnučky'];
const GRANDCHILD = ['vnouče', 'vnoučete'];
const UNCLE = ['strýc', 'strýce'];
const AUNT = ['teta', 'tety'];
const NEPHEW = ['synovec', 'synovce'];
const NIECE = ['neteř', 'neteře'];
const COUSIN_M = ['bratranec', 'bratrance'];
const COUSIN_F = ['sestřenice', 'sestřenice'];
const HUSBAND = ['manžel', 'manžela'];
const WIFE = ['manželka', 'manželky'];

/** pradědeček, prapradědeček, then «3× pradědeček» */
const withPra = (n, term) => {
  const prefix = n > 2 ? `${n}× pra` : 'pra'.repeat(n);
  return term.map((form) => prefix + form);
};

const sibling = (g) => pick(g, BROTHER, SISTER, SIBLING);
const spouse = (g) => pick(g, HUSBAND, WIFE, either(HUSBAND, WIFE));

const ancestor = (n, g) => (n === 1
  ? pick(g, FATHER, MOTHER, PARENT)
  : withPra(n - 2, pick(g, GRANDFATHER, GRANDMOTHER, GRANDPARENT)));

const descendant = (n, g) => (n === 1
  ? pick(g, SON, DAUGHTER, CHILD)
  : withPra(n - 2, pick(g, GRANDSON, GRANDDAUGHTER, GRANDCHILD)));

function sideLine(n, g, male, female) {
  const [m, f] = [male, female].map((term) => withPra(n, term));
  return pick(g, m, f, either(m, f));
}

/** «bratranec otce z 2. kolena»: the degree goes last, or it would seem to be the father's. */
function cousin(degree, g, owner = null) {
  const base = pick(g, COUSIN_M, COUSIN_F, either(COUSIN_M, COUSIN_F));
  const owned = owner ? of(base, owner) : base;
  return degree > 1 ? owned.map((form) => `${form} z ${degree}. kolena`) : owned;
}

function bloodTerm({ ups, downs, steps }) {
  const { g } = steps[steps.length - 1];
  if (downs === 0) return ancestor(ups, g);
  if (ups === 0) return descendant(downs, g);
  if (ups === 1 && downs === 1) return sibling(g);
  if (downs === 1) return sideLine(ups - 2, g, UNCLE, AUNT);
  if (ups === 1) return sideLine(downs - 2, g, NEPHEW, NIECE);
  const degree = Math.min(ups, downs) - 1;
  const apart = Math.abs(ups - downs);
  if (!apart) return cousin(degree, g);
  if (ups > downs) return cousin(degree, g, ancestor(apart, steps[apart - 1].g));
  return of(descendant(apart, g), cousin(degree, steps[2 * ups - 1].g));
}

const siblingInLaw = (steps) => pick(steps[2].g, 'švagr', 'švagrová', 'švagr/švagrová');

const WHOLE_PATH = {
  SU: ([, b]) => pick(b.g, 'tchán', 'tchyně', 'tchán/tchyně'),
  DS: ([, b]) => pick(b.g, 'zeť', 'snacha', 'zeť/snacha'),
  SUD: siblingInLaw,
  UDS: siblingInLaw,
  US: ([, b]) => `nevlastní ${ancestor(1, b.g)[0]}`,
  SD: ([, b]) => `nevlastní ${descendant(1, b.g)[0]}`,
  USD: ([, , c]) => `nevlastní ${sibling(c.g)[0]}`,
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? 'spolumanželka' : null),
};

/** «Manželka bratra manžela» still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName({ steps, shape, siblingKind, milk }) {
  const whole = WHOLE_PATH[shape]?.(steps);
  if (whole) return whole;
  const runs = kinshipRuns(steps);
  // «Nevlastní bratr» can mean both, so half siblings get the exact word.
  if (shape === 'UD' && !milk && (siblingKind === 'paternal' || siblingKind === 'maternal')) {
    const { g } = steps[1];
    return `${g === 'f' ? 'polorodá' : 'polorodý'} ${sibling(g)[0]}`;
  }
  if (runs.length > MAX_RUNS) return 'vzdálené příbuzenství sňatkem';
  return runs
    .map((run) => (run.kind === 'spouse' ? spouse(run.steps[0].g) : bloodTerm(run)))
    .reduce((owner, term) => of(term, owner))[0];
}

/** «Mléčný bratr», but «bratranec otce (mléčné příbuzenství)». */
function milkName({ steps, shape }, name) {
  if (shape.includes('S') || /[ /]/.test(name)) return `${name} (mléčné příbuzenství)`;
  const { g } = steps[steps.length - 1];
  const neuter = name === CHILD[0] || name.endsWith(GRANDCHILD[0]);
  return `${neuter ? 'mléčné' : g === 'f' ? 'mléčná' : 'mléčný'} ${name}`;
}

const NATURE = {
  adoptive: {
    U: (g) => `adoptivní ${ancestor(1, g)[0]}`,
    D: (g) => `adoptivní ${descendant(1, g)[0]}`,
    note: 'adopce',
  },
  foster: {
    U: (g) => pick(g, 'pěstoun', 'pěstounka', 'pěstoun/pěstounka'),
    D: (g) => `${descendant(1, g)[0]} v pěstounské péči`,
    note: 'pěstounská péče',
  },
  guardian: { note: 'poručnictví' },
  other: { note: 'nepotvrzená vazba' },
};

const capitalized = (name) => name.charAt(0).toUpperCase() + name.slice(1);

/** @param {import('./steps.js').KinshipPath} path */
export function czechKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Tatáž osoba';
  const nature = NATURE[path.nature];
  const single = !path.milk && nature?.[path.shape];
  if (single) return capitalized(single(path.steps[0].g));
  const base = plainName(path);
  const name = path.milk ? milkName(path, base) : base;
  return capitalized(nature ? `${name} (${nature.note})` : name);
}
