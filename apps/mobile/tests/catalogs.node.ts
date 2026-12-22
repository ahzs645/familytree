/** Stands in for src/i18n/catalogs.ts, whose require() only Metro understands. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SUPPORTED_LOCALES } from '@core/i18n.js';

const read = (file: string) => JSON.parse(readFileSync(path.join(__dirname, file), 'utf8'));

export const CATALOGS = Object.fromEntries(SUPPORTED_LOCALES.map(({ value }) => [value, () => ({
  ...read(`../../../src/locales/${value}.json`), m: read(`../src/locales/${value}.json`),
})]));
