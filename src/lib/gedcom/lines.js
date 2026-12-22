/**
 * Writing GEDCOM lines. Both versions share the shape of a line; they differ
 * in how "@" is escaped and in whether long lines may be split.
 */

/** Characters GEDCOM 7 bans outright and 5.5.1 readers choke on. */
// eslint-disable-next-line no-control-regex
const BANNED_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

const MAX_VALUE_LENGTH = 220;

/** A space, a combining mark, a zero-width joiner, or the second half of a surrogate pair. */
const STAYS_WITH_PREVIOUS_RE = /^(?:\s|\p{M}|\u200c|\u200d|[\udc00-\udfff])/u;

/** 5.5.1 doubles every "@"; 7.0 only one that opens a value. */
const ESCAPE = {
  '5.5.1': (line) => line.replace(/@/g, '@@'),
  '7.0': (line) => line.replace(/^@/, '@@'),
};

/**
 * Append `node` and its children. `{ ptr }` values and values marked `raw`
 * (dates with calendar escapes) are syntax, not text, and are not escaped.
 */
export function appendLines(lines, node, level, version) {
  const head = `${level} ${node.xref ? `${node.xref} ` : ''}${node.tag}`;
  if (node.value?.ptr) lines.push(`${head} ${node.value.ptr}`);
  else if (node.value?.raw) lines.push(`${head} ${node.value.raw}`);
  else appendText(lines, head, level, node.value, version);
  for (const child of node.children || []) appendLines(lines, child, level + 1, version);
}

export function textLines(level, tag, value, version) {
  const lines = [];
  appendText(lines, `${level} ${tag}`, level, value, version);
  return lines;
}

function appendText(lines, head, level, value, version) {
  const paragraphs = String(value ?? '').replace(/\r\n?/g, '\n').replace(BANNED_RE, '').split('\n');
  paragraphs.forEach((paragraph, index) => {
    const start = index === 0 ? head : `${level + 1} CONT`;
    const [first, ...rest] = version === '5.5.1' ? splitValue(paragraph) : [paragraph];
    lines.push(first ? `${start} ${ESCAPE[version](first)}` : start);
    for (const chunk of rest) lines.push(`${level + 1} CONC ${ESCAPE[version](chunk)}`);
  });
}

/**
 * Split for CONC. Readers trim lines, so a piece must not begin or end with a
 * space, and a letter must stay with its diacritics and a surrogate with its
 * pair.
 */
function splitValue(value) {
  const pieces = [];
  let rest = value;
  while (rest.length > MAX_VALUE_LENGTH) {
    let at = MAX_VALUE_LENGTH;
    while (at > 1 && (/\s$/.test(rest.slice(0, at)) || STAYS_WITH_PREVIOUS_RE.test(rest.slice(at)))) at -= 1;
    if (at <= 1) at = MAX_VALUE_LENGTH;
    pieces.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  return [...pieces, rest];
}
