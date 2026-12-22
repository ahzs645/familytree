/**
 * French kinship terms. Whatever has no word of its own is a chain of
 * genitives, the relative first: «Femme de l’oncle», «Cousin germain du père».
 * "Removed" cousins are named that way too, as French has no degrees for them.
 */
import { kinshipRuns } from './steps.js';

const last = (list) => list[list.length - 1];

function genitive(word, feminine) {
  if (/^[aeéioœu]/.test(word)) return `de l’${word}`;
  return feminine ? `de la ${word}` : `du ${word}`;
}

/** A word and its genitive. Without a neutral word, an unknown gender gets both forms. */
function noun(g, male, female, neutral = null) {
  if (g === 'm') return { name: male, of: genitive(male, false) };
  if (g === 'f') return { name: female, of: genitive(female, true) };
  if (neutral) return { name: neutral, of: genitive(neutral, false) };
  return { name: `${male} ou ${female}`, of: `${genitive(male, false)} ou ${genitive(female, true)}` };
}

const great = (n) => (n > 2 ? `${n}× arrière-` : 'arrière-'.repeat(Math.max(n, 0)));

const sibling = (g) => noun(g, 'frère', 'sœur');
const spouse = (g) => noun(g, 'mari', 'femme', 'conjoint');

function ancestor(generations, g) {
  if (generations === 1) return noun(g, 'père', 'mère', 'parent');
  const prefix = great(generations - 2);
  return noun(g, `${prefix}grand-père`, `${prefix}grand-mère`, `${prefix}grand-parent`);
}

function descendant(generations, g) {
  if (generations === 1) return noun(g, 'fils', 'fille', 'enfant');
  const prefix = great(generations - 2);
  return noun(g, `${prefix}petit-fils`, `${prefix}petite-fille`, `${prefix}petit-enfant`);
}

function cousin(degree, g) {
  const [male, female, both] = degree === 1 ? ['cousin germain', 'cousine germaine', 'cousin(e) germain(e)']
    : degree === 2 ? ['cousin issu de germain', 'cousine issue de germain', 'cousin(e) issu(e) de germain']
      : ['cousin', 'cousine', 'cousin(e)'].map((word) => `${word} au ${degree}e degré`);
  const result = noun(g, male, female);
  return g === 'u' ? { ...result, name: both } : result;
}

/** One blood run as nouns in path order: father, then his cousin. */
function bloodNouns({ ups, downs, steps }) {
  const { g } = last(steps);
  if (downs === 0) return [ancestor(ups, g)];
  if (ups === 0) return [descendant(downs, g)];
  if (ups === 1 && downs === 1) return [sibling(g)];
  if (downs === 1) {
    const prefix = ups === 2 ? '' : `${great(ups - 3)}grand-`;
    return [noun(g, `${prefix}oncle`, `${prefix}tante`)];
  }
  if (ups === 1) {
    if (downs === 2) return [noun(g, 'neveu', 'nièce')];
    const prefix = great(downs - 3);
    return [noun(g, `${prefix}petit-neveu`, `${prefix}petite-nièce`)];
  }
  const shared = Math.min(ups, downs);
  const nouns = [cousin(shared - 1, steps[ups + shared - 1].g)];
  if (ups > downs) nouns.unshift(ancestor(ups - downs, steps[ups - downs - 1].g));
  if (downs > ups) nouns.push(descendant(downs - ups, g));
  return nouns;
}

const runNouns = (run) => (run.kind === 'spouse' ? [spouse(run.steps[0].g)] : bloodNouns(run));

function chain(nouns) {
  const [head, ...others] = [...nouns].reverse();
  return [head.name, ...others.map((item) => item.of)].join(' ');
}

const siblingInLaw = (steps) => noun(last(steps).g, 'beau-frère', 'belle-sœur').name;

const WHOLE_PATH = {
  SU: (steps) => noun(last(steps).g, 'beau-père', 'belle-mère', 'beau-parent').name,
  DS: (steps) => noun(last(steps).g, 'gendre', 'belle-fille').name,
  SUD: siblingInLaw,
  UDS: siblingInLaw,
  US: (steps) => noun(last(steps).g, 'beau-père', 'belle-mère', 'beau-parent').name,
  SD: (steps) => noun(last(steps).g, 'beau-fils', 'belle-fille').name,
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? 'co-épouse' : null),
};

/** «Beau-père» is also the father-in-law, so step relatives say how they are related. */
const EXPLAINED = new Set(['US', 'SD']);

const MAX_RUNS = 3;

const HALF = { paternal: 'côté paternel', maternal: 'côté maternel' };

/** @returns {{ name: string, notes: string[] }} */
function plainName({ steps, shape, siblingKind, milk }) {
  const runs = kinshipRuns(steps);
  if (runs.length > MAX_RUNS) return { name: 'parenté éloignée par alliance', notes: [] };
  const literal = chain(runs.flatMap(runNouns));
  const whole = WHOLE_PATH[shape]?.(steps);
  if (whole) return { name: whole, notes: EXPLAINED.has(shape) ? [literal] : [] };
  if (shape === 'UD' && !milk && HALF[siblingKind]) {
    return { name: noun(last(steps).g, 'demi-frère', 'demi-sœur').name, notes: [HALF[siblingKind]] };
  }
  return { name: literal, notes: [] };
}

/** The words for one link, parent or child, and the note for longer paths. */
const NATURE = {
  adoptive: { U: ['adoptif', 'adoptive'], D: ['adoptif', 'adoptive'], note: 'par adoption' },
  foster: { U: ['d’accueil', 'd’accueil'], D: ['placé', 'placée'], note: 'famille d’accueil' },
  guardian: { note: 'tutelle' },
  other: { note: 'lien non confirmé' },
};

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** @param {import('./steps.js').KinshipPath} path */
export function frenchKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Même personne';
  let { name, notes } = plainName(path);
  if (path.milk) {
    if (/ (de|du|au) /.test(name) || notes.length) notes = [...notes, 'parenté de lait'];
    else name = `${name} de lait`;
  }
  const nature = NATURE[path.nature];
  const words = path.steps.length === 1 ? nature?.[path.shape] : null;
  if (words) name = `${name} ${words[path.steps[0].g === 'f' ? 1 : 0]}`;
  else if (nature) notes = [...notes, nature.note];
  return capital(notes.length ? `${name} (${notes.join(', ')})` : name);
}
