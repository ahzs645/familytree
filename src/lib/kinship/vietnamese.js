/**
 * Vietnamese kinship terms. Vietnamese names the side of the family (nội /
 * ngoại) and who is older, so birth years are used when both are recorded;
 * otherwise both forms are given, as in «anh/em trai» and «chú/bác».
 */
import { kinshipRuns } from './steps.js';

const pick = (g, male, female, neutral) => (g === 'm' ? male : g === 'f' ? female : neutral);

/** -1 when a was born before b, 1 after, 0 when the years do not say. */
function ageOrder(a, b) {
  return a && b && a !== b ? Math.sign(a - b) : 0;
}

function siblingName(g, order) {
  if (order < 0) return pick(g, 'anh trai', 'chị gái', 'anh/chị');
  if (order > 0) return pick(g, 'em trai', 'em gái', 'em');
  return pick(g, 'anh/em trai', 'chị/em gái', 'anh/chị/em');
}

function parentSiblingName(side, g, order) {
  const uncle = order < 0 ? 'bác' : order > 0 ? 'chú' : 'chú/bác';
  if (side === 'm') return pick(g, uncle, 'cô', 'cô/chú/bác');
  if (side === 'f') return pick(g, 'cậu', 'dì', 'cậu/dì');
  return pick(g, 'chú/bác/cậu', 'cô/dì', 'cô/dì/chú/bác/cậu');
}

const withSide = (name, side) => (side === 'm' ? `${name} nội` : side === 'f' ? `${name} ngoại` : name);

const generation = (n) => `(${n} đời)`;

function bloodName({ ups, downs, steps }, egoYear = null) {
  const target = steps[steps.length - 1];
  const { g } = target;
  const side = steps[0].g;
  if (downs === 0) {
    if (ups === 1) return pick(g, 'cha', 'mẹ', 'cha/mẹ');
    if (ups === 2) return withSide(pick(g, 'ông', 'bà', 'ông/bà'), side);
    if (ups === 3) return pick(g, 'cụ ông', 'cụ bà', 'cụ');
    if (ups === 4) return pick(g, 'kỵ ông', 'kỵ bà', 'kỵ');
    return `tổ tiên ${generation(ups)}`;
  }
  if (ups === 0) {
    if (downs === 1) return pick(g, 'con trai', 'con gái', 'con');
    if (downs === 2) {
      const grandchild = withSide('cháu', side);
      return pick(g, `${grandchild} trai`, `${grandchild} gái`, grandchild);
    }
    if (downs === 3) return 'chắt';
    if (downs === 4) return 'chút';
    return `hậu duệ ${generation(downs)}`;
  }
  if (ups === 1) {
    if (downs === 1) return siblingName(g, ageOrder(target.year, egoYear));
    if (downs === 2) return pick(g, 'cháu trai', 'cháu gái', 'cháu');
    if (downs === 3) return 'chắt (cháu của cháu)';
    return `hậu duệ của anh/chị/em ${generation(downs - 1)}`;
  }
  if (downs === 1) {
    if (ups === 2) return parentSiblingName(side, g, ageOrder(target.year, steps[0].year));
    if (ups === 3) {
      const elder = ageOrder(target.year, steps[1].year);
      return pick(g, 'ông', 'bà', 'ông/bà') + ` ${parentSiblingName(steps[1].g, g, elder)}`;
    }
    return `anh/chị/em của tổ tiên ${generation(ups - 1)}`;
  }
  const degree = Math.min(ups, downs) - 1;
  const removed = Math.abs(ups - downs);
  if (degree <= 1 && !removed) return 'anh/chị/em họ';
  return `anh/chị/em họ bậc ${degree}${removed ? ` (${removed} đời lệch)` : ''}`;
}

const spouseName = (g) => pick(g, 'chồng', 'vợ', 'vợ/chồng');

const WHOLE_PATH = {
  SU: ([a, b]) => `${pick(b.g, 'cha', 'mẹ', 'cha/mẹ')} ${spouseName(a.g)}`,
  DS: ([, b]) => pick(b.g, 'con rể', 'con dâu', 'con rể/con dâu'),
  US: ([, b]) => pick(b.g, 'cha dượng', 'mẹ kế', 'cha dượng/mẹ kế'),
  SD: ([a, b]) => `${pick(b.g, 'con trai', 'con gái', 'con')} riêng của ${spouseName(a.g)}`,
  SUD: ([a, , c]) => `${pick(c.g, 'anh/em', 'chị/em', 'anh/chị/em')} ${spouseName(a.g)}`,
  UDS: ([, , c]) => pick(c.g, 'anh/em rể', 'chị/em dâu', 'anh/em rể/chị/em dâu'),
  UUDS: ([a, , c, d]) => {
    if (d.g === 'f' && c.g === 'm') return a.g === 'm' ? 'thím/bác gái' : a.g === 'f' ? 'mợ' : null;
    return d.g === 'm' && c.g === 'f' ? 'dượng' : null;
  },
  SUDS: ([a, , c, d]) => {
    if (a.g === 'm' && c.g === 'm' && d.g === 'f') return 'chị em dâu';
    if (a.g === 'f' && c.g === 'f' && d.g === 'm') return 'anh em cột chèo';
    return null;
  },
};

/** «Wife's brother's wife» still reads; one more link does not. */
const MAX_RUNS = 3;

function plainName(path) {
  const { steps, shape, siblingKind, milk, egoYear } = path;
  const whole = milk ? null : WHOLE_PATH[shape]?.(steps);
  if (whole) return whole;
  const runs = kinshipRuns(steps);
  if (runs.length > MAX_RUNS) return 'họ hàng bên hôn nhân';
  return runs
    .map((run, index) => (run.kind === 'spouse' ? spouseName(run.steps[0].g) : bloodName(run, index ? null : egoYear)))
    .reverse()
    .join(' của ')
    + (siblingKind === 'paternal' ? ' cùng cha khác mẹ' : siblingKind === 'maternal' ? ' cùng mẹ khác cha' : '');
}

const NATURE = {
  adoptive: 'nuôi',
  foster: 'nhận nuôi dưỡng',
  guardian: 'giám hộ',
  other: 'liên hệ chưa xác nhận',
};

/** @param {import('./steps.js').KinshipPath} path */
export function vietnameseKinshipName(path) {
  if (!path) return '';
  if (!path.steps.length) return 'Cùng một người';
  let name = plainName(path);
  if (path.milk) name = `${name} (quan hệ sữa mẹ)`;
  const qualifier = NATURE[path.nature];
  if (!qualifier) return name;
  if (path.nature === 'adoptive' && path.shape === 'U') return `${pick(path.steps[0].g, 'cha', 'mẹ', 'cha/mẹ')} nuôi`;
  if (path.nature === 'adoptive' && path.shape === 'D') return `${pick(path.steps[0].g, 'con trai', 'con gái', 'con')} nuôi`;
  return `${name} (${qualifier})`;
}
