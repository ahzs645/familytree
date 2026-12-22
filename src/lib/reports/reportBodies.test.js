import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { getAppDataClient } from '../data/index.js';
import { loadCatalog, translate } from '../translate.js';
import { REPORT_BUILDERS, defaultOptionsForBuilder } from './config.js';
import { localizeReportAst } from './localizeReport.js';

// Every report is run on a small invented tree whose own words are all in
// Arabic; whatever Latin text is left was written by the app, not the family.
const ref = (id, type) => `${id}---${type}`;
const record = (recordName, recordType, fields) => ({
  recordName,
  recordType,
  fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { value }])),
});
const person = (id, first, last, gender, birth, death, more = {}) => record(id, 'Person', {
  firstName: first, lastName: last, gender, cached_fullName: `${first} ${last}`, cached_birthDate: birth,
  ...(death ? { cached_deathDate: death } : {}), ...more,
});
const EVENTS = [
  ['Birth', '12 MAY 1901'], ['Baptism', '2 JUN 1901'], ['Education', '1915'], ['Residence', '1925'],
  ['Occupation', '1922'], ['Death', '3 JAN 1980'], ['Burial', '4 JAN 1980'],
];
const RECORDS = [
  person('p1', 'سالم', 'المثال', 0, '12 MAY 1901', '3 JAN 1980'),
  person('p2', 'هدى', 'التجربة', 1, '1905', '1990'),
  person('p3', 'كريم', 'المثال', 0, '4 JUN 1930', '', { childOfFamily: 'f1' }),
  person('p4', 'ليلى', 'النموذج', 1, '1932', ''),
  person('p5', 'منى', 'المثال', 1, '1935', '1936', { childOfFamily: 'f1' }),
  record('f1', 'Family', { man: ref('p1', 'Person'), woman: ref('p2', 'Person'), cached_marriageDate: '1925' }),
  record('f2', 'Family', { man: ref('p3', 'Person'), woman: ref('p4', 'Person'), cached_marriageDate: '9 MAR 1955' }),
  record('f3', 'Family', { man: ref('p5', 'Person') }),
  record('c1', 'ChildRelation', { family: ref('f1', 'Family'), child: ref('p3', 'Person') }),
  record('c2', 'ChildRelation', { family: ref('f1', 'Family'), child: ref('p5', 'Person') }),
  record('pl1', 'Place', { placeName: 'قرية', cached_displayName: 'قرية' }),
  ...EVENTS.map(([type, date], index) => record(`e${index}`, 'PersonEvent', {
    person: ref('p1', 'Person'), conclusionType: ref(type, 'ConclusionPersonEventType'), date,
    place: ref('pl1', 'Place'), description: 'وصف', cause: 'سبب', agency: 'جهة',
  })),
  record('fe1', 'FamilyEvent', { family: ref('f1', 'Family'), conclusionType: ref('Marriage', 'ConclusionFamilyEventType'), date: '1925' }),
  record('fa1', 'PersonFact', { person: ref('p1', 'Person'), conclusionType: ref('EyeColor', 'ConclusionPersonFactType'), description: 'بني' }),
  record('s1', 'Source', { title: 'مصدر', date: '1950', text: 'نص' }),
  record('sr1', 'SourceRelation', { source: ref('s1', 'Source'), target: ref('p1', 'Person'), targetType: 'Person', page: '5', citation: 'نص' }),
  record('t1', 'ToDo', { title: 'مهمة', status: 'Open', priority: 'High', dueDate: '2030-01-01' }),
  record('1', 'Story', { title: 'قصة', text: 'With love', author: 'كاتب', date: '1999' }),
  record('ss1', 'StorySection', { story: ref('1', 'Story'), title: 'جزء' }),
  record('m1', 'MediaPicture', { caption: 'صورة' }),
];
const localization = { locale: 'ar', direction: 'rtl' };
const inArabic = (key, params) => translate(key, params, { localization });

// Proper names the app may use in any language.
const ALLOWED = /Ahnentafel|Gia phả|GeoNames|With love/g;

function textsOf(report) {
  return [report.title, ...report.blocks.flatMap((entry) => [
    entry.text, entry.caption, ...(entry.items || []), ...(entry.columns || []), ...(entry.rows || []).flat(),
  ])].filter(Boolean).map(String);
}

async function run(id, options = {}) {
  const builder = REPORT_BUILDERS.find((item) => item.id === id);
  const subject = builder.subjectType === 'Story' ? '1' : 'p1';
  const report = await builder.run(subject, { ...defaultOptionsForBuilder(builder), ...options, localization }, 'p4');
  return localizeReportAst(report, inArabic, localization);
}

beforeAll(async () => {
  await loadCatalog('ar');
  await getAppDataClient().records.importDataset({
    records: Object.fromEntries(RECORDS.map((item) => [item.recordName, item])),
  });
});

describe('reports in another language', () => {
  it.each(REPORT_BUILDERS.map((builder) => [builder.id, builder]))('%s has no English left in it', async (id, builder) => {
    const everything = {};
    for (const option of builder.optionsSchema || []) {
      if (option.type === 'boolean' && !option.key.startsWith('only')) everything[option.key] = true;
    }
    // World history itself is only written in English.
    const report = await run(id, { ...everything, showWorldHistory: false, includeHistoryEvents: false });
    expect(report.blocks.length).toBeGreaterThan(0);
    expect(textsOf(report).filter((text) => /[A-Za-z]{2,}/.test(text.replace(ALLOWED, '')))).toEqual([]);
  });

  it('follows the gender of the person and leaves the family’s own words alone', async () => {
    const life = textsOf(await run('narrative'));
    expect(life.find((text) => text.startsWith('وُلد سالم المثال'))).toBeTruthy();
    expect(life.find((text) => text.includes('78') || text.includes('٧٨'))).toBeTruthy(); // died before his birthday
    expect(textsOf(await run('story-report'))).toContain('With love');
  });

  it('does not say that a living person died', async () => {
    const builder = REPORT_BUILDERS.find((item) => item.id === 'narrative');
    const report = localizeReportAst(await builder.run('p3', { localization }), inArabic, localization);
    expect(textsOf(report).some((text) => text.startsWith('وُلد كريم'))).toBe(true);
    expect(textsOf(report).some((text) => text.startsWith('توفي'))).toBe(false);
  });

  it('lists marriages of a family with one partner, oldest first', async () => {
    const table = (await run('marriage-list')).blocks.find((entry) => entry.kind === 'table');
    expect(table.rows.map((row) => row[0])).toEqual(['سالم المثال', 'كريم المثال', 'منى المثال']);
  });

  it('puts the timeline in order of date, not of its text', async () => {
    const report = await REPORT_BUILDERS.find((item) => item.id === 'timeline-report').run(null, {});
    const dates = report.blocks.find((entry) => entry.kind === 'table').rows.map((row) => row[0]);
    expect(dates).toEqual(['12 MAY 1901', '2 JUN 1901', '1915', '1922', '1925', '1925', '3 JAN 1980', '4 JAN 1980']);
  });
});
