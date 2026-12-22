import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MESSAGE_CATALOGS } from '../lib/translate.js';
import { CHILD_RELATION_TYPES, LABELS, REFERENCE_NUMBER_FIELDS } from '../lib/catalogs.js';

/**
 * The family edit form shows nothing that is not in the catalogs: every key it
 * names exists in each language, including the ones built from a record's type.
 */
const source = readFileSync(new URL('../components/editors/FamilyEditForm.jsx', import.meta.url), 'utf8');

/** Every `t(...)` call in the file, as {key, body} — quote-aware, so a
 *  defaultValue containing "(" or ")" does not truncate the call. */
function extractTranslateCalls(text) {
  const calls = [];
  const opener = /\bt\(/g;
  let match;
  while ((match = opener.exec(text))) {
    let i = match.index + match[0].length;
    const start = i;
    let depth = 1;
    let quote = null;
    while (i < text.length && depth > 0) {
      const ch = text[i];
      if (quote) {
        if (ch === '\\') i += 1;
        else if (ch === quote) quote = null;
      } else if (ch === "'" || ch === '"' || ch === '`') quote = ch;
      else if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      i += 1;
    }
    const body = text.slice(start, i - 1);
    const key = body.match(/^\s*(['"`])([^'"`]*)\1/)?.[2];
    if (key) calls.push({ key, body });
  }
  return calls;
}

function resolves(catalog, key) {
  const value = key.split('.').reduce(
    (cursor, part) => (cursor && typeof cursor === 'object' ? cursor[part] : undefined),
    catalog,
  );
  return typeof value === 'string' || (value && typeof value === 'object');
}

const calls = extractTranslateCalls(source);

describe('FamilyEditor translation coverage', () => {
  it('routes its user-facing text through the translator', () => {
    // A rough floor, not an exact count: it fails loudly if a future edit
    // reverts the screen to literals rather than adding to them.
    expect(calls.length).toBeGreaterThanOrEqual(45);
  });

  it.each(Object.keys(MESSAGE_CATALOGS))('names only messages that exist in %s', (locale) => {
    const missing = calls
      .map(({ key }) => key)
      .filter((key) => !key.includes('${'))
      .filter((key) => !resolves(MESSAGE_CATALOGS[locale], key));
    expect(missing).toEqual([]);
  });

  it('has a message for every built-in id its keys are made from', () => {
    const templated = [
      ...LABELS.map((def) => `labels.${def.id}`),
      ...REFERENCE_NUMBER_FIELDS.map((field) => `editor.person.refField.${field.id}`),
      ...CHILD_RELATION_TYPES.map((type) => `editor.family.childRelation.${type.id}`),
    ];
    for (const locale of Object.keys(MESSAGE_CATALOGS)) {
      for (const key of templated) expect(resolves(MESSAGE_CATALOGS[locale], key), `${locale} ${key}`).toBe(true);
    }
  });

  it('leaves no hard-coded English in rendered text or tooltips', () => {
    const literals = [
      'title="Man"',
      'title="Woman"',
      'title="Family Events"',
      'title="Media"',
      'title="Notes"',
      'title="Source Citations"',
      'title="Influential Persons"',
      'title="Labels"',
      'title="Reference Numbers"',
      'title="Bookmarks"',
      'title="Private"',
      'title="Last Edited"',
      'title="Stage child removal until Save changes"',
      'label="Partner"',
      'label="Bookmarked"',
      'label="Marked as Private"',
      'label="Marriage date"',
      'label="Change Date"',
      'label="Creation Date"',
      'aria-label="Relationship to father"',
      'aria-label="Relationship to mother"',
      'placeholder="Add Event"',
      'placeholder="YYYY, YYYY-MM, or YYYY-MM-DD"',
      '>Open Gallery<',
      '>Open Sources<',
      '>Add Note<',
      '>edit<',
      '>Biological<',
      // Bare JSX text nodes — the English still appears as a defaultValue,
      // so these pin the *shape* the literal used to have.
      '>Family not found.<',
      '>Loading…<',
      '>All changes saved<',
      '/>Unsaved changes',
      "setStatus('Saved')",
      "setStatus('Unlock this family before saving.')",
    ];
    for (const literal of literals) expect(source, literal).not.toContain(literal);
  });

  it('keeps the child-relation option map from shadowing the translator', () => {
    // `CHILD_RELATION_TYPES.map((t) => …)` used to bind the catalog row to `t`,
    // which would silently replace the translator inside the option's JSX.
    expect(source).not.toMatch(/\.map\(\(t\)\s*=>/);
    expect(source).not.toMatch(/onPick=\{async \(t\)/);
  });
});
