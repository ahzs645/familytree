/**
 * German kinship terms. Generations beyond the grandparents and grandchildren
 * add "Ur-". A cousin of another generation is written out ("Cousin des
 * Vaters", "Sohn des Cousins"), because German has no "removed", and so is
 * everything past a marriage that has no word of its own ("Ehefrau des Onkels").
 */
import { kinshipRuns } from './steps.js';

const pick = (g, male, female, neutral) => (g === 'm' ? male : g === 'f' ? female : neutral);

/** Halb + "Bruder/Schwester" → "Halbbruder/Halbschwester" */
const prefixed = (prefix, name) => name.split('/').map((word) => prefix + word.toLowerCase()).join('/');

function ur(n, name) {
  if (n <= 0) return name;
  if (n === 1) return prefixed('Ur', name);
  if (n === 2) return prefixed('Urur', name);
  return `${n}× ${name.split('/').map((word) => `Ur-${word}`).join('/')}`;
}

const FEMININE = /(mutter|tochter|schwester|schwägerin|tante|nichte|cousine|enkelin|frau)$/i;

function genitiveWord(word) {
  if (FEMININE.test(word)) return ['der', word];
  if (/neffe$/i.test(word)) return ['des', `${word}n`];
  return ['des', word + (/(sohn|kind|mann)$/i.test(word) ? 'es' : 's')];
}

/** Only the head is declined: "Cousin 2. Grades" → "des Cousins 2. Grades". */
function genitive(name) {
  const [, count, head, rest] = /^(\d+× )?(\S+)(.*)$/.exec(name);
  const words = head.split('/').map((word, index) => {
    const [article, declined] = genitiveWord(word);
    return `${article} ${index ? '' : count || ''}${declined}`;
  });
  return words.join('/') + rest;
}

const of = (owner, name) => `${name} ${genitive(owner)}`;

const spouse = (g) => pick(g, 'Ehemann', 'Ehefrau', 'Ehepartner');
const parent = (g) => pick(g, 'Vater', 'Mutter', 'Elternteil');
const child = (g) => pick(g, 'Sohn', 'Tochter', 'Kind');
const sibling = (g) => pick(g, 'Bruder', 'Schwester', 'Bruder/Schwester');
const siblingInLaw = (steps) => pick(steps[steps.length - 1].g, 'Schwager', 'Schwägerin', 'Schwager/Schwägerin');

function ancestor(generations, g) {
  return generations === 1 ? parent(g) : ur(generations - 2, prefixed('Groß', parent(g)));
}

function descendant(generations, g) {
  return generations === 1 ? child(g) : ur(generations - 2, pick(g, 'Enkel', 'Enkelin', 'Enkelkind'));
}

/** Uncles and nephews: "Onkel", "Großonkel", "Urgroßonkel". */
const collateral = (distance, name) => (distance === 2 ? name : ur(distance - 3, prefixed('Groß', name)));

function cousin(generations, g) {
  const name = pick(g, 'Cousin', 'Cousine', 'Cousin/Cousine');
  return generations === 2 ? name : `${name} ${generations - 1}. Grades`;
}

function bloodName({ ups, downs, steps }) {
  const { g } = steps[steps.length - 1];
  if (downs === 0) return ancestor(ups, g);
  if (ups === 0) return descendant(downs, g);
  if (ups === 1 && downs === 1) return sibling(g);
  if (downs === 1) return collateral(ups, pick(g, 'Onkel', 'Tante', 'Onkel/Tante'));
  if (ups === 1) return collateral(downs, pick(g, 'Neffe', 'Nichte', 'Neffe/Nichte'));
  if (ups > downs) return of(ancestor(ups - downs, steps[ups - downs - 1].g), cousin(downs, g));
  if (downs > ups) return of(cousin(ups, steps[2 * ups - 1].g), descendant(downs - ups, g));
  return cousin(ups, g);
}

const WHOLE_PATH = {
  S: ([a]) => spouse(a.g),
  SU: ([, b]) => prefixed('Schwieger', parent(b.g)),
  DS: ([, b]) => prefixed('Schwieger', child(b.g)),
  SUD: siblingInLaw,
  UDS: siblingInLaw,
};

/** A milk mother's husband is not a stepfather, so milk paths skip these. */
const STEP_PATH = {
  US: ([, b]) => prefixed('Stief', parent(b.g)),
  SD: ([, b]) => prefixed('Stief', child(b.g)),
  USD: ([, , c]) => prefixed('Stief', sibling(c.g)),
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? 'Mitehefrau' : null),
};

/** "Ehefrau des Bruders der Ehefrau" still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName({ steps, shape, siblingKind, milk }) {
  const whole = WHOLE_PATH[shape]?.(steps) || (!milk && STEP_PATH[shape]?.(steps));
  if (whole) return whole;
  const runs = kinshipRuns(steps);
  if (runs.length > MAX_RUNS) return 'Angeheiratete Verwandtschaft';
  const name = runs.map((run) => (run.kind === 'spouse' ? spouse(run.steps[0].g) : bloodName(run))).reduce(of);
  const half = shape === 'UD' && !milk && (siblingKind === 'paternal' || siblingKind === 'maternal');
  return half ? prefixed('Halb', name) : name;
}

/** Prefix for a parent or child, and the note for everyone further away. */
const NATURE = {
  adoptive: ['Adoptiv', 'durch Adoption'],
  foster: ['Pflege', 'durch Pflegefamilie'],
  guardian: [null, 'Vormundschaft'],
  other: [null, 'Verbindung unbestätigt'],
};

/** @param {import('./steps.js').KinshipPath} path */
export function germanKinshipName(path) {
  if (!path?.steps) return '';
  if (!path.steps.length) return 'Dieselbe Person';
  let name = plainName(path);
  if (path.milk) name = /^(U|D|UD)$/.test(path.shape) ? prefixed('Milch', name) : `${name} (Milchverwandtschaft)`;
  const nature = NATURE[path.nature];
  if (!nature) return name;
  return nature[0] && /^[UD]$/.test(path.shape) ? prefixed(nature[0], name) : `${name} (${nature[1]})`;
}
