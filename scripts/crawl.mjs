/**
 * Open every page in a real browser and report what is broken: console errors,
 * failed requests, sideways overflow, untranslated message keys, empty pages.
 *
 *   npm run build && npx vite preview --port 4173
 *   node scripts/crawl.mjs http://127.0.0.1:4173 --tree path/to/tree.mftpkg.zip
 *
 * Options: --tree FILE  import this tree first (otherwise the pages are empty)
 *          --lang en,ar,vi   --view desktop,phone   --theme light,dark
 *          --shots DIR  save a screenshot of every page (they show the tree's
 *                       real names; keep them out of git)
 *          --only /person,/map  pages starting with these
 *
 * Needs Playwright with Chromium: `npm install --no-save playwright` and
 * `npx playwright install chromium`.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { ROUTE_MANIFEST } from '../src/routes/manifest.js';

function playwright() {
  for (const from of ['/', import.meta.url]) {
    try { return createRequire(from)('playwright'); } catch { /* try the next place */ }
  }
  console.error('Playwright is not installed; see the top of scripts/crawl.mjs.');
  process.exit(2);
}

const [base, ...rest] = process.argv.slice(2);
if (!base) {
  console.error('Usage: node scripts/crawl.mjs <base-url> [--tree file] [--lang en,ar,vi] …');
  process.exit(2);
}
const option = (name, fallback) => {
  const at = rest.indexOf(`--${name}`);
  return at < 0 ? fallback : rest[at + 1];
};
const list = (name, fallback) => option(name, fallback).split(',');
const tree = option('tree', '');
const shots = option('shots', '');
const only = option('only', '');
const LOCALES = { en: 'en-US', ar: 'ar-IQ', vi: 'vi-VN' };
const VIEWS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
};

function manifestPaths(entries, parent = '') {
  return entries.flatMap(({ path: segment = '', alias, children = [] }) => {
    const full = `${parent}/${segment}`.replace(/\/+/g, '/').replace(/(.)\/$/, '$1');
    if (alias || full.includes('*')) return [];
    return [full, ...manifestPaths(children, full)];
  });
}

const { chromium } = playwright();
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'crawl-'));
const copies = [];
let ids = {};

if (tree) {
  const context = await chromium.launchPersistentContext(profile, VIEWS.desktop);
  const page = await context.newPage();
  await page.goto(`${base}/`);
  // The home page of an empty browser moves on to this one.
  await page.waitForURL('**/welcome');
  await page.locator('input[type=file]').first().setInputFiles(tree);
  const confirm = page.getByRole('dialog').getByRole('button').last();
  await confirm.click({ timeout: 5000 }).catch(() => {});
  // Records are in once a person can be read back.
  const readIds = () => page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((db) => db.name);
    for (const name of names) {
      const db = await new Promise((done, fail) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => done(open.result);
        open.onerror = () => fail(open.error);
      });
      try {
        if (!db.objectStoreNames.contains('records')) continue;
        const rows = await new Promise((done) => {
          const all = db.transaction('records').objectStore('records').getAll();
          all.onsuccess = () => done(all.result);
        });
        const first = (type) => rows.find((row) => row.recordType === type)?.recordName;
        if (first('Person')) return { person: first('Person'), family: first('Family') };
      } finally { db.close(); }
    }
    return null;
  });
  for (let waited = 0; !ids.person && waited < 60; waited += 1) {
    await page.waitForTimeout(1000);
    ids = (await readIds()) || {};
  }
  if (!ids.person) {
    console.error('The tree was not imported.');
    process.exit(2);
  }
  await page.waitForTimeout(3000);
  await context.close();
}

const routes = manifestPaths(ROUTE_MANIFEST)
  .map((route) => (route.startsWith('/family') ? route.replace(':id', ids.family || '') : route.replace(':id', ids.person || '')))
  .filter((route) => !route.includes(':') && !(route.endsWith('/') && route !== '/'));
const pages = [...new Set(['/', ...routes])].filter((route) => !only || only.split(',').some((prefix) => route.startsWith(prefix)));

async function crawl({ lang, view, theme }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'crawl-'));
  copies.push(dir);
  fs.cpSync(profile, dir, { recursive: true });
  const context = await chromium.launchPersistentContext(dir, { ...VIEWS[view], locale: LOCALES[lang], colorScheme: theme });
  await context.addInitScript((value) => localStorage.setItem('cloudtreeweb:theme', value), theme);
  const page = await context.newPage();
  let errors = [];
  const own = (url) => url.startsWith(base);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    // Map tiles and the like fail without a network; only our own files matter.
    if (message.type() === 'error' && !(message.location().url && !own(message.location().url))) errors.push(message.text());
  });
  const problems = [];
  for (const route of pages) {
    errors = [];
    await page.goto(base + route, { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('main')?.innerText.trim().length > 20, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(600);
    const found = await page.evaluate(() => {
      const text = document.body.innerText;
      return {
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        // "settings.general.title" on screen is a message that was never written.
        keys: [...new Set(text.match(/\b[a-z][A-Za-z]+(?:\.[a-z][A-Za-z]+){2,}\b/g) || [])],
        empty: (document.querySelector('main')?.innerText.trim().length || 0) < 3 && !document.querySelector('main canvas, main svg'),
        lang: document.documentElement.lang,
      };
    });
    const notes = [
      ...new Set(errors.map((error) => `error: ${error.slice(0, 200)}`)),
      found.overflow > 0 && `overflows sideways by ${found.overflow}px`,
      found.keys.length && `untranslated: ${found.keys.slice(0, 5).join(', ')}`,
      found.empty && 'empty page',
      !found.lang.startsWith(lang) && `shown in ${found.lang}`,
    ].filter(Boolean);
    if (notes.length) problems.push(...notes.map((note) => `${lang} ${view} ${theme} ${route} — ${note}`));
    if (shots) {
      fs.mkdirSync(shots, { recursive: true });
      await page.screenshot({ path: path.join(shots, `${route.replace(/\W+/g, '_') || 'home'}.${view}.${lang}.${theme}.png`) });
    }
  }
  await context.close();
  return problems;
}

const queue = list('lang', 'en,ar,vi').flatMap((lang) => list('view', 'desktop,phone').flatMap((view) => (
  list('theme', 'light').map((theme) => ({ lang, view, theme }))
)));
const runs = queue.length;
const problems = [];
await Promise.all([0, 1, 2].map(async () => {
  while (queue.length) problems.push(...await crawl(queue.shift()));
}));
for (const dir of [profile, ...copies]) fs.rmSync(dir, { recursive: true, force: true });

console.log(problems.join('\n') || 'No problems found.');
console.log(`\n${pages.length} pages × ${runs} setups, ${problems.length} problems.`);
process.exit(problems.length ? 1 : 0);
