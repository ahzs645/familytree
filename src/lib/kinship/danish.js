/**
 * Danish kinship terms. Danish names the side of the family (farbror /
 * morbror), counts back with «olde» and «tip», and reads the rest as a chain
 * of genitives («Farbrors hustru»).
 */
import { kinshipRuns } from './steps.js';

const pick = (g, male, female, neutral) => (g === 'm' ? male : g === 'f' ? female : neutral);

const last = (steps) => steps[steps.length - 1].g;

const genitive = (name) => name.split('/').map((word) => (/[sxz]$/.test(word) ? `${word}'` : `${word}s`)).join('/');

const chain = (...names) => names.map((name, index) => (index < names.length - 1 ? genitive(name) : name)).join(' ');

/** oldefar, tipoldefar, tiptipoldefar, then «3 × tipoldefar». */
function greatName(n, word) {
  if (n <= 3) return `${'tip'.repeat(n - 1)}${word}`;
  return `${n - 1} × tip${word}`;
}

function ancestorName(steps) {
  const g = last(steps);
  const n = steps.length;
  if (n === 1) return pick(g, 'far', 'mor', 'forælder');
  if (n > 2) return greatName(n - 2, pick(g, 'oldefar', 'oldemor', 'oldeforælder'));
  const side = pick(steps[0].g, 'far', 'mor', null);
  if (side && g !== 'u') return `${side}${pick(g, 'far', 'mor')}`;
  return pick(g, 'bedstefar', 'bedstemor', 'bedsteforælder');
}

function descendantName(steps) {
  const g = last(steps);
  const n = steps.length;
  if (n === 1) return pick(g, 'søn', 'datter', 'barn');
  if (n > 2) return greatName(n - 2, 'oldebarn');
  const line = pick(steps[0].g, 'sønne', 'datter', null);
  return line && g !== 'u' ? `${line}${pick(g, 'søn', 'datter')}` : 'barnebarn';
}

const siblingName = (g) => pick(g, 'bror', 'søster', 'bror/søster');

function parentSiblingName(side, g) {
  if (side === 'm') return pick(g, 'farbror', 'faster', 'farbror/faster');
  if (side === 'f') return pick(g, 'morbror', 'moster', 'morbror/moster');
  return pick(g, 'onkel', 'tante', 'onkel/tante');
}

/** The number in the word is one more than the degree: a third cousin is a firmenning. */
const MENNING = { 3: 'fir', 4: 'fem', 5: 'seks', 6: 'syv', 7: 'otte', 8: 'ni', 9: 'ti' };

function cousinName(degree, g) {
  if (degree === 1) return pick(g, 'fætter', 'kusine', 'fætter/kusine');
  if (degree === 2) return pick(g, 'grandfætter', 'grandkusine', 'grandfætter/grandkusine');
  return MENNING[degree] ? `${MENNING[degree]}menning` : `${degree + 1}-menning`;
}

function bloodName({ ups, downs, steps }) {
  const g = last(steps);
  if (downs === 0) return ancestorName(steps);
  if (ups === 0) return descendantName(steps);
  if (ups === 1) {
    if (downs === 1) return siblingName(g);
    if (downs === 2) return pick(g, 'nevø', 'niece', 'nevø/niece');
    if (downs === 3) return pick(g, 'grandnevø', 'grandniece', 'grandnevø/grandniece');
    return chain(siblingName(steps[1].g), descendantName(steps.slice(2)));
  }
  if (downs === 1) {
    if (ups === 2) return parentSiblingName(steps[0].g, g);
    if (ups === 3) return pick(g, 'grandonkel', 'grandtante', 'grandonkel/grandtante');
    return chain(ancestorName(steps.slice(0, ups - 1)), siblingName(g));
  }
  // «Fars fætter» and «Fætters søn» are what Danes say for a cousin once removed.
  if (ups > downs) return chain(ancestorName(steps.slice(0, ups - downs)), cousinName(downs - 1, g));
  const cousin = cousinName(ups - 1, steps[2 * ups - 1].g);
  return ups === downs ? cousin : chain(cousin, descendantName(steps.slice(2 * ups)));
}

const spouseName = (g) => pick(g, 'ægtemand', 'hustru', 'ægtefælle');

const siblingInLaw = (steps) => pick(last(steps), 'svoger', 'svigerinde', 'svoger/svigerinde');

const WHOLE_PATH = {
  SU: (steps) => pick(last(steps), 'svigerfar', 'svigermor', 'svigerforælder'),
  DS: (steps) => pick(last(steps), 'svigersøn', 'svigerdatter', 'svigersøn/svigerdatter'),
  SUD: siblingInLaw,
  UDS: siblingInLaw,
  US: (steps) => pick(last(steps), 'stedfar', 'stedmor', 'stedforælder'),
  SD: (steps) => pick(last(steps), 'stedsøn', 'steddatter', 'stedbarn'),
  USD: (steps) => pick(last(steps), 'stedbror', 'stedsøster', 'stedbror/stedsøster'),
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? 'medhustru' : null),
};

/** «Hustrus brors hustru» still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName({ steps, shape, siblingKind, milk }) {
  const whole = WHOLE_PATH[shape]?.(steps);
  if (whole) return whole;
  const runs = kinshipRuns(steps);
  if (runs.length > MAX_RUNS) return 'slægtning gennem ægteskab';
  const name = chain(...runs.map((run) => (run.kind === 'spouse' ? spouseName(run.steps[0].g) : bloodName(run))));
  const half = !milk && (siblingKind === 'paternal' || siblingKind === 'maternal');
  return half ? withPrefix('halv', name) : name;
}

const withPrefix = (prefix, name) => name.split('/').map((word) => `${prefix}${word}`).join('/');

function milkName(name, path) {
  const oneWord = !path.shape.includes('S') && !name.includes(' ');
  return oneWord ? withPrefix('mælke', name) : `${name} (mælkeslægtskab)`;
}

const NATURE = {
  adoptive: ['adoptiv', 'adoption'],
  foster: ['pleje', 'plejeforhold'],
  guardian: [null, 'værgemål'],
  other: [null, 'forbindelse ikke bekræftet'],
};

/** «onkel/tante» becomes «Onkel/Tante»; only the first word is capitalised. */
const capitalised = (name) => name.replace(/^\S+/, (word) => word.split('/').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('/'));

/** @param {import('./steps.js').KinshipPath} path */
export function danishKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Samme person';
  const base = plainName(path);
  const name = path.milk ? milkName(base, path) : base;
  const nature = NATURE[path.nature];
  if (!nature) return capitalised(name);
  return capitalised(path.steps.length === 1 && nature[0] ? withPrefix(nature[0], name) : `${name} (${nature[1]})`);
}
