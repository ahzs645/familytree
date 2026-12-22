/**
 * Arabic kinship terms.
 *
 * A path is cut into known terms and joined as a genitive chain, target first:
 * [father][his cousin] → «ابن عم» + «الأب» → «ابن عم الأب». Only the last noun
 * takes «ال», and «أخ» inflects when something follows it («أخو الزوجة», but
 * «زوجة أخي الزوج»), so every term carries its forms rather than one string.
 *
 * Known single words («حماة», «سلفة», «ضرّة»…) are used only when they name the
 * whole path. Inside a chain the plain description is clearer: «والد زوجة الأخ»
 * rather than «حمو الأخ».
 */
import { DOWN, SPOUSE, UP } from './steps.js';

const DAUGHTER = 'ابنة';

/** ind: alone; def: end of a chain; nom: heads the chain; gen: inside it. */
const noun = (ind, { nom = ind, gen = nom, def = `ال${ind}` } = {}) => ({ ind, def, nom, gen });

const FATHER = noun('أب', { nom: 'والد' });
const MOTHER = noun('أم', { nom: 'والدة' });
const BROTHER = noun('أخ', { nom: 'أخو', gen: 'أخي' });
const SISTER = noun('أخت');
const SON = noun('ابن');
const DAUGHTER_NOUN = noun(DAUGHTER);
const GRANDFATHER = noun('جد');
const GRANDMOTHER = noun('جدة');
const GRANDSON = noun('حفيد');
const GRANDDAUGHTER = noun('حفيدة');
const HUSBAND = noun('زوج');
const WIFE = noun('زوجة');

/** An unknown gender offers both words rather than picking one. */
function byGender(g, male, female) {
  if (g === 'm') return [male];
  if (g === 'f') return [female];
  return [male, female];
}

function parentSibling(side, g) {
  const paternal = byGender(g, noun('عم'), noun('عمة'));
  const maternal = byGender(g, noun('خال'), noun('خالة'));
  if (side === 'm') return paternal;
  if (side === 'f') return maternal;
  return [...paternal, ...maternal];
}

const joined = (nouns, form) => nouns.map((entry) => entry[form]).join('/');

const simple = (nouns) => ({
  ind: joined(nouns, 'ind'),
  def: joined(nouns, 'def'),
  nom: joined(nouns, 'nom'),
  gen: joined(nouns, 'gen'),
});

/** «ابن عم»: `definite` keeps the article even when the term stands alone. */
function pair(heads, tails, { definite = false } = {}) {
  const head = joined(heads, 'nom');
  const inner = `${joined(heads, 'gen')} ${joined(tails, 'gen')}`;
  return {
    ind: `${head} ${joined(tails, definite ? 'def' : 'ind')}`,
    def: `${joined(heads, 'gen')} ${joined(tails, 'def')}`,
    nom: `${head} ${joined(tails, 'gen')}`,
    gen: inner,
  };
}

const child = (g) => byGender(g, SON, DAUGHTER_NOUN);
const grandchild = (g) => byGender(g, GRANDSON, GRANDDAUGHTER);
const sibling = (g) => byGender(g, BROTHER, SISTER);
const parent = (g) => byGender(g, FATHER, MOTHER);
const grandparent = (g) => byGender(g, GRANDFATHER, GRANDMOTHER);

/** Building blocks. `words` is what the term costs when choosing a wording. */
const TERMS = {
  U: { words: 1, name: ([a]) => simple(parent(a.g)) },
  UU: { words: 1, name: ([, b]) => simple(grandparent(b.g)) },
  UUU: { words: 2, name: ([, b, c]) => pair(parent(c.g), grandparent(b.g), { definite: true }) },
  D: { words: 1, name: ([a]) => simple(child(a.g)) },
  DD: { words: 1, name: ([, b]) => simple(grandchild(b.g)) },
  DDD: { words: 2, name: ([, b, c]) => pair(child(c.g), grandchild(b.g), { definite: true }) },
  UD: { words: 1, name: ([, b]) => simple(sibling(b.g)) },
  UDD: { words: 1, name: ([, b, c]) => pair(child(c.g), sibling(b.g), { definite: true }) },
  UUD: { words: 1, name: ([a, , c]) => simple(parentSibling(a.g, c.g)) },
  UUDD: { words: 1, name: ([a, , c, d]) => pair(child(d.g), parentSibling(a.g, c.g)) },
  S: { words: 1, name: ([a]) => simple(byGender(a.g, HUSBAND, WIFE)) },
};
const LONGEST_TERM = Math.max(...Object.keys(TERMS).map((key) => key.length));

/** Terms that name a complete path and are never part of a longer one. */
const WHOLE_PATH = {
  UU: ([a, b]) => {
    const side = a.g === 'm' ? ' لأب' : a.g === 'f' ? ' لأم' : '';
    return `${joined(grandparent(b.g), 'ind')}${side}`;
  },
  SU: ([, b]) => pick(b.g, 'حمو', 'حماة'),
  SD: ([a, b]) => `${compose([a, b]).text} (${pick(b.g, 'ربيب', 'ربيبة')})`,
  DS: ([, b]) => pick(b.g, 'صهر', 'كنّة'),
  SS: ([a, b]) => (a.g === 'm' && b.g === 'f' ? 'ضرّة' : null),
  SUDS: ([a, , c, d]) => {
    if (a.g === 'm' && c.g === 'm' && d.g === 'f') return 'سلفة';
    if (a.g === 'f' && c.g === 'f' && d.g === 'm') return 'عديل';
    return null;
  },
};

function pick(g, male, female) {
  return g === 'm' ? male : g === 'f' ? female : `${male}/${female}`;
}

/**
 * Cut the path into terms: fewest words first, then the longest single term
 * (so a cousin stays «ابن عم» instead of «حفيد الجد»), then the longest term
 * at the target's end.
 */
function chooseTerms(steps) {
  const shape = steps.map((step) => step.dir).join('');
  const best = [{ words: 0, weight: 0, lengths: [] }];
  for (let end = 1; end <= shape.length; end += 1) {
    for (let length = 1; length <= Math.min(LONGEST_TERM, end); length += 1) {
      const term = TERMS[shape.slice(end - length, end)];
      const before = best[end - length];
      if (!term || !before) continue;
      const candidate = {
        words: before.words + term.words,
        weight: before.weight + length * length,
        lengths: [...before.lengths, length],
      };
      const current = best[end];
      if (!current || candidate.words < current.words
        || (candidate.words === current.words && candidate.weight >= current.weight)) best[end] = candidate;
    }
  }
  return best[shape.length];
}

function compose(steps) {
  const { words, lengths } = chooseTerms(steps);
  let offset = 0;
  const terms = lengths.map((length) => {
    const part = steps.slice(offset, offset + length);
    offset += length;
    return TERMS[part.map((step) => step.dir).join('')].name(part);
  });
  const text = terms.length === 1
    ? terms[0].ind
    : terms.map((term, index) => (
      index === 0 ? term.def : index === terms.length - 1 ? term.nom : term.gen
    )).reverse().join(' ');
  return { text, words };
}

const DEGREES = ['', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة'];

function generationGap(count) {
  if (count === 1) return ' (بفارق جيل)';
  if (count === 2) return ' (بفارق جيلين)';
  return count <= 10 ? ` (بفارق ${count} أجيال)` : ` (بفارق ${count} جيلًا)`;
}

/** Past a handful of links a chain stops being readable; count instead. */
function distantName(steps) {
  const target = steps[steps.length - 1];
  if (steps.some((step) => step.dir === SPOUSE)) return 'قرابة مصاهرة بعيدة';
  const ups = steps.filter((step) => step.dir === UP).length;
  const downs = steps.length - ups;
  const upThenDown = steps.slice(0, ups).every((step) => step.dir === UP);
  if (!upThenDown) return 'قرابة بعيدة';
  if (!downs) return `${pick(target.g, 'جد', 'جدة')} من الجيل ${ups}`;
  if (!ups) return `${pick(target.g, 'حفيد', 'حفيدة')} من الجيل ${downs}`;
  if (downs === 1 || ups === 1) return 'قرابة بعيدة';
  const degree = Math.min(ups, downs) - 1;
  const gap = Math.abs(ups - downs);
  const cousin = pair(child(target.g), parentSibling(steps[0].g, 'm')).ind;
  return `${cousin} من الدرجة ${DEGREES[degree] || degree}${gap ? generationGap(gap) : ''}`;
}

/** How many terms a reader can follow; each further marriage costs one. */
function wordLimit(shape) {
  const marriages = shape.split(SPOUSE).length - 1;
  if (marriages) return marriages === 1 ? 4 : 3;
  return /^UU+DD+$/.test(shape) ? 3 : 4;
}

const FULL_SIBLING = { m: 'أخ شقيق', f: 'أخت شقيقة' };

function plainName(path) {
  const { steps, shape, siblingKind, milk } = path;
  if (shape === `${UP}${DOWN}` && siblingKind) {
    const g = steps[1].g;
    if (siblingKind === 'full') return FULL_SIBLING[g] || 'أخ شقيق/أخت شقيقة';
    return `${pick(g, 'أخ', 'أخت')} ${siblingKind === 'paternal' ? 'لأب' : 'لأم'}`;
  }
  // «جد لأب» and in-law words describe blood and marriage; the milk
  // equivalents are the plain noun plus «من الرضاعة».
  const whole = milk ? null : WHOLE_PATH[shape]?.(steps);
  if (whole) return whole;
  const composed = compose(steps);
  return composed.words <= wordLimit(shape) ? composed.text : distantName(steps);
}

const NATURE = {
  adoptive: 'بالتبني',
  foster: 'بالكفالة',
  guardian: 'بالوصاية',
  other: 'صلة غير مؤكدة',
};

/** @param {import('./steps.js').KinshipPath} path */
export function arabicKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'نفس الشخص';
  let name = plainName(path);
  if (path.milk) name = `${name} من الرضاعة`;
  const qualifier = NATURE[path.nature];
  if (!qualifier) return name;
  return path.steps.length === 1 && path.nature !== 'other' ? `${name} ${qualifier}` : `${name} (${qualifier})`;
}
