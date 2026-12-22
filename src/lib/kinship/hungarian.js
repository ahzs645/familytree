/**
 * Hungarian kinship terms. Every word is kept in three forms: on its own
 * («nagybácsi»), as somebody's («nagybátyja») and as somebody's who owns the
 * next word («nagybátyjának»). A chain runs in the order of the path:
 * «nagybácsi felesége», «férj nagybátyjának felesége».
 */
import { kinshipRuns } from './steps.js';

const PARENT = {
  m: ['apa', 'apja', 'apjának'],
  f: ['anya', 'anyja', 'anyjának'],
  u: ['szülő', 'szülője', 'szülőjének'],
};
const CHILD = {
  m: ['fiú', 'fia', 'fiának'],
  f: ['lány', 'lánya', 'lányának'],
  u: ['gyermek', 'gyermeke', 'gyermekének'],
};
const SPOUSE = {
  m: ['férj', 'férje', 'férjének'],
  f: ['feleség', 'felesége', 'feleségének'],
  u: ['házastárs', 'házastársa', 'házastársának'],
};
const SIBLING = {
  m: ['fiútestvér', 'fiútestvére', 'fiútestvérének'],
  f: ['lánytestvér', 'lánytestvére', 'lánytestvérének'],
  u: ['testvér', 'testvére', 'testvérének'],
};
const UNCLE = {
  m: ['nagybácsi', 'nagybátyja', 'nagybátyjának'],
  f: ['nagynéni', 'nagynénje', 'nagynénjének'],
};
const NEPHEW = {
  m: ['unokaöcs', 'unokaöccse', 'unokaöccsének'],
  f: ['unokahúg', 'unokahúga', 'unokahúgának'],
};
const GRANDCHILD = ['unoka', 'unokája', 'unokájának'];
const COUSIN = ['unokatestvér', 'unokatestvére', 'unokatestvérének'];

const PARENT_IN_LAW = { m: ['após', 'apósa', 'apósának'], f: ['anyós', 'anyósa', 'anyósának'] };
const CHILD_IN_LAW = { m: ['vő', 'veje', 'vejének'], f: ['meny', 'menye', 'menyének'] };
const SIBLING_IN_LAW = { m: ['sógor', 'sógora', 'sógorának'], f: ['sógornő', 'sógornője', 'sógornőjének'] };
const CHILDS_PARENT_IN_LAW = {
  m: ['nász', 'násza', 'nászának'],
  f: ['nászasszony', 'nászasszonya', 'nászasszonyának'],
};

const word = (forms, g) => forms[g] || forms.m.map((form, index) => `${form} vagy ${forms.f[index]}`);
const prefixed = (prefix, forms) => forms.map((form) => prefix + form);

/** The prefix for ancestors and descendants, counted from the grandparents' or grandchildren's generation. */
const GENERATIONS = ['', 'déd', 'ük', 'szép'];
const generation = (n) => GENERATIONS[n] ?? `${n}× déd`;

/** 1 = parents, 2 = grandparents, … */
function ancestor(level, g) {
  if (level === 1) return PARENT[g];
  return prefixed(level === 2 ? 'nagy' : generation(level - 2), PARENT[g]);
}

const descendant = (level, g) => (level === 1 ? CHILD[g] : prefixed(generation(level - 2), GRANDCHILD));

const COUSIN_DEGREES = [null, '', 'másod', 'harmad', 'negyed'];
const cousin = (n) => prefixed(COUSIN_DEGREES[n] ?? `${n}. fokú `, COUSIN);

const lastGender = (steps) => steps[steps.length - 1].g;

/**
 * One word, or two where Hungarian has none: a grandfather's brother is
 * «nagyapa fiútestvére», a cousin's daughter «unokatestvér lánya».
 */
function bloodWords({ ups, downs, steps }) {
  const g = lastGender(steps);
  if (downs === 0) return [ancestor(ups, g)];
  if (ups === 0) return [descendant(downs, g)];
  if (ups === 2 && downs === 1) return [word(UNCLE, g)];
  if (ups === 1 && downs === 2) return [word(NEPHEW, g)];
  const level = Math.min(ups, downs);
  const older = ups - level;
  const younger = downs - level;
  const relative = level === 1 ? SIBLING[younger ? steps[1].g : g] : cousin(level - 1);
  if (older) return [ancestor(older, steps[older - 1].g), relative];
  return younger ? [relative, descendant(younger, g)] : [relative];
}

const WHOLE_PATH = {
  DS: ([, b]) => word(CHILD_IN_LAW, b.g)[0],
  DSU: ([, , c]) => word(CHILDS_PARENT_IN_LAW, c.g)[0],
  UDS: ([, , c]) => word(SIBLING_IN_LAW, c.g)[0],
  USD: () => 'mostohatestvér',
  SS: ([a, b]) => {
    if (a.g === 'm' && b.g === 'f') return 'férj másik felesége';
    if (a.g === 'f' && b.g === 'm') return 'feleség másik férje';
    return null;
  },
};

/** The relatives of a spouse, and step relatives, have a word of their own inside a chain too. */
function wordForTwoRuns(first, second, atStart) {
  if (atStart && first.ups === 1 && first.downs === 0 && second.kind === 'spouse') {
    return prefixed('mostoha', PARENT[second.steps[0].g]);
  }
  if (first.kind !== 'spouse' || second.kind !== 'blood') return null;
  const relative = lastGender(second.steps);
  if (second.ups === 1 && second.downs === 0) return word(PARENT_IN_LAW, relative);
  if (second.ups === 1 && second.downs === 1) return word(SIBLING_IN_LAW, relative);
  if (second.ups === 0 && second.downs === 1) return prefixed('mostoha', CHILD[relative]);
  return null;
}

function chainWords(runs) {
  const words = [];
  for (let index = 0; index < runs.length; index += 1) {
    const joined = runs[index + 1] && wordForTwoRuns(runs[index], runs[index + 1], index === 0);
    if (joined) {
      words.push(joined);
      index += 1;
    } else if (runs[index].kind === 'spouse') {
      words.push(SPOUSE[runs[index].steps[0].g]);
    } else {
      words.push(...bloodWords(runs[index]));
    }
  }
  return words;
}

const MAX_WORDS = 4;

const HALF = { paternal: 'apai féltestvér', maternal: 'anyai féltestvér' };

function plainName({ steps, shape, siblingKind, milk }) {
  const whole = WHOLE_PATH[shape]?.(steps);
  if (whole) return whole;
  if (shape === 'UD' && !milk && HALF[siblingKind]) return HALF[siblingKind];
  const words = chainWords(kinshipRuns(steps));
  if (words.length > MAX_WORDS) return 'házasság révén rokon';
  // Only the last owner takes -nak/-nek, however long the chain is.
  return words.map((forms, index) => {
    if (index === 0) return forms[0];
    return index === words.length - 2 ? forms[2] : forms[1];
  }).join(' ');
}

const MILK = {
  U: { m: 'tejapa', f: 'szoptató anya' },
  D: { m: 'szoptatott fiú', f: 'szoptatott lány', u: 'szoptatott gyermek' },
  UD: { m: 'tejtestvér', f: 'tejtestvér', u: 'tejtestvér' },
};

const milkName = (path) => MILK[path.shape]?.[lastGender(path.steps)] || `${plainName(path)} (tejrokonság)`;

const NATURE = {
  adoptive: 'örökbefogadás révén',
  foster: 'nevelőcsalád révén',
  guardian: 'gyámság',
  other: 'nem megerősített kapcsolat',
};

const ONE_STEP = {
  adoptive: {
    U: { m: 'örökbe fogadó apa', f: 'örökbe fogadó anya', u: 'örökbe fogadó szülő' },
    D: { m: 'örökbe fogadott fiú', f: 'örökbe fogadott lány', u: 'örökbe fogadott gyermek' },
  },
  foster: {
    U: { m: 'nevelőapa', f: 'nevelőanya', u: 'nevelőszülő' },
    D: { m: 'nevelt fiú', f: 'nevelt lány', u: 'nevelt gyermek' },
  },
};

const capitalized = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/** @param {import('./steps.js').KinshipPath} path */
export function hungarianKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Ugyanaz a személy';
  const oneStep = !path.milk && ONE_STEP[path.nature]?.[path.shape]?.[path.steps[0].g];
  if (oneStep) return capitalized(oneStep);
  const name = capitalized(path.milk ? milkName(path) : plainName(path));
  return NATURE[path.nature] ? `${name} (${NATURE[path.nature]})` : name;
}
