/** A language is listed in a few places that cannot share code; this keeps them together. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_LOCALES } from './i18n.js';
import { MESSAGE_CATALOGS } from './translate.js';
import { kinshipName } from './kinship/index.js';

const codes = SUPPORTED_LOCALES.map(({ value }) => value).sort();
const read = (file) => readFileSync(file, 'utf8');

describe('every language is known everywhere', () => {
  it('in the page that starts the app', () => {
    const [first, manifests] = [...read('index.html').matchAll(/\/\^\(([a-z|]+)\)\$\/\.test\((?:code|localization\.locale)\)/g)].map((match) => match[1].split('|').sort());
    expect(first).toEqual(codes);
    expect(manifests).toEqual(codes.filter((code) => code !== 'en'));
  });

  it('in the phone app', () => {
    const { expo } = JSON.parse(read('apps/mobile/app.json'));
    const [, localization] = expo.plugins.find((plugin) => plugin[0] === 'expo-localization');
    for (const list of [expo.ios.infoPlist.CFBundleLocalizations, localization.supportedLocales.ios, localization.supportedLocales.android]) {
      expect([...list].sort()).toEqual(codes);
    }
    for (const code of codes) {
      expect(read('apps/mobile/src/i18n/catalogs.ts')).toContain(`locales/${code}.json`);
      expect(read('apps/mobile/src/i18n/polyfills.ts').match(new RegExp(`locale-data/${code}'`, 'g'))).toHaveLength(3);
      expect(existsSync(`apps/mobile/src/locales/${code}.json`), code).toBe(true);
    }
  });

  it.each(codes.filter((code) => code !== 'en'))('%s has its own texts, installed app and names for relatives', (code) => {
    expect(MESSAGE_CATALOGS[code].nav).not.toEqual(MESSAGE_CATALOGS.en.nav);
    expect(JSON.parse(read(`public/manifest.${code}.json`)).lang).toBe(code);
    const father = [{ person: {} }, { edgeFromPrev: 'parent', person: { gender: 0 } }];
    expect(kinshipName(father, code)).not.toBe('Father');
  });
});
