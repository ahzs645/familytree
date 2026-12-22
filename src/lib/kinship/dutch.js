/**
 * Dutch kinship terms. "Neef" and "nicht" mean both a cousin and a sibling's
 * child, so cousins are "volle neef" and "achterneef" and a sibling's child
 * says whose child it is. Everything without a word of its own is written out
 * with "van" ("Echtgenote van oom").
 */
import { kinshipRuns } from './steps.js';

const pick = (g, male, female, neutral) => (g === 'm' ? male : g === 'f' ? female : neutral);

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** half + "broer/zus" → "halfbroer/halfzus" */
const prefixed = (prefix, name) => name.split('/').map((word) => prefix + word).join('/');

const of = (owner, name) => `${name} van ${owner}`;

const spouse = (g) => pick(g, 'echtgenoot', 'echtgenote', 'echtgenoot/echtgenote');
const parent = (g) => pick(g, 'vader', 'moeder', 'ouder');
const child = (g) => pick(g, 'zoon', 'dochter', 'kind');
const sibling = (g) => pick(g, 'broer', 'zus', 'broer/zus');
const siblingInLaw = (steps) => pick(steps[steps.length - 1].g, 'zwager', 'schoonzus', 'zwager/schoonzus');

/** Genealogists' names repeat every four generations: oudvader, oudgrootvader… stamvader… edelvader. */
const ANCESTOR_STEMS = ['', 'groot', 'overgroot', 'betovergroot'];
const ANCESTOR_SERIES = ['', 'oud', 'stam', 'edel'];

function ancestor(generations, g) {
  const series = ANCESTOR_SERIES[Math.floor((generations - 1) / 4)];
  if (series === undefined) return `${prefixed('voor', parent(g))} (${generations} generaties terug)`;
  return prefixed(series + ANCESTOR_STEMS[(generations - 1) % 4], parent(g));
}

const DESCENDANT_STEMS = [null, '', 'klein', 'achterklein', 'betachterklein'];

function descendant(generations, g) {
  const stem = DESCENDANT_STEMS[generations];
  return stem === undefined ? `nakomeling (${generations} generaties later)` : prefixed(stem, child(g));
}

function parentSibling(steps, ups, g) {
  const name = pick(g, 'oom', 'tante', 'oom/tante');
  if (ups === 2) return name;
  if (ups === 3) return prefixed('oud', name);
  if (ups === 4) return prefixed('overoud', name);
  return of(ancestor(ups - 1, steps[ups - 2].g), sibling(g));
}

function cousin(generations, g) {
  const name = pick(g, 'neef', 'nicht', 'neef/nicht');
  if (generations === 2) return `volle ${name}`;
  if (generations === 3) return prefixed('achter', name);
  if (generations === 4) return prefixed('achterachter', name);
  return `${generations - 2}× ${prefixed('achter', name)}`;
}

function bloodName({ ups, downs, steps }) {
  const { g } = steps[steps.length - 1];
  if (downs === 0) return ancestor(ups, g);
  if (ups === 0) return descendant(downs, g);
  if (ups === 1 && downs === 1) return sibling(g);
  if (downs === 1) return parentSibling(steps, ups, g);
  if (ups === 1) {
    const line = of(sibling(steps[1].g), descendant(downs - 1, g));
    return downs === 2 ? `${pick(g, 'neef', 'nicht', 'neef/nicht')} (${line})` : line;
  }
  if (ups > downs) return of(ancestor(ups - downs, steps[ups - downs - 1].g), cousin(downs, g));
  if (downs > ups) return of(cousin(ups, steps[2 * ups - 1].g), descendant(downs - ups, g));
  return cousin(ups, g);
}

const WHOLE_PATH = {
  S: ([a]) => spouse(a.g),
  SU: ([, b]) => prefixed('schoon', parent(b.g)),
  DS: ([, b]) => prefixed('schoon', child(b.g)),
  SUD: siblingInLaw,
  UDS: siblingInLaw,
};

/** A milk mother's husband is not a stepfather, so milk paths skip these. */
const STEP_PATH = {
  US: ([, b]) => prefixed('stief', parent(b.g)),
  SD: ([, b]) => prefixed('stief', child(b.g)),
  USD: ([, , c]) => prefixed('stief', sibling(c.g)),
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? 'mede-echtgenote' : null),
};

/** "Echtgenote van broer van echtgenote" still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName({ steps, shape, siblingKind, milk }) {
  const whole = WHOLE_PATH[shape]?.(steps) || (!milk && STEP_PATH[shape]?.(steps));
  if (whole) return whole;
  const runs = kinshipRuns(steps);
  if (runs.length > MAX_RUNS) return 'aangetrouwd familielid';
  const name = runs.map((run) => (run.kind === 'spouse' ? spouse(run.steps[0].g) : bloodName(run))).reduce(of);
  const half = shape === 'UD' && !milk && (siblingKind === 'paternal' || siblingKind === 'maternal');
  return half ? prefixed('half', name) : name;
}

/** Prefix for a parent or child, and the note for everyone further away. */
const NATURE = {
  adoptive: ['adoptie', 'via adoptie'],
  foster: ['pleeg', 'via pleeggezin'],
  guardian: [null, 'voogdij'],
  other: [null, 'verband niet bevestigd'],
};

/** @param {import('./steps.js').KinshipPath} path */
export function dutchKinshipName(path) {
  if (!path?.steps) return '';
  if (!path.steps.length) return 'Dezelfde persoon';
  let name = plainName(path);
  if (path.milk) name = /^(U|D|UD)$/.test(path.shape) ? prefixed('melk', name) : `${name} (melkverwantschap)`;
  const nature = NATURE[path.nature];
  if (nature) name = nature[0] && /^[UD]$/.test(path.shape) ? prefixed(nature[0], name) : `${name} (${nature[1]})`;
  return capitalize(name);
}
