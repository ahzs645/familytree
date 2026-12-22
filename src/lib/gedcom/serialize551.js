/** The intermediate tree as GEDCOM 5.5.1 (LINEAGE-LINKED, UTF-8). */
import { toGedcomDate } from './dates.js';
import { node } from './exportTree.js';
import { appendLines } from './lines.js';

const VERSION = '5.5.1';
const TIME_RE = /^\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

/** @param {ReturnType<import('./exportTree.js').buildGedcomTree>} tree */
export function serializeGedcom551(tree, { now, today }) {
  // HEAD.SUBM is required, whether or not anyone filled in the author settings.
  const submitter = tree.submitter || { ...node('SUBM', '', [node('NAME', 'Unknown')]), xref: '@SUBM1@' };
  const { author } = tree;
  const head = node('HEAD', '', [
    node('SOUR', 'CloudTreeWeb', [author?.organization && node('CORP', author.organization)]),
    node('DATE', { raw: today }, [node('TIME', now)]),
    node('SUBM', { ptr: submitter.xref }),
    author?.treeName && node('FILE', author.treeName),
    author?.copyright && node('COPR', author.copyright),
    node('GEDC', '', [node('VERS', VERSION), node('FORM', 'LINEAGE-LINKED')]),
    node('CHAR', 'UTF-8'),
    author?.notes && node('NOTE', author.notes),
  ]);
  const lines = [];
  for (const record of [head, submitter, ...tree.records]) {
    for (const lowered of lower(record, '')) appendLines(lines, lowered, 0, VERSION);
  }
  lines.push('0 TRLR');
  return lines.join('\n');
}

function lower(item, parent) {
  const { tag, value } = item;
  const children = () => item.children.flatMap((child) => lower(child, tag));
  if (value && 'date' in Object(value)) return lowerDate(tag, value);
  if (value?.nameType) return [node(tag, value.nameType.text)];
  if (value?.role) return [node(tag, value.role.text)];
  if (value?.pedigree !== undefined) return value.pedigree ? [node(tag, value.pedigree)] : [];
  if (value?.sex) return value.sex === 'X' ? [node('SEX', 'U'), node('_SEX', 'X')] : [node('SEX', value.sex)];
  if (value?.form) return [node(tag, value.form.ext)];
  // A pointer to a record that did not come along.
  if (item.foreign && value && value.ptr === null) return [];
  if (tag === 'ASSO' && parent === 'FAM') return [{ ...item, tag: '_ASSO', children: children() }];
  return [{ ...item, children: children() }];
}

function lowerDate(tag, { date, time }) {
  const converted = toGedcomDate(date, VERSION);
  const plainTime = TIME_RE.test(time || '');
  const looseTime = time && (!plainTime || !converted) ? [node('_TIME', time)] : [];
  if (!converted) return looseTime;
  const { value, phrase, hijri } = converted;
  const words = phrase.replace(/[()]/g, (mark) => (mark === '(' ? '[' : ']'));
  // INT carries wording beside a date, but only beside a single one.
  const single = value && !/^(?:ABT|CAL|EST|BEF|AFT|BET|FROM|TO) /.test(value);
  let raw = value;
  if (!value) raw = `(${escapeAt(words)})`;
  else if (phrase && single) raw = `INT ${value} (${escapeAt(words)})`;
  return [
    node(tag, { raw }, [plainTime && node('TIME', time), hijri && node('_HIJRI', phrase)]),
    ...looseTime,
  ];
}

function escapeAt(text) {
  return text.replace(/@/g, '@@');
}
