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

describe('living people on the website', () => {
  const year = new Date().getFullYear();
  const family = [
    person('g1', 'Oldfather', 'Sample', '1890', '1950'),
    person('l1', 'Livia', 'Sample', `${year - 40}`, ''),
    person('l2', 'Undated', 'Sample', '', ''),
    person('l3', 'Martin', 'Sample', `${year - 42}`, ''),
    // Only a grandchild's birth says that this one is long dead.
    person('a1', 'Ancestor', 'Sample', '', ''),
    record('fa', 'Family', { man: ref('a1', 'Person') }),
    record('ca', 'ChildRelation', { family: ref('fa', 'Family'), child: ref('g1', 'Person') }),
    record('fl', 'Family', { man: ref('l3', 'Person'), woman: ref('l1', 'Person'), cached_marriageDate: `7 JUN ${year - 12}` }),
    record('cl', 'ChildRelation', { family: ref('fl', 'Family'), child: ref('l2', 'Person') }),
    record('eb', 'PersonEvent', { person: ref('l1', 'Person'), conclusionType: ref('Birth', 'ConclusionPersonEventType'), date: `3 MAR ${year - 40}`, address: 'SecretStreet' }),
    record('eu', 'PersonEvent', { person: ref('l2', 'Person'), conclusionType: ref('Residence', 'ConclusionPersonEventType'), description: 'SecretSchool' }),
    record('em', 'FamilyEvent', { family: ref('fl', 'Family'), conclusionType: ref('CivilMarriage', 'ConclusionFamilyEventType'), description: 'SecretWedding' }),
    record('ea', 'PersonEvent', { person: ref('a1', 'Person'), conclusionType: ref('Occupation', 'ConclusionPersonEventType'), description: 'OldTrade' }),
    record('m1', 'MediaPicture', { title: 'SecretPicture' }),
    record('m2', 'MediaPicture', { title: 'OldPicture' }),
    record('mr1', 'MediaRelation', { media: ref('m1', 'MediaPicture'), target: ref('l2', 'Person') }),
    record('mr2', 'MediaRelation', { media: ref('m2', 'MediaPicture'), target: ref('g1', 'Person') }),
    record('mr3', 'MediaRelation', { media: ref('m2', 'MediaPicture'), target: ref('l1', 'Person') }),
    record('st', 'Story', { title: 'SecretStory' }),
    record('stl', 'StoryRelation', { story: ref('st', 'Story'), target: ref('l1', 'Person') }),
    record('so', 'Source', { title: 'SecretSource' }),
    record('sol', 'SourceRelation', { source: ref('so', 'Source'), target: ref('eb', 'PersonEvent') }),
    record('ch', 'SavedChart', { title: 'Chart', svg: '<svg xmlns="http://www.w3.org/2000/svg"><text>SecretChart</text></svg>' }),
  ];
  const everything = async (options) => Object.values((await build({ siteTitle: 'Example', locale: 'en', ...options })).files).join('\n');

  beforeAll(async () => {
    await getAppDataClient().records.importDataset({ records: Object.fromEntries(family.map((item) => [item.recordName, item])) });
  });

  it('names them and tells nothing else unless asked to', async () => {
    const text = await everything({});
    for (const name of ['Livia', 'Undated', 'Martin', 'Oldfather', 'OldTrade', 'OldPicture']) expect(text).toContain(name);
    expect(text).not.toContain('Secret');
    for (const past of [40, 42, 12]) expect(text).not.toContain(String(year - past));
  });

  it.each([
    ['dates', [String(year - 40), String(year - 12)]],
    ['events', ['SecretStreet', 'SecretSchool', 'SecretWedding']],
    ['media', ['SecretPicture']],
    ['stories', ['SecretStory']],
    ['sources', ['SecretSource']],
    ['charts', ['SecretChart']],
  ])('tells their %s, and only those, when chosen', async (detail, words) => {
    const text = await everything({ livingDetails: { [detail]: true } });
    for (const word of words) expect(text).toContain(word);
    const others = ['SecretStreet', 'SecretSchool', 'SecretWedding', 'SecretPicture', 'SecretStory', 'SecretSource', 'SecretChart'];
    for (const word of others) if (!words.includes(word)) expect(text).not.toContain(word);
    // The details are for "names only"; they bring nobody back who is left out.
    expect(await everything({ hideLiving: true, hideLivingDetailsOnly: false, livingDetails: { [detail]: true } })).not.toMatch(/Livia|Undated|Secret/);
  });

  it('follows the choice about people without a birth date', async () => {
    const leaveOut = { hideLiving: true, hideLivingDetailsOnly: false };
    expect(await everything({ ...leaveOut, undatedPersons: 'dead' })).toContain('Undated');
    expect(await everything({ ...leaveOut, undatedPersons: 'estimate' })).not.toContain('Undated');
  });

  it('can leave them out, also those without a birth date', async () => {
    const text = await everything({ hideLiving: true, hideLivingDetailsOnly: false });
    expect(text).toContain('Ancestor');
    expect(text).not.toMatch(/Livia|Undated|Martin|Secret/);
  });

  it('shows everything when told to', async () => {
    const text = await everything({ hideLiving: false, hideLivingDetailsOnly: false });
    for (const word of ['SecretStreet', 'SecretSchool', 'SecretWedding', 'SecretPicture', 'SecretStory', 'SecretSource']) expect(text).toContain(word);
  });
});
