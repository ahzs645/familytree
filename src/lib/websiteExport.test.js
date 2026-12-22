import 'fake-indexeddb/auto';
import JSZip from 'jszip';
import { beforeAll, describe, expect, it } from 'vitest';
import { getAppDataClient } from './data/index.js';
import { buildSite, validateSiteExport } from './websiteExport.js';

const ref = (id, type) => `${id}---${type}`;
const record = (recordName, recordType, fields) => ({
  recordName, recordType, fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { value }])),
});
const person = (id, first, last, birth, death) => record(id, 'Person', {
  firstName: first, lastName: last, cached_fullName: `${first} ${last}`, cached_birthDate: birth, cached_deathDate: death,
});
const RECORDS = [
  person('p1', 'سالم', 'المثال', '12 MAY 1901', '1980'),
  person('p2', 'هدى', 'التجربة', '1905', '1990'),
  person('p3', 'كريم', 'المثال', '1930', '1999'),
  person('p4', 'نادر', 'القديم', '1890', '1950'),
  record('f1', 'Family', { man: ref('p1', 'Person'), woman: ref('p2', 'Person'), cached_marriageDate: '1925' }),
  record('c1', 'ChildRelation', { family: ref('f1', 'Family'), child: ref('p3', 'Person') }),
  record('pl1', 'Place', { placeName: 'قرية', cached_displayName: 'قرية' }),
  record('e1', 'PersonEvent', { person: ref('p1', 'Person'), conclusionType: ref('Baptism', 'ConclusionPersonEventType'), date: '2 JUN 1901', place: ref('pl1', 'Place') }),
  record('e2', 'PersonEvent', { person: ref('p2', 'Person'), conclusionType: ref('Occupation', 'ConclusionPersonEventType'), description: 'حرفة سرية' }),
  record('s1', 'Source', { title: 'مصدر', text: 'نص' }),
  record('sr1', 'SourceRelation', { source: ref('s1', 'Source'), target: ref('p1', 'Person'), page: '5' }),
];

async function build(options) {
  const { blob, stats } = await buildSite(options);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const files = {};
  for (const [path, file] of Object.entries(zip.files)) if (!file.dir) files[path] = await file.async('string');
  return { files, stats };
}

/** What a visitor reads: the page without its code. */
function wordsOf(html) {
  return html.replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ');
}

beforeAll(async () => {
  await getAppDataClient().records.importDataset({ records: Object.fromEntries(RECORDS.map((item) => [item.recordName, item])) });
});

describe('the published website', () => {
  it('is written in the language of the site, whatever the app speaks', async () => {
    const { files } = await build({ siteTitle: 'عائلتي', locale: 'ar', direction: 'rtl' });
    const pages = Object.entries(files).filter(([path]) => path.endsWith('.html'));
    expect(pages.length).toBeGreaterThan(12);
    for (const [path, html] of pages) {
      expect(wordsOf(html).replace(/CloudTreeWeb|GEDCOM/g, '').match(/[A-Za-z]{2,}/g), path).toBe(null);
      expect(html).toContain('dir="rtl"');
    }
  });

  it('counts the people behind each surname', async () => {
    const { files } = await build({ siteTitle: 'Example', locale: 'en' });
    expect(files['statistics.html']).toMatch(/المثال<\/bdi><\/td><td>2</);
  });

  it('keeps people outside the chosen filter out of the pages and the GEDCOM', async () => {
    const all = await build({ siteTitle: 'Example', locale: 'en' });
    expect(all.files['tree.ged']).toContain('هدى');

    const one = await build({ siteTitle: 'Example', locale: 'en', exportPersonsMode: 'smartFilter', exportScopeId: 'persons-19c' });
    const everything = Object.values(one.files).join('\n');
    expect(everything).toContain('نادر');
    expect(one.files['tree.ged']).toContain('نادر');
    for (const word of ['سالم', 'هدى', 'كريم', 'حرفة سرية']) expect(everything).not.toContain(word);
  });

  it('stops when the filter is missing instead of publishing everybody', async () => {
    const unknown = { siteTitle: 'Example', locale: 'en', exportPersonsMode: 'smartFilter', exportScopeId: 'no-such-filter' };
    await expect(buildSite(unknown)).rejects.toThrow(/smart filter/);
    expect((await validateSiteExport({ exportPersonsMode: 'smartFilter' })).canExport).toBe(false);
  });
});
