/**
 * Swedish kinship terms. Swedish names the side of the family all the way up
 * ("farmors far") and down ("dottersons dotter"), so a long line is built from
 * the two-generation words with genitives in between. Cousins count by
 * "männing"; a cousin of another generation reads as "fars kusin" or
 * "kusins son".
 */
import { kinshipRuns } from './steps.js';

const pick = (g, male, female, neutral) => (g === 'm' ? male : g === 'f' ? female : neutral);

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** "farfar/morfar" → "farfars/morfars" */
const genitive = (name) => name.split('/').map((word) => `${word}s`).join('/');

/** Names that count generations or already hold "till" cannot take a genitive. */
const isPhrase = (name) => /\d| till /.test(name);

const of = (owner, name) => (isPhrase(owner) ? `${name} till ${owner}` : `${genitive(owner)} ${name}`);

/** Beyond this many generations the line is counted instead of spelled out. */
const MAX_LINE = 6;

const spouse = (g) => pick(g, 'make', 'maka', 'make/maka');
const parent = (g) => pick(g, 'far', 'mor', 'förälder');
const child = (g) => pick(g, 'son', 'dotter', 'barn');
const sibling = (g) => pick(g, 'bror', 'syster', 'syskon');

function grandparent(a, b) {
  if (b === 'u') return pick(a, 'farförälder', 'morförälder', 'far- eller morförälder');
  return pick(a, `far${parent(b)}`, `mor${parent(b)}`, `far${parent(b)}/mor${parent(b)}`);
}

function grandchild(a, b) {
  if (b === 'u') return 'barnbarn';
  return pick(a, `son${child(b)}`, `dotter${child(b)}`, `son${child(b)}/dotter${child(b)}`);
}

/** Two generations per word: "farfars farmor", "sonsons son". */
function line(steps, one, two) {
  const words = [];
  for (let i = 0; i < steps.length; i += 2) {
    words.push(i + 1 < steps.length ? two(steps[i].g, steps[i + 1].g) : one(steps[i].g));
  }
  return words.reduce(of);
}

function ancestor(steps) {
  if (steps.length <= MAX_LINE) return line(steps, parent, grandparent);
  return `${pick(steps[steps.length - 1].g, 'anfader', 'anmoder', 'ana')} ${steps.length} generationer bakåt`;
}

function descendant(steps) {
  if (steps.length > MAX_LINE) return `ättling ${steps.length} generationer framåt`;
  if (steps.length > 2 && steps.every((step) => step.g === 'u')) {
    // Without genders Swedish strings the word itself together: "barnbarnsbarnbarn".
    const words = Array.from({ length: Math.ceil(steps.length / 2) }, (_, i) => (2 * i + 1 < steps.length ? 'barnbarn' : 'barn'));
    return words.join('s');
  }
  return line(steps, child, grandchild);
}

function parentSibling(side, g) {
  if (g === 'u') return pick(side, 'farbror/faster', 'morbror/moster', 'förälders syskon');
  return pick(side, pick(g, 'farbror', 'faster'), pick(g, 'morbror', 'moster'), pick(g, 'farbror/morbror', 'faster/moster'));
}

function siblingChild(a, g) {
  const ending = pick(g, 'son', 'sdotter', 'sbarn');
  const brother = `bror${ending}`;
  const sister = `syster${child(g)}`;
  return pick(a, brother, sister, g === 'u' ? 'syskonbarn' : `${brother}/${sister}`);
}

const COUSINS = [null, null, 'kusin', 'syssling', 'fyrmänning', 'femmänning', 'sexmänning', 'sjumänning', 'åttamänning', 'niomänning', 'tiomänning'];

const cousin = (generations) => COUSINS[generations] || `${generations}-männing`;

function bloodName({ ups, downs, steps }) {
  const { g } = steps[steps.length - 1];
  if (downs === 0) return ancestor(steps);
  if (ups === 0) return descendant(steps);
  if (ups === 1 && downs === 1) return sibling(g);
  if (ups === 2 && downs === 1) return parentSibling(steps[0].g, g);
  if (downs === 1) return of(ancestor(steps.slice(0, ups - 1)), sibling(g));
  if (ups === 1) {
    const nephew = siblingChild(steps[1].g, steps[2].g);
    return downs === 2 ? nephew : of(nephew, descendant(steps.slice(3)));
  }
  if (ups > downs) return of(ancestor(steps.slice(0, ups - downs)), cousin(downs));
  if (downs > ups) return of(cousin(ups), descendant(steps.slice(2 * ups)));
  return cousin(ups);
}

const siblingInLaw = (steps) => pick(steps[steps.length - 1].g, 'svåger', 'svägerska', 'svåger/svägerska');

const WHOLE_PATH = {
  S: ([a]) => spouse(a.g),
  SU: ([, b]) => `svär${parent(b.g)}`,
  DS: ([, b]) => `svär${child(b.g)}`,
  SUD: siblingInLaw,
  UDS: siblingInLaw,
  US: ([, b]) => `styv${parent(b.g)}`,
  SD: ([, b]) => `styv${child(b.g)}`,
  USD: ([, , c]) => `styv${sibling(c.g)}`,
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? 'medhustru' : null),
};

/** "Makas brors maka" still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName({ steps, shape, siblingKind, milk }) {
  const whole = WHOLE_PATH[shape]?.(steps);
  if (whole) return whole;
  const runs = kinshipRuns(steps);
  if (runs.length > MAX_RUNS) return 'ingift släkting';
  const half = runs.length === 1 && !milk && (siblingKind === 'paternal' || siblingKind === 'maternal');
  const name = runs.map((run) => (run.kind === 'spouse' ? spouse(run.steps[0].g) : bloodName(run))).reduce(of);
  return half ? `halv${name}` : name;
}

/** Prefix for a parent or child, and the note for everyone further away. */
const NATURE = {
  adoptive: ['adoptiv', 'genom adoption'],
  foster: ['foster', 'genom fosterfamilj'],
  guardian: [null, 'förmyndarskap'],
  other: [null, 'obekräftad koppling'],
};

/** @param {import('./steps.js').KinshipPath} path */
export function swedishKinshipName(path) {
  if (!path?.steps) return '';
  if (!path.steps.length) return 'Samma person';
  let name = plainName(path);
  if (path.milk) name = /^(U|D|UD)$/.test(path.shape) ? `mjölk${name}` : `${name} (mjölksläktskap)`;
  const nature = NATURE[path.nature];
  if (nature) name = nature[0] && /^[UD]$/.test(path.shape) ? `${nature[0]}${name}` : `${name} (${nature[1]})`;
  return capitalize(name);
}
