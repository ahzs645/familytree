import { expect, it } from 'vitest';
import { isNoName } from './noName.js';
import { loadCatalog, MESSAGE_CATALOGS } from './translate.js';

it('knows the placeholder in a language that loads later', async () => {
  await loadCatalog('ar');
  expect(isNoName(MESSAGE_CATALOGS.ar.persons.unnamedGroup)).toBe(true);
  expect(isNoName('Ada Oak')).toBe(false);
  expect(isNoName('')).toBe(true);
});
