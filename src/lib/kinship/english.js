/**
 * English kinship terms. Blood relationships are always nameable ("2nd Cousin
 * Once Removed"); anything that crosses a marriage has either its own word
 * ("Stepfather") or reads as a chain of possessives ("Uncle's wife").
 */
import { kinshipRuns } from './steps.js';

const pick = (g, male, female, neutral) => (g === 'm' ? male : g === 'f' ? female : neutral);

const greatPrefix = (n) => (n === 1 ? 'Great-' : n > 1 ? `${n}×-Great-` : '');

function ordinal(n) {
  const suffixes = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (suffixes[(v - 20) % 10] || suffixes[v] || suffixes[0]);
}

function cousinName(ups, downs) {
  const removed = Math.abs(ups - downs);
  const base = `${ordinal(Math.min(ups, downs) - 1)} Cousin`;
  if (!removed) return base;
  if (removed === 1) return `${base} Once Removed`;
  if (removed === 2) return `${base} Twice Removed`;
  return `${base} ${removed} Times Removed`;
}

function bloodName({ ups, downs, steps }) {
  const { g } = steps[steps.length - 1];
  if (ups === 1 && downs === 0) return pick(g, 'Father', 'Mother', 'Parent');
  if (ups === 0 && downs === 1) return pick(g, 'Son', 'Daughter', 'Child');
  if (ups === 1 && downs === 1) return pick(g, 'Brother', 'Sister', 'Sibling');
  if (downs === 0) return `${greatPrefix(ups - 2)}${pick(g, 'Grandfather', 'Grandmother', 'Grandparent')}`;
  if (ups === 0) return `${greatPrefix(downs - 2)}${pick(g, 'Grandson', 'Granddaughter', 'Grandchild')}`;
  if (downs === 1) return `${greatPrefix(ups - 2)}${pick(g, 'Uncle', 'Aunt', 'Aunt/Uncle')}`;
  if (ups === 1) return `${greatPrefix(downs - 2)}${pick(g, 'Nephew', 'Niece', 'Niece/Nephew')}`;
  return cousinName(ups, downs);
}

const siblingInLaw = (steps) => pick(steps[steps.length - 1].g, 'Brother-in-law', 'Sister-in-law', 'Sibling-in-law');

const WHOLE_PATH = {
  S: ([a]) => pick(a.g, 'Husband', 'Wife', 'Spouse'),
  SU: ([, b]) => pick(b.g, 'Father-in-law', 'Mother-in-law', 'Parent-in-law'),
  DS: ([, b]) => pick(b.g, 'Son-in-law', 'Daughter-in-law', 'Child-in-law'),
  SUD: siblingInLaw,
  UDS: siblingInLaw,
  US: ([, b]) => pick(b.g, 'Stepfather', 'Stepmother', 'Step-parent'),
  SD: ([, b]) => pick(b.g, 'Stepson', 'Stepdaughter', 'Stepchild'),
  USD: ([, , c]) => pick(c.g, 'Stepbrother', 'Stepsister', 'Step-sibling'),
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? 'Co-wife' : null),
};

/** «Wife's brother's wife» still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName(path) {
  const { steps, shape, siblingKind, milk } = path;
  const whole = WHOLE_PATH[shape]?.(steps);
  if (whole) return whole;
  const runs = kinshipRuns(steps);
  if (runs.length === 1) {
    const half = !milk && (siblingKind === 'paternal' || siblingKind === 'maternal');
    return half ? `Half-${bloodName(runs[0])}` : bloodName(runs[0]);
  }
  if (runs.length > MAX_RUNS) return 'In-law relative';
  const names = runs.map((run) => (run.kind === 'spouse' ? WHOLE_PATH.S(run.steps) : bloodName(run)));
  return names.map((name, index) => (index ? name.toLowerCase() : name)).join("'s ");
}

const NATURE = {
  adoptive: ['Adoptive', 'adoptive'],
  foster: ['Foster', 'foster'],
  guardian: [null, 'guardianship'],
  other: [null, 'link unconfirmed'],
};

/** @param {import('./steps.js').KinshipPath} path */
export function englishKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Same person';
  const base = plainName(path);
  const name = path.milk ? `Milk ${base}` : base;
  const nature = NATURE[path.nature];
  if (!nature) return name;
  return path.steps.length === 1 && nature[0] ? `${nature[0]} ${name}` : `${name} (${nature[1]})`;
}
