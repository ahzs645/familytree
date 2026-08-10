import { describe, expect, it } from 'vitest';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { MESSAGE_CATALOGS } from './translate.js';

/**
 * A key built at runtime — `t(`todosPage.status.${value}`)` — is invisible to
 * any tool that harvests literal keys out of the source, so a whole vocabulary
 * can be absent from both catalogs with nothing to show for it: `t()` falls
 * back to the English `defaultValue` and the Arabic UI quietly renders English.
 *
 * Six prefixes had reached that state before this test existed, including the
 * tribal level and confidence vocabularies — on the one page whose subject
 * matter is most specific to the Arabic-speaking users the locale is for.
 *
 * This asserts every dynamic prefix has entries behind it, and that the two
 * catalogs agree on what those entries are. It cannot check that a *particular*
 * id resolves (the ids come from data), so it checks the weaker property that
 * actually failed: the namespace is not empty.
 */
const DYNAMIC_KEY = /\bt\(\s*`([A-Za-z][\w.]*?)\.\$\{/g;

function sourceFiles() {
  return execSync("find src -name '*.js' -o -name '*.jsx'", { encoding: 'utf8' })
    .split('\n')
    .filter((file) => file && !file.includes('.test.'));
}

function resolve(root, dotted) {
  let node = root;
  for (const part of dotted.split('.')) {
    if (!node || typeof node !== 'object') return null;
    node = node[part];
  }
  return node;
}

function dynamicPrefixes() {
  const found = new Map();
  for (const file of sourceFiles()) {
    for (const match of readFileSync(file, 'utf8').matchAll(DYNAMIC_KEY)) {
      if (!found.has(match[1])) found.set(match[1], file);
    }
  }
  return found;
}

describe('translation keys built at runtime', () => {
  it('finds the dynamic prefixes at all', () => {
    // Guards the regex itself: if it silently stopped matching, both
    // assertions below would pass over an empty set and prove nothing.
    expect(dynamicPrefixes().size).toBeGreaterThan(20);
  });

  it('has catalog entries behind every dynamic prefix', () => {
    const empty = [];
    for (const [prefix, file] of dynamicPrefixes()) {
      const node = resolve(MESSAGE_CATALOGS.en, prefix);
      if (!node || typeof node !== 'object' || Object.keys(node).length === 0) {
        empty.push(`${prefix} (${file})`);
      }
    }
    expect(empty, `dynamic key prefixes with no catalog entries:\n  ${empty.join('\n  ')}`).toEqual([]);
  });

  it('translates every dynamic vocabulary in both locales', () => {
    const gaps = [];
    for (const [prefix] of dynamicPrefixes()) {
      const en = resolve(MESSAGE_CATALOGS.en, prefix);
      const ar = resolve(MESSAGE_CATALOGS.ar, prefix);
      if (!en || typeof en !== 'object') continue;
      for (const id of Object.keys(en)) {
        if (!ar || ar[id] === undefined) gaps.push(`${prefix}.${id}`);
      }
    }
    expect(gaps, `present in en, missing from ar:\n  ${gaps.join('\n  ')}`).toEqual([]);
  });
});
