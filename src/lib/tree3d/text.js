/**
 * What is written on the stage. The core decides which words stand where and
 * how they break; painting them is the host's work, because a browser has a 2D
 * canvas for it and React Native does not (see README of this folder).
 */
import { TEXT, TITLE } from './units.js';

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
export const isRtl = (text) => RTL.test(text);

/** Widths of letters as a share of their size, in IBM Plex Sans; the first match counts. */
const LETTERS = [[/\p{M}/u, 0], [RTL, 0.45], [/[ilIjtfr.,:;'’|!·\s]/u, 0.32], [/[mwMW]/u, 0.86], [/\p{Lu}/u, 0.66]];

/** Good enough where the host cannot measure. */
export function guessWidth(text, size) {
  let width = 0;
  for (const letter of String(text)) width += LETTERS.find(([kind]) => kind.test(letter))?.[1] ?? 0.56;
  return width * size;
}

/**
 * Break a name into at most `lines` lines of `width`. When the words do not
 * fit, the letters get smaller, down to `smallest`; only then is the rest cut
 * off with an ellipsis. Returns { lines, size }.
 */
export function wrapName(text, { width, size, lines = 2, smallest = 0.78, measure = guessWidth, weight = 500 }) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lines: [], size };
  const fits = (line, at) => measure(line, at, weight) <= width;
  const fill = (at, cut) => {
    const rows = [];
    let line = '';
    for (const word of words) {
      const longer = line ? `${line} ${word}` : word;
      if (!line || fits(longer, at)) { line = longer; continue; }
      rows.push(line);
      line = word;
    }
    rows.push(line);
    if (rows.length <= lines && rows.every((row) => fits(row, at))) return balance(rows, at);
    if (!cut) return null;
    const kept = rows.slice(0, lines);
    if (rows.length > lines) kept[lines - 1] = rows.slice(lines - 1).join(' ');
    return kept.map((row) => shorten(row, at));
  };
  // Two lines of similar length read better than a long one and a single word.
  const balance = (rows, at) => {
    if (rows.length !== 2) return rows;
    let best = rows;
    let widest = Math.max(...rows.map((row) => measure(row, at, weight)));
    for (let index = 1; index < words.length; index += 1) {
      const pair = [words.slice(0, index).join(' '), words.slice(index).join(' ')];
      const wide = Math.max(...pair.map((row) => measure(row, at, weight)));
      if (wide < widest - 1e-9) { best = pair; widest = wide; }
    }
    return best;
  };
  const shorten = (row, at) => {
    if (fits(row, at)) return row;
    const letters = [...row];
    while (letters.length > 1 && !fits(`${letters.join('').trimEnd()}…`, at)) letters.pop();
    return `${letters.join('').trimEnd()}…`;
  };
  for (const factor of [1, 0.92, 0.85, smallest]) {
    const rows = fill(size * factor, false);
    if (rows) return { lines: rows, size: size * factor };
  }
  return { lines: fill(size * smallest, true), size: size * smallest };
}

/**
 * The label of one person, in units, seen from its own top middle: rows of text
 * and a row of small marks. `describe(person)` gives { name, details, marks }.
 */
export function personLabel(person, text, colors, measure) {
  const { ls } = person;
  const rows = [];
  let y = 0;
  const { lines, size } = wrapName(text.name, { width: person.labelWidth, size: TEXT.name * ls, measure });
  for (const line of lines) {
    rows.push({ text: line, y: y + (TEXT.nameLine * ls) / 2, size, weight: 500, color: colors.text, opacity: 1 });
    y += TEXT.nameLine * ls;
  }
  for (const detail of text.details || []) {
    const fitted = wrapName(detail, { width: person.labelWidth, size: TEXT.detail * ls, lines: 1, smallest: 0.8, measure, weight: 400 });
    rows.push({ text: fitted.lines[0] || '', y: y + (TEXT.detailLine * ls) / 2, size: fitted.size, weight: 400, color: colors.muted, opacity: colors.mutedOpacity });
    y += TEXT.detailLine * ls;
  }
  const marks = text.marks || [];
  const step = 0.19 * ls;
  const icons = marks.map((mark, index) => ({
    ...mark, x: (index - (marks.length - 1) / 2) * step, y: y + (TEXT.iconRow * ls) / 2, size: 0.15 * ls,
  }));
  if (marks.length) y += TEXT.iconRow * ls;
  const width = Math.max(
    icons.length * step,
    ...rows.map((row) => measure(row.text, row.size, row.weight)),
    0.05,
  );
  return { id: person.id, kind: 'person', rows, icons, width: width + 0.04, height: y, align: 'center', opacity: 1 };
}

/** The name of a generation: the years large, what it is called small below. */
export function titleLabel(title, { years, name }, color, rtl, measure) {
  const s = title.size;
  const rows = [];
  const fit = (text, size, weight, y) => {
    const fitted = wrapName(text, { width: title.width, size, lines: 1, smallest: 0.6, measure, weight });
    rows.push({ text: fitted.lines[0], y, size: fitted.size, weight, color, opacity: 0.92 });
  };
  if (title.strip) {
    // Where there is no room for both, the name says more than the years.
    const both = [years, name].filter(Boolean).join('  ·  ');
    fit(measure(both, 0.135 * s, 600) > title.width * 1.1 ? name || years : both, 0.135 * s, 600, 0.12 * s);
  } else {
    if (years) fit(years, 0.24 * s, 400, 0.14 * s);
    if (name) fit(name, 0.125 * s, 600, (years ? 0.36 : 0.14) * s);
  }
  const width = Math.min(title.width, Math.max(...rows.map((row) => measure(row.text, row.size, row.weight)), 0.05)) + 0.02;
  return { id: null, kind: 'title', rows, icons: [], width, height: title.strip ? 0.24 * s : TITLE.height * s, align: rtl ? 'end' : 'start', opacity: 1 };
}
