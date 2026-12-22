/**
 * Spanish kinship terms. Spanish has its own word for each of the nearest
 * generations and counts cousins by degree: a parent's cousin is a «tío
 * segundo», a cousin's child a «sobrino segundo». Relatives by marriage without
 * a word of their own read as a chain: «Esposa del tío».
 *
 * A term is [masculine, feminine]; a third entry is its neutral form.
 */
import { kinshipRuns } from './steps.js';

const SPOUSE = ['esposo', 'esposa', 'cónyuge'];
const ANCESTORS = [['padre', 'madre'], ['abuelo', 'abuela'], ['bisabuelo', 'bisabuela'], ['tatarabuelo', 'tatarabuela']];
const DESCENDANTS = [['hijo', 'hija'], ['nieto', 'nieta'], ['bisnieto', 'bisnieta'], ['tataranieto', 'tataranieta'], ['chozno', 'chozna']];
const UNCLE = ['tío', 'tía'];
const NEPHEW = ['sobrino', 'sobrina'];
const OLDER = [null, 'abuelo', 'bisabuelo', 'tatarabuelo'];
const YOUNGER = [null, 'nieto', 'bisnieto', 'tataranieto'];
const ORDINALS = [null, null, 'segundo', 'tercero', 'cuarto', 'quinto', 'sexto', 'séptimo', 'octavo', 'noveno', 'décimo'];

const add = (term, text) => term.map((word) => `${word} ${text}`);
/** Add a word ending in -o that agrees with the term: «tía abuela». */
const agree = ([m, f], word) => [`${m} ${word}`, `${f} ${word.slice(0, -1)}a`];
const nth = (term, n) => (ORDINALS[n] ? agree(term, ORDINALS[n]) : add(term, `de grado ${n}`));

/** Both forms at once, word by word: «tío/a abuelo/a», «padre/madre». */
function neutral([m, f, own]) {
  if (own) return own;
  const feminine = f.split(' ');
  return m.split(' ').map((word, i) => {
    if (word === feminine[i]) return word;
    return feminine[i] === `${word.slice(0, -1)}a` ? `${word}/a` : `${word}/${feminine[i]}`;
  }).join(' ');
}

const say = (term, g) => (g === 'm' ? term[0] : g === 'f' ? term[1] : neutral(term));

function of(term, g) {
  if (g === 'm') return `del ${term[0]}`;
  if (g === 'f') return `de la ${term[1]}`;
  if (term[2] || term[0] === term[1]) return `del ${term[2] || term[0]}`;
  return `del ${term[0]} o la ${term[1]}`;
}

function bloodTerm({ ups, downs }) {
  if (!downs) return ANCESTORS[ups - 1] || add(['antepasado', 'antepasada'], `a ${ups} generaciones`);
  if (!ups) return DESCENDANTS[downs - 1] || add(['descendiente', 'descendiente'], `a ${downs} generaciones`);
  const degree = Math.min(ups, downs) - 1;
  const apart = Math.abs(ups - downs);
  const cousin = degree === 1 ? ['primo hermano', 'prima hermana'] : nth(['primo', 'prima'], degree);
  if (!apart) return degree ? cousin : ['hermano', 'hermana'];
  const base = ups > downs ? UNCLE : NEPHEW;
  const generation = (ups > downs ? OLDER : YOUNGER)[apart - 1];
  if (generation === undefined) return add(degree ? cousin : base, `con ${apart} generaciones de diferencia`);
  const term = generation ? agree(base, generation) : base;
  return degree ? nth(term, degree + 1) : term;
}

/** «Abuela materna», «tío paterno», «medio hermano paterno». */
function withSide(term, { ups, downs, steps }, siblingKind) {
  if (siblingKind === 'paternal' || siblingKind === 'maternal') {
    return agree(['medio hermano', 'media hermana'], siblingKind === 'paternal' ? 'paterno' : 'materno');
  }
  const side = steps[0].g;
  return ups === 2 && downs < 2 && side !== 'u' ? agree(term, side === 'm' ? 'paterno' : 'materno') : term;
}

const SIBLING_IN_LAW = ['cuñado', 'cuñada'];

const WHOLE_PATH = {
  SU: ['suegro', 'suegra'],
  DS: ['yerno', 'nuera'],
  DSU: ['consuegro', 'consuegra'],
  SUD: SIBLING_IN_LAW,
  UDS: SIBLING_IN_LAW,
  SUDS: ['concuñado', 'concuñada'],
  US: ['padrastro', 'madrastra'],
  SD: ['hijastro', 'hijastra'],
  USD: ['hermanastro', 'hermanastra'],
};

/** «Padre de la esposa del hermano» still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName({ steps, shape, siblingKind, milk }) {
  const { g } = steps[steps.length - 1];
  // A milk mother's husband is not a stepfather, so milk paths are spelled out.
  if (!milk && WHOLE_PATH[shape]) return say(WHOLE_PATH[shape], g);
  if (shape === 'SS' && steps[0].g === 'm' && g === 'f') return 'coesposa';
  const runs = kinshipRuns(steps);
  if (runs.length > MAX_RUNS) return 'pariente político';
  const terms = runs.map((run) => (run.kind === 'spouse' ? SPOUSE : bloodTerm(run)));
  if (runs.length === 1) return say(runs[0].kind === 'spouse' ? SPOUSE : withSide(terms[0], runs[0], siblingKind), g);
  return terms
    .map((term, i) => (i === terms.length - 1 ? say(term, g) : of(term, runs[i].steps[runs[i].steps.length - 1].g)))
    .reverse()
    .join(' ');
}

const NATURE = {
  adoptive: 'por adopción',
  foster: 'de acogida',
  guardian: 'por tutela',
  other: 'vínculo sin confirmar',
};

function fullName(path) {
  const { steps, shape, milk, nature } = path;
  if (shape === 'U' || shape === 'D') {
    const term = shape === 'U' ? ANCESTORS[0] : DESCENDANTS[0];
    if (nature === 'adoptive') return say(agree(term, 'adoptivo'), steps[0].g);
    if (nature === 'foster') return `${say(term, steps[0].g)} de acogida`;
  }
  let name = plainName(path);
  if (milk) name += steps.length <= 3 && !shape.includes('S') ? ' de leche' : ' (parentesco de leche)';
  return NATURE[nature] ? `${name} (${NATURE[nature]})` : name;
}

/** @param {import('./steps.js').KinshipPath} path */
export function spanishKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Misma persona';
  const name = fullName(path);
  return name[0].toUpperCase() + name.slice(1);
}
