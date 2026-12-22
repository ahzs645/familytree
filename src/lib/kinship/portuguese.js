/**
 * Brazilian Portuguese kinship terms. Cousins are counted by degree, and the
 * generations beside them follow: a parent's cousin is a “tio de 2º grau”, a
 * cousin's child a “sobrinho de 2º grau”. Relatives by marriage without a word
 * of their own read as a chain: “Esposa do tio”.
 *
 * A term is [masculine, feminine]; a third entry is its neutral form.
 */
import { kinshipRuns } from './steps.js';

const SPOUSE = ['marido', 'esposa', 'cônjuge'];
const ANCESTORS = [['pai', 'mãe'], ['avô', 'avó'], ['bisavô', 'bisavó'], ['trisavô', 'trisavó'], ['tetravô', 'tetravó']];
const DESCENDANTS = [['filho', 'filha'], ['neto', 'neta'], ['bisneto', 'bisneta'], ['trineto', 'trineta'], ['tetraneto', 'tetraneta']];
const UNCLES = [['tio', 'tia'], ['tio-avô', 'tia-avó'], ['tio-bisavô', 'tia-bisavó'], ['tio-trisavô', 'tia-trisavó']];
const NEPHEWS = [['sobrinho', 'sobrinha'], ['sobrinho-neto', 'sobrinha-neta'], ['sobrinho-bisneto', 'sobrinha-bisneta'], ['sobrinho-trineto', 'sobrinha-trineta']];

const add = (term, text) => term.map((word) => `${word} ${text}`);
/** Add a word ending in -o that agrees with the term: “avó materna”. */
const agree = ([m, f], word) => [`${m} ${word}`, `${f} ${word.slice(0, -1)}a`];
const nth = (term, n) => add(term, `de ${n}º grau`);

/** Both forms at once, word by word: “primo(a)”, “pai/mãe”. */
function neutral([m, f, own]) {
  if (own) return own;
  const feminine = f.split(' ');
  return m.split(' ').map((word, i) => {
    if (word === feminine[i]) return word;
    return feminine[i] === `${word.slice(0, -1)}a` ? `${word}(a)` : `${word}/${feminine[i]}`;
  }).join(' ');
}

const say = (term, g) => (g === 'm' ? term[0] : g === 'f' ? term[1] : neutral(term));

function of(term, g) {
  if (g === 'm') return `do ${term[0]}`;
  if (g === 'f') return `da ${term[1]}`;
  if (term[2] || term[0] === term[1]) return `do ${term[2] || term[0]}`;
  return `do ${term[0]} ou da ${term[1]}`;
}

function bloodTerm({ ups, downs }) {
  if (!downs) return ANCESTORS[ups - 1] || add(['antepassado', 'antepassada'], `a ${ups} gerações`);
  if (!ups) return DESCENDANTS[downs - 1] || add(['descendente', 'descendente'], `a ${downs} gerações`);
  const degree = Math.min(ups, downs) - 1;
  const apart = Math.abs(ups - downs);
  const cousin = nth(['primo', 'prima'], degree);
  if (!apart) return degree ? cousin : ['irmão', 'irmã'];
  const line = ups > downs ? UNCLES : NEPHEWS;
  const term = line[apart - 1];
  if (!term) return add(degree ? cousin : line[0], `com ${apart} gerações de diferença`);
  return degree ? nth(term, degree + 1) : term;
}

/** “Avó materna”, “tio paterno”, “meio-irmão paterno”. */
function withSide(term, { ups, downs, steps }, siblingKind) {
  if (siblingKind === 'paternal' || siblingKind === 'maternal') {
    return agree(['meio-irmão', 'meia-irmã'], siblingKind === 'paternal' ? 'paterno' : 'materno');
  }
  const side = steps[0].g;
  return ups === 2 && downs < 2 && side !== 'u' ? agree(term, side === 'm' ? 'paterno' : 'materno') : term;
}

const SIBLING_IN_LAW = ['cunhado', 'cunhada'];
const STEP_PARENT = ['padrasto', 'madrasta'];

const WHOLE_PATH = {
  SU: ['sogro', 'sogra'],
  DS: ['genro', 'nora'],
  DSU: ['consogro', 'consogra'],
  SUD: SIBLING_IN_LAW,
  UDS: SIBLING_IN_LAW,
  SUDS: ['concunhado', 'concunhada'],
  US: STEP_PARENT,
  SD: ['enteado', 'enteada'],
};

/** “Pai da esposa do irmão” still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName({ steps, shape, siblingKind, milk }) {
  const { g } = steps[steps.length - 1];
  // A milk mother's husband is not a stepfather, so milk paths are spelled out.
  if (!milk && WHOLE_PATH[shape]) return say(WHOLE_PATH[shape], g);
  // There is no settled word for a stepbrother: “filho da madrasta”.
  if (!milk && shape === 'USD') return `${say(DESCENDANTS[0], g)} ${of(STEP_PARENT, steps[1].g)}`;
  if (shape === 'SS' && steps[0].g === 'm' && g === 'f') return 'coesposa';
  const runs = kinshipRuns(steps);
  if (runs.length > MAX_RUNS) return 'parente por afinidade';
  const terms = runs.map((run) => (run.kind === 'spouse' ? SPOUSE : bloodTerm(run)));
  if (runs.length === 1) return say(runs[0].kind === 'spouse' ? SPOUSE : withSide(terms[0], runs[0], siblingKind), g);
  return terms
    .map((term, i) => (i === terms.length - 1 ? say(term, g) : of(term, runs[i].steps[runs[i].steps.length - 1].g)))
    .reverse()
    .join(' ');
}

const NATURE = {
  adoptive: 'por adoção',
  foster: 'de criação',
  guardian: 'por tutela',
  other: 'vínculo não confirmado',
};

function fullName(path) {
  const { steps, shape, milk, nature } = path;
  if (shape === 'U' || shape === 'D') {
    const term = shape === 'U' ? ANCESTORS[0] : DESCENDANTS[0];
    if (nature === 'adoptive') return say(agree(term, 'adotivo'), steps[0].g);
    if (nature === 'foster') return `${say(term, steps[0].g)} de criação`;
  }
  let name = plainName(path);
  if (milk) name += steps.length <= 3 && !shape.includes('S') ? ' de leite' : ' (parentesco de leite)';
  return NATURE[nature] ? `${name} (${NATURE[nature]})` : name;
}

/** @param {import('./steps.js').KinshipPath} path */
export function portugueseKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Mesma pessoa';
  const name = fullName(path);
  return name[0].toUpperCase() + name.slice(1);
}
