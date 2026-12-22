/**
 * Italian kinship terms. Whatever has no word of its own is a chain of
 * genitives, the relative first: «Moglie dello zio», «Cugina di primo grado
 * del padre». «Nipote» is both a grandchild and a nephew or niece, so the way
 * there is added: «Nipote (figlia del fratello)».
 */
import { kinshipRuns } from './steps.js';

const last = (list) => list[list.length - 1];

function genitive(word, feminine) {
  if (/^[aeiou]/.test(word)) return `dell’${word}`;
  if (feminine) return `della ${word}`;
  return /^(z|s[^aeiou])/.test(word) ? `dello ${word}` : `del ${word}`;
}

/** «zio/a» where only the ending differs, «fratello o sorella» otherwise. */
function bothForms(male, female) {
  if (male === female) return male;
  return male.endsWith('o') && female === `${male.slice(0, -1)}a` ? `${male}/a` : `${male} o ${female}`;
}

/** A word and its genitive. Without a neutral word, an unknown gender gets both forms. */
function noun(g, male, female, { neutral = null, tail = '' } = {}) {
  if (g === 'm') return { name: male + tail, of: genitive(male, false) + tail };
  if (g === 'f') return { name: female + tail, of: genitive(female, true) + tail };
  if (neutral) return { name: neutral + tail, of: genitive(neutral, false) + tail };
  return { name: bothForms(male, female) + tail, of: `${genitive(male, false)} o ${genitive(female, true)}${tail}` };
}

const sibling = (g) => noun(g, 'fratello', 'sorella');
const child = (g) => noun(g, 'figlio', 'figlia');
const spouse = (g) => noun(g, 'marito', 'moglie', { neutral: 'coniuge' });

function ancestor(generations, g) {
  if (generations === 1) return noun(g, 'padre', 'madre', { neutral: 'genitore' });
  const prefix = ['', 'bis', 'tris'][generations - 2];
  if (prefix != null) return noun(g, `${prefix}nonno`, `${prefix}nonna`);
  return noun(g, 'antenato', 'antenata', { tail: ` di ${generations}ª generazione` });
}

function descendant(generations, g) {
  if (generations === 1) return child(g);
  const word = ['nipote', 'pronipote', 'trisnipote'][generations - 2];
  if (word) return noun(g, word, word);
  return noun(g, 'discendente', 'discendente', { tail: ` di ${generations}ª generazione` });
}

const DEGREES = ['primo', 'secondo', 'terzo', 'quarto', 'quinto', 'sesto', 'settimo', 'ottavo', 'nono', 'decimo'];

const cousin = (degree, g) => noun(g, 'cugino', 'cugina', { tail: ` di ${DEGREES[degree - 1] || `${degree}º`} grado` });

function chain(nouns) {
  const [head, ...others] = [...nouns].reverse();
  return [head.name, ...others.map((item) => item.of)].join(' ');
}

/** One blood run as nouns in path order: father, then his cousin. */
function bloodNouns({ ups, downs, steps }) {
  const { g } = last(steps);
  if (downs === 0) return [ancestor(ups, g)];
  if (ups === 0) {
    const note = downs === 2 ? chain([child(steps[0].g), child(g)]) : null;
    return [{ ...descendant(downs, g), note }];
  }
  if (ups === 1) {
    if (downs === 1) return [sibling(g)];
    const origin = sibling(steps[1].g);
    if (downs > 4) return [origin, descendant(downs - 1, g)];
    const note = downs === 2 ? chain([origin, child(g)]) : `ramo ${origin.of}`;
    return [{ ...descendant(downs, g), note }];
  }
  if (downs === 1) {
    if (ups === 2) return [noun(g, 'zio', 'zia')];
    if (ups === 3) return [noun(g, 'prozio', 'prozia')];
    return [ancestor(ups - 1, steps[ups - 2].g), sibling(g)];
  }
  const shared = Math.min(ups, downs);
  const nouns = [cousin(shared - 1, steps[ups + shared - 1].g)];
  if (ups > downs) nouns.unshift(ancestor(ups - downs, steps[ups - downs - 1].g));
  if (downs > ups) nouns.push(descendant(downs - ups, g));
  return nouns;
}

const runNouns = (run) => (run.kind === 'spouse' ? [spouse(run.steps[0].g)] : bloodNouns(run));

const siblingInLaw = (steps) => noun(last(steps).g, 'cognato', 'cognata').name;

const WHOLE_PATH = {
  SU: (steps) => noun(last(steps).g, 'suocero', 'suocera').name,
  DS: (steps) => noun(last(steps).g, 'genero', 'nuora').name,
  SUD: siblingInLaw,
  UDS: siblingInLaw,
  US: (steps) => noun(last(steps).g, 'patrigno', 'matrigna').name,
  SD: (steps) => noun(last(steps).g, 'figliastro', 'figliastra').name,
  USD: (steps) => noun(last(steps).g, 'fratellastro', 'sorellastra').name,
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? 'altra moglie del marito' : null),
};

const MAX_RUNS = 3;

const HALF = { paternal: ' da parte di padre', maternal: ' da parte di madre' };

/** @returns {{ name: string, notes: string[] }} */
function plainName({ steps, shape, siblingKind, milk }) {
  const runs = kinshipRuns(steps);
  if (runs.length > MAX_RUNS) return { name: 'parentela acquisita lontana', notes: [] };
  const nouns = runs.flatMap(runNouns);
  const literal = chain(nouns);
  const whole = WHOLE_PATH[shape]?.(steps);
  // «Fratellastro» is also used for a half-brother.
  if (whole) return { name: whole, notes: shape === 'USD' ? [literal] : [] };
  if (shape === 'UD' && !milk && HALF[siblingKind]) return { name: literal + HALF[siblingKind], notes: [] };
  const { note } = last(nouns);
  return { name: literal, notes: note ? [note] : [] };
}

/** The words for one link, parent or child, by gender, and the note for longer paths. */
const NATURE = {
  adoptive: {
    U: { m: 'adottivo', f: 'adottiva', u: 'adottivo' },
    D: { m: 'adottivo', f: 'adottiva', u: 'adottivo/a' },
    note: 'per adozione',
  },
  foster: {
    U: { m: 'affidatario', f: 'affidataria', u: 'affidatario' },
    D: { m: 'in affidamento', f: 'in affidamento', u: 'in affidamento' },
    note: 'in affidamento',
  },
  guardian: { note: 'tutela' },
  other: { note: 'legame non confermato' },
};

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** @param {import('./steps.js').KinshipPath} path */
export function italianKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Stessa persona';
  let { name, notes } = plainName(path);
  if (path.milk) {
    if (/ d(i|el|ella|ello|ell’\S+) /.test(name) || notes.length) notes = [...notes, 'parentela di latte'];
    else name = `${name} di latte`;
  }
  const nature = NATURE[path.nature];
  const words = path.steps.length === 1 ? nature?.[path.shape] : null;
  if (words) name = `${name} ${words[path.steps[0].g]}`;
  else if (nature) notes = [...notes, nature.note];
  return capital(notes.length ? `${name} (${notes.join(', ')})` : name);
}
