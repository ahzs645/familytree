/**
 * Finnish kinship terms. Finnish tells setä from eno and builds most other
 * relationships as a chain of genitives («Sedän vaimo», «Isän serkku»). The
 * stem changes in the genitive, so every word carries both of its forms.
 */
import { kinshipRuns } from './steps.js';

const word = (nominative, genitive) => ({ nominative, genitive });

/** «setä/täti», for when the records do not say which. */
const either = (...words) => word(
  words.map((entry) => entry.nominative).join('/'),
  words.map((entry) => entry.genitive).join('/'),
);

/** «sedän» + «vaimo» */
const of = (owner, owned) => word(`${owner.genitive} ${owned.nominative}`, `${owner.genitive} ${owned.genitive}`);

/** «isän» + «isä» written as one word */
const joined = (owner, owned) => word(`${owner.genitive}${owned.nominative}`, `${owner.genitive}${owned.genitive}`);

const FATHER = word('isä', 'isän');
const MOTHER = word('äiti', 'äidin');
const PARENT = word('vanhempi', 'vanhemman');
const SON = word('poika', 'pojan');
const DAUGHTER = word('tytär', 'tyttären');
const CHILD = word('lapsi', 'lapsen');
const BROTHER = word('veli', 'veljen');
const SISTER = word('sisar', 'sisaren');
const SIBLING = word('sisarus', 'sisaruksen');
const FATHERS_BROTHER = word('setä', 'sedän');
const MOTHERS_BROTHER = word('eno', 'enon');
const AUNT = word('täti', 'tädin');
const STEPFATHER = word('isäpuoli', 'isäpuolen');
const STEPMOTHER = word('äitipuoli', 'äitipuolen');
const HALF_BROTHER = word('velipuoli', 'velipuolen');
const HALF_SISTER = word('sisarpuoli', 'sisarpuolen');
const FATHER_IN_LAW = word('appi', 'apen');
const MOTHER_IN_LAW = word('anoppi', 'anopin');
const SON_IN_LAW = word('vävy', 'vävyn');
const DAUGHTER_IN_LAW = word('miniä', 'miniän');
const BROTHER_IN_LAW = word('lanko', 'langon');
const SISTER_IN_LAW = word('käly', 'kälyn');

const pick = (g, male, female, neutral) => (g === 'm' ? male : g === 'f' ? female : neutral);

const last = (steps) => steps[steps.length - 1].g;

const parentWord = (g) => pick(g, FATHER, MOTHER, PARENT);
const childWord = (g) => pick(g, SON, DAUGHTER, CHILD);
const siblingWord = (g) => pick(g, BROTHER, SISTER, SIBLING);

function grandparent([link, target]) {
  if (link.g === 'u') return pick(target.g, word('isoisä', 'isoisän'), word('isoäiti', 'isoäidin'), word('isovanhempi', 'isovanhemman'));
  return target.g === 'u' ? of(parentWord(link.g), PARENT) : joined(parentWord(link.g), parentWord(target.g));
}

function grandchild([link, target]) {
  const knownOrBothUnknown = link.g !== 'u' || target.g === 'u';
  return (knownOrBothUnknown ? joined : of)(childWord(link.g), childWord(target.g));
}

function ancestor(steps) {
  const n = steps.length;
  if (n === 1) return parentWord(steps[0].g);
  if (n === 2) return grandparent(steps);
  if (n === 3) return of(grandparent(steps), parentWord(steps[2].g));
  if (n === 4) return of(grandparent(steps), grandparent(steps.slice(2)));
  const noun = pick(last(steps), word('esi-isä', 'esi-isän'), word('esiäiti', 'esiäidin'), word('esivanhempi', 'esivanhemman'));
  return word(`${n} polven takainen ${noun.nominative}`, `${n} polven takaisen ${noun.genitive}`);
}

function descendant(steps) {
  const n = steps.length;
  if (n === 1) return childWord(steps[0].g);
  if (n === 2) return grandchild(steps);
  if (n === 3) return of(grandchild(steps), childWord(steps[2].g));
  if (n === 4) return of(grandchild(steps), grandchild(steps.slice(2)));
  return word(`${n}. polven jälkeläinen`, `${n}. polven jälkeläisen`);
}

function parentsSibling(side, g) {
  const uncle = pick(side, FATHERS_BROTHER, MOTHERS_BROTHER, either(FATHERS_BROTHER, MOTHERS_BROTHER));
  return pick(g, uncle, AUNT, either(uncle, AUNT));
}

function cousin(degree) {
  if (degree === 1) return word('serkku', 'serkun');
  if (degree === 2) return word('pikkuserkku', 'pikkuserkun');
  return word(`${degree}. serkku`, `${degree}. serkun`);
}

function bloodName({ ups, downs, steps }) {
  const g = last(steps);
  if (downs === 0) return ancestor(steps);
  if (ups === 0) return descendant(steps);
  if (ups === 1) {
    const sibling = siblingWord(steps[1].g);
    if (downs === 1) return sibling;
    // veljenpoika and sisarentytär are single words; the rest is a chain.
    if (downs === 2 && steps[1].g !== 'u' && g !== 'u') return joined(sibling, childWord(g));
    return of(sibling, descendant(steps.slice(2)));
  }
  if (downs === 1) {
    return ups === 2 ? parentsSibling(steps[0].g, g) : of(ancestor(steps.slice(0, ups - 1)), siblingWord(g));
  }
  const base = cousin(Math.min(ups, downs) - 1);
  if (ups > downs) return of(ancestor(steps.slice(0, ups - downs)), base);
  return ups === downs ? base : of(base, descendant(steps.slice(2 * ups)));
}

const spouse = (g) => pick(g, word('aviomies', 'aviomiehen'), word('vaimo', 'vaimon'), word('puoliso', 'puolison'));

const stepParent = (g) => pick(g, STEPFATHER, STEPMOTHER, either(STEPFATHER, STEPMOTHER));

const siblingInLaw = (steps) => pick(last(steps), BROTHER_IN_LAW, SISTER_IN_LAW, either(BROTHER_IN_LAW, SISTER_IN_LAW));

const WHOLE_PATH = {
  SU: (steps) => pick(last(steps), FATHER_IN_LAW, MOTHER_IN_LAW, either(FATHER_IN_LAW, MOTHER_IN_LAW)),
  DS: (steps) => pick(last(steps), SON_IN_LAW, DAUGHTER_IN_LAW, either(SON_IN_LAW, DAUGHTER_IN_LAW)),
  SUD: siblingInLaw,
  UDS: siblingInLaw,
  US: (steps) => stepParent(last(steps)),
  SD: (steps) => pick(last(steps), word('poikapuoli'), word('tytärpuoli'), word('lapsipuoli')),
  // velipuoli is taken by the half-brother, so a stepbrother is spelled out.
  USD: ([, b, c]) => of(stepParent(b.g), childWord(c.g)),
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? word('aviomiehen toinen vaimo') : null),
};

/** «Vaimon veljen vaimo» still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName({ steps, shape, siblingKind, milk }) {
  const whole = WHOLE_PATH[shape]?.(steps);
  if (whole) return whole.nominative;
  if (!milk && (siblingKind === 'paternal' || siblingKind === 'maternal')) {
    return pick(last(steps), HALF_BROTHER, HALF_SISTER, either(HALF_BROTHER, HALF_SISTER)).nominative;
  }
  const runs = kinshipRuns(steps);
  if (runs.length > MAX_RUNS) return 'sukulainen avioliiton kautta';
  return runs
    .map((run) => (run.kind === 'spouse' ? spouse(run.steps[0].g) : bloodName(run)))
    .reduce(of)
    .nominative;
}

/** Two equal vowels meet with a hyphen: kasvatti-isä, but kasvattiäiti. */
const withPrefix = (prefix, name) => name
  .split('/')
  .map((part) => `${prefix}${prefix.endsWith(part[0]) ? '-' : ''}${part}`)
  .join('/');

/** Only the plain words take the prefix: maitoveli, maitoeno, maitoserkku. */
const MILK_PREFIXED = new Set(['U', 'D', 'UD', 'UUD', 'UUDD']);

const NATURE = {
  adoptive: ['adoptio', 'adoptio'],
  foster: ['kasvatti', 'kasvattisuhde'],
  guardian: [null, 'huoltajuus'],
  other: [null, 'vahvistamaton yhteys'],
};

/** «setä/täti» becomes «Setä/Täti»; only the first word is capitalised. */
const capitalised = (name) => name.replace(/^\S+/, (first) => first.split('/').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('/'));

/** @param {import('./steps.js').KinshipPath} path */
export function finnishKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Sama henkilö';
  let name = plainName(path);
  if (path.milk) name = MILK_PREFIXED.has(path.shape) ? withPrefix('maito', name) : `${name} (maitosukulaisuus)`;
  const nature = NATURE[path.nature];
  if (!nature) return capitalised(name);
  return capitalised(path.steps.length === 1 && nature[0] ? withPrefix(nature[0], name) : `${name} (${nature[1]})`);
}
