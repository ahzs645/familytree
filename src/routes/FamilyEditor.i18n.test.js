import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MESSAGE_CATALOGS } from '../lib/translate.js';
import { CHILD_RELATION_TYPES, LABELS, REFERENCE_NUMBER_FIELDS } from '../lib/catalogs.js';

/**
 * The family editor was the last hard-coded-English screen in an app with a
 * fully translated Arabic UI: every section title, switch label, empty state
 * and tooltip in it rendered in English no matter the locale. These tests pin
 * the two ways that regresses.
 *
 * 1. A `t()` call with no `defaultValue` renders the raw dotted key when the
 *    message is missing from both catalogs — worse than the English it
 *    replaced. Every call site here must carry the English text.
 * 2. A *typo* in a reused key is invisible: `translate()` falls back to the
 *    defaultValue, so the screen looks right in English and stays English in
 *    Arabic forever. So any key that is not part of the not-yet-backfilled
 *    `editor.family.*` batch has to actually resolve in the catalog it claims
 *    to reuse.
 */
const source = readFileSync(new URL('../components/editors/FamilyEditForm.jsx', import.meta.url), 'utf8');

// Keys minted by this pass. src/locales/*.json is written by a separate
// translation pass (the catalogs must move together or translate.test.js's
// alignment check fails), so until then these resolve through defaultValue.
// Once the Arabic lands they resolve normally and this allowance goes unused.
const AWAITING_TRANSLATION = /^(editor\.family\.|common\.datePlaceholder$)/;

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

  it('gives every message an English defaultValue', () => {
    const missing = calls
      .filter(({ body }) => !/\bdefaultValue\s*:/.test(body))
      // Pre-existing call sites whose key is guaranteed present in the catalog.
      .filter(({ key }) => !resolves(MESSAGE_CATALOGS.en, key))
      .map(({ key }) => key);
    expect(missing).toEqual([]);
  });

  it('reuses keys that actually exist in both catalogs', () => {
    const broken = calls
      .map(({ key }) => key)
      .filter((key) => !key.includes('${'))
      .filter((key) => !AWAITING_TRANSLATION.test(key))
      .filter((key) => !(resolves(MESSAGE_CATALOGS.en, key) && resolves(MESSAGE_CATALOGS.ar, key)));
    expect(broken).toEqual([]);
  });

  it('resolves the catalog-driven key templates for every built-in id', () => {
    const templated = [
      ...LABELS.map((def) => `labels.${def.id}`),
      ...REFERENCE_NUMBER_FIELDS.map((field) => `editor.person.refField.${field.id}`),
    ];
    for (const key of templated) {
      expect(resolves(MESSAGE_CATALOGS.en, key), key).toBe(true);
      expect(resolves(MESSAGE_CATALOGS.ar, key), key).toBe(true);
    }
    // Child relation types are minted by this pass, so only the call shape is
    // pinned here — the defaultValue check above keeps them readable meanwhile.
    expect(source).toContain('editor.family.childRelation.${type.id}');
    expect(CHILD_RELATION_TYPES.map((type) => type.id)).toContain('Biological');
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
