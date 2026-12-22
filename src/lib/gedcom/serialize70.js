/**
 * The intermediate tree as FamilySearch GEDCOM 7.0.
 *
 * What differs from 5.5.1: no CONC and no line length limit, always UTF-8 so
 * no CHAR, enumerated values in capitals with the exact wording as PHRASE,
 * extension tags declared in HEAD.SCHMA, and media types as MIME types.
 */
import { toGedcomDate } from './dates.js';
import { node } from './exportTree.js';
import { EXTENSION_TAGS, EXTENSION_URI } from './extensions.js';
import { appendLines } from './lines.js';

const VERSION = '7.0';
const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?Z?$/;

/** Standard tags an imported record may bring along unchanged at its top level. */
const KEPT_FOREIGN_TAGS = new Set(['REFN', 'EXID']);

/** @param {ReturnType<import('./exportTree.js').buildGedcomTree>} tree */
export function serializeGedcom70(tree, { now, today }) {
  const { author, submitter } = tree;
  const records = [submitter, ...tree.records].filter(Boolean).flatMap((record) => lower(record));
  const treeName = author?.treeName && node('_TREE', author.treeName);

  const used = new Set();
  const collect = (item) => { used.add(item.tag); item.children?.forEach(collect); };
  records.forEach(collect);
  if (treeName) collect(treeName);
  const declared = [...EXTENSION_TAGS].filter((tag) => used.has(tag));

  const head = node('HEAD', '', [
    node('GEDC', '', [node('VERS', VERSION)]),
    declared.length && node('SCHMA', '', declared.map((tag) => node('TAG', `${tag} ${EXTENSION_URI}${tag}`))),
    node('SOUR', 'CloudTreeWeb', [author?.organization && node('CORP', author.organization)]),
    node('DATE', { raw: today }, [node('TIME', now)]),
    submitter && node('SUBM', { ptr: submitter.xref }),
    author?.copyright && node('COPR', author.copyright),
    author?.notes && node('NOTE', author.notes),
    treeName,
  ]);

  const lines = [];
  for (const record of [head, ...records]) appendLines(lines, record, 0, VERSION);
  lines.push('0 TRLR');
  return lines.join('\n');
}

function lower(item, parent = '') {
  const { value } = item;
  if (item.foreign) return [lowerForeign(item, parent)];
  if (value && 'date' in Object(value)) return lowerDate(item.tag, value);
  if (value?.nameType) return [enumerated('TYPE', value.nameType)];
  if (value?.role) return [enumerated('ROLE', value.role)];
  if (value?.pedigree !== undefined) {
    return [enumerated('PEDI', value.pedigree
      ? { value: value.pedigree.toUpperCase(), phrase: '' }
      : { value: 'OTHER', phrase: value.label })];
  }
  if (value?.sex) return [node('SEX', value.sex)];
  if (value?.form) return [node('FORM', value.form.mime)];
  return [{ ...item, children: item.children.flatMap((child) => lower(child, item.tag)) }];
}

function enumerated(tag, { value, phrase }) {
  return node(tag, value, [phrase && node('PHRASE', phrase)]);
}

function lowerDate(tag, { date, time }) {
  const converted = toGedcomDate(date, VERSION);
  const plainTime = TIME_RE.test(time || '');
  const looseTime = time && !plainTime ? [node('_TIME', time)] : [];
  if (!converted) return plainTime ? [node(tag, '', [node('TIME', time)])] : looseTime;
  const { value, phrase } = converted;
  return [
    node(tag, value ? { raw: value } : '', [plainTime && node('TIME', time), phrase && node('PHRASE', phrase)]),
    ...looseTime,
  ];
}

/**
 * A subtree kept from an imported file. A tag 7.0 does not define in that
 * place becomes an extension; a pointer to a record that is gone is @VOID@.
 */
function lowerForeign(item, parent) {
  const topLevel = parent === 'INDI' || parent === 'FAM' || parent === 'SOUR' || parent === 'REPO';
  const standard = topLevel && KEPT_FOREIGN_TAGS.has(item.tag) && item.children.every((child) => child.tag === 'TYPE');
  const name = item.tag.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const children = standard ? item.children : item.children.map((child) => lowerForeign(child, item.tag));
  return {
    tag: standard || name.startsWith('_') ? name : `_${name}`,
    value: Object(item.value) === item.value ? { ptr: item.value.ptr || '@VOID@' } : item.value,
    children,
  };
}
