/**
 * Norwegian (bokmål) kinship terms. Grandparents carry the side of the family
 * ("farmor"); from there on it is "oldefar", "tippoldefar". Cousins count by
 * "menning"; a cousin of another generation reads as "fars fetter" or
 * "fetterens sønn".
 */
import { kinshipRuns } from './steps.js';

const pick = (g, male, female, neutral) => (g === 'm' ? male : g === 'f' ? female : neutral);

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** "onkelens", "konens", "barnets"; far, mor and søsken go without the article. */
function wordGenitive(word) {
  if (/(far|mor|søsken)$/.test(word)) return `${word}s`;
  if (/barn$/.test(word)) return `${word}ets`;
  return /e$/.test(word) ? `${word}ns` : `${word}ens`;
}

/** After another genitive the article is dropped: "konens brors kone". */
const genitive = (name) => name.split('/').map(name.includes(' ') ? (word) => `${word}s` : wordGenitive).join('/');

const of = (owner, name) => `${genitive(owner)} ${name}`;

const spouse = (g) => pick(g, 'ektemann', 'kone', 'ektefelle');
const parent = (g) => pick(g, 'far', 'mor', 'forelder');
const child = (g) => pick(g, 'sønn', 'datter', 'barn');
const sibling = (g) => pick(g, 'bror', 'søster', 'søsken');

/** "olde", "tippolde", "tipptippolde", then counted: "4× tippolde". */
function great(generations) {
  const tipp = generations - 3;
  return tipp > 3 ? `${tipp}× tippolde` : `${'tipp'.repeat(tipp)}olde`;
}

function ancestor(steps) {
  const { g } = steps[steps.length - 1];
  if (steps.length === 1) return parent(g);
  if (steps.length > 2) return `${great(steps.length)}${parent(g)}`;
  const side = steps[0].g;
  return side === 'u' || g === 'u' ? `beste${parent(g)}` : `${parent(side)}${parent(g)}`;
}

function descendant(steps) {
  const { g } = steps[steps.length - 1];
  if (steps.length === 1) return child(g);
  if (steps.length > 2) return `${great(steps.length)}barn`;
  const side = steps[0].g;
  return side === 'u' || g === 'u' ? 'barnebarn' : `${pick(side, 'sønne', 'datter')}${child(g)}`;
}

const COUSINS = [null, null, null, 'tremenning', 'firmenning', 'femmenning', 'seksmenning', 'sjumenning', 'åttemenning', 'nimenning', 'timenning'];

function cousin(generations, g) {
  if (generations === 2) return pick(g, 'fetter', 'kusine', 'søskenbarn');
  return COUSINS[generations] || `${generations}-menning`;
}

function bloodName({ ups, downs, steps }) {
  const { g } = steps[steps.length - 1];
  if (downs === 0) return ancestor(steps);
  if (ups === 0) return descendant(steps);
  if (ups === 1 && downs === 1) return sibling(g);
  if (ups === 2 && downs === 1) return pick(g, 'onkel', 'tante', 'onkel/tante');
  if (ups === 3 && downs === 1) return pick(g, 'grandonkel', 'grandtante', 'grandonkel/grandtante');
  if (downs === 1) return of(ancestor(steps.slice(0, ups - 1)), sibling(g));
  if (ups === 1 && downs === 2) return pick(g, 'nevø', 'niese', 'nevø/niese');
  if (ups === 1 && downs === 3) return pick(g, 'grandnevø', 'grandniese', 'grandnevø/grandniese');
  if (ups === 1) return of(sibling(steps[1].g), descendant(steps.slice(2)));
  if (ups > downs) return of(ancestor(steps.slice(0, ups - downs)), cousin(downs, g));
  if (downs > ups) return of(cousin(ups, steps[2 * ups - 1].g), descendant(steps.slice(2 * ups)));
  return cousin(ups, g);
}

const siblingInLaw = (steps) => pick(steps[steps.length - 1].g, 'svoger', 'svigerinne', 'svoger/svigerinne');

const WHOLE_PATH = {
  S: ([a]) => spouse(a.g),
  SU: ([, b]) => `sviger${parent(b.g)}`,
  DS: ([, b]) => `sviger${child(b.g)}`,
  SUD: siblingInLaw,
  UDS: siblingInLaw,
  US: ([, b]) => `ste${parent(b.g)}`,
  SD: ([, b]) => `ste${child(b.g)}`,
  USD: ([, , c]) => `ste${sibling(c.g)}`,
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? 'medhustru' : null),
};

/** "Konens brors kone" still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName({ steps, shape, siblingKind, milk }) {
  const whole = WHOLE_PATH[shape]?.(steps);
  if (whole) return whole;
  const runs = kinshipRuns(steps);
  if (runs.length > MAX_RUNS) return 'inngiftet slektning';
  const half = runs.length === 1 && !milk && (siblingKind === 'paternal' || siblingKind === 'maternal');
  const name = runs.map((run) => (run.kind === 'spouse' ? spouse(run.steps[0].g) : bloodName(run))).reduce(of);
  return half ? `halv${name}` : name;
}

/** Prefix for a parent or child, and the note for everyone further away. */
const NATURE = {
  adoptive: ['adoptiv', 'gjennom adopsjon'],
  foster: ['foster', 'gjennom fosterfamilie'],
  guardian: [null, 'vergemål'],
  other: [null, 'ubekreftet kobling'],
};

/** @param {import('./steps.js').KinshipPath} path */
export function norwegianKinshipName(path) {
  if (!path?.steps) return '';
  if (!path.steps.length) return 'Samme person';
  let name = plainName(path);
  if (path.milk) name = /^(U|D|UD)$/.test(path.shape) ? `melke${name}` : `${name} (melkeslektskap)`;
  const nature = NATURE[path.nature];
  if (nature) name = nature[0] && /^[UD]$/.test(path.shape) ? `${nature[0]}${name}` : `${name} (${nature[1]})`;
  return capitalize(name);
}
