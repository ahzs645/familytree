import { describe, expect, it } from 'vitest';
import { STATISTICS, statisticGraph } from './index.js';
import { familyStatistic, fiveNumbers } from './familyStatistics.js';
import { graphFromStatistic, listTitle } from './statisticGraphs.js';
import { graphCsv, graphReadout, graphSpec } from './spec.js';
import { GRAPH_THEMES } from './theme.js';

const field = (value) => ({ value });
const person = (id, { name = 'Ada', surname = 'Moss', sex = 1, birth, death } = {}) => ({
  recordName: id,
  recordType: 'Person',
  fields: { firstName: field(name), lastName: field(surname), gender: field(sex), cached_birthDate: field(birth), cached_deathDate: field(death) },
});
const family = (id, man, woman, marriage) => ({ recordName: id, recordType: 'Family', fields: { man: field(man), woman: field(woman), cached_marriageDate: field(marriage) } });
const child = (familyId, childId) => ({ recordName: `${familyId}-${childId}`, recordType: 'ChildRelation', fields: { family: field(familyId), child: field(childId) } });

const tree = () => ({
  persons: [
    person('a', { name: 'Ada', birth: '3 MAR 1850', death: '1 MAR 1910' }),
    person('b', { name: 'Ben', sex: 0, birth: '1845', death: '1860' }),
    person('c', { name: 'ada ', birth: '12 MAR 1881', death: '1 JAN 1880' }),
    person('d', { name: 'Cem', sex: 2, birth: 'BET 1870 AND 1880', death: '1999' }),
    person('e', { name: 'Dee', birth: '1870-07-09' }),
    person('f', { name: 'Eli', sex: 0, surname: '', birth: '' }),
    person('g', { name: 'Fay', birth: '3050' }),
  ],
  families: [family('f1', 'b', 'a', '1872'), family('f2', 'f', 'e', ''), family('f3', 'b', 'e', '1848')],
  familyEvents: [{ recordName: 'm', recordType: 'FamilyEvent', fields: { family: field('f2'), conclusionType: field('Marriage'), date: field('4 MAY 1901') } }],
  childRelations: [child('f1', 'c'), child('f1', 'd')],
  places: [],
  personEvents: [{ recordName: 'j', recordType: 'PersonEvent', fields: { person: field('a'), conclusionType: field('Occupation'), description: field('Weaver') } }],
  facts: [],
});
const cells = (model) => Object.fromEntries(model.series.map((row) => [row.key, Object.fromEntries(model.categories.map((c, i) => [c.value ?? c.from, row.ids[i]]).filter(([, ids]) => ids.length))]));

describe('family statistics', () => {
  it('counts ages by sex and leaves out dates that cannot be right', () => {
    const model = familyStatistic('ageAtDeath', tree());
    // Ada died two days before turning 60. c died before being born, d would have been 129.
    expect(cells(model)).toEqual({ female: { 50: ['a'] }, male: { 10: ['b'] } });
    expect([model.used, model.total, model.impossible]).toEqual([2, 7, 2]);
  });

  it('puts births, marriages and deaths into one row of decades without gaps', () => {
    const model = familyStatistic('eventsOverTime', tree());
    expect(model.categories.map((c) => c.from)).toEqual([1840, 1850, 1860, 1870, 1880, 1890, 1900, 1910, 1920, 1930, 1940, 1950, 1960, 1970, 1980, 1990]);
    expect(cells(model)).toEqual({
      birth: { 1840: ['b'], 1850: ['a'], 1870: ['d', 'e'], 1880: ['c'] },
      marriage: { 1840: ['f3'], 1870: ['f1'], 1900: ['f2'] },
      death: { 1860: ['b'], 1880: ['c'], 1910: ['a'], 1990: ['d'] },
    });
  });

  it('widens the periods instead of drawing hundreds of decades', () => {
    const records = { persons: [person('x', { birth: '1010' }), person('y', { birth: '1995' })], families: [] };
    const { categories } = familyStatistic('eventsOverTime', records);
    expect(categories.length).toBeLessThanOrEqual(40);
    expect(categories[0]).toEqual({ type: 'period', from: 1000, to: 1024 });
  });

  it('reads the month only from dates that name one', () => {
    expect(cells(familyStatistic('birthMonths', tree()))).toEqual({ birth: { 3: ['a', 'c'], 7: ['e'] } });
    expect(cells(familyStatistic('marriageMonths', tree()))).toEqual({ marriage: { 5: ['f2'] } });
    const rows = familyStatistic('birthMonthsOverTime', tree()).series.map((row) => [row.label.from, row.values.reduce((a, b) => a + b)]);
    expect(rows).toEqual([[1850, 1], [1860, 0], [1870, 1], [1880, 1]]);
  });

  it('takes the age at marriage from both spouses and refuses one at three or before birth', () => {
    const model = familyStatistic('ageAtMarriage', tree());
    expect(cells(model)).toEqual({ people: { 20: ['a'], 25: ['b'], 30: ['e'] } });
    expect([model.used, model.total, model.impossible, model.median]).toEqual([3, 6, 2, 27]);
  });

  it('groups spellings of a name, splits it by sex and follows it over time', () => {
    const records = tree();
    records.persons.push(person('h', { name: 'Ada', sex: 0, birth: '1900' }));
    const model = familyStatistic('givenNames', records);
    expect(model.categories[0].value).toBe('Ada');
    expect(model.series.map((row) => [row.key, row.values[0]])).toEqual([['male', 1], ['female', 2], ['unknown', 0]]);
    expect(familyStatistic('namesOverTime', records).series.map((row) => row.label.value)).toEqual(['Ada']);
    expect(familyStatistic('surnames', records).series[0].values).toEqual([7]);
  });

  it('counts families by children, and what is filled in with the people who lack it', () => {
    expect(cells(familyStatistic('childrenPerFamily', tree()))).toEqual({ families: { 0: ['f2', 'f3'], 2: ['f1'] } });
    const model = familyStatistic('completeness', tree());
    const birth = model.categories.findIndex((c) => c.value === 'birthDate');
    expect(model.series[0].ids[birth]).toEqual(['f', 'g']);
    expect(Math.round(model.series[0].values[birth])).toBe(71);
  });

  it('summarises lifespans in five numbers', () => {
    expect(fiveNumbers([1, 2, 3, 4])).toEqual({ min: 1, q1: 1.75, median: 2.5, q3: 3.25, max: 4, n: 4 });
    expect(familyStatistic('lifespanByCentury', tree()).boxes).toEqual([{ min: 15, q1: 26, median: 37, q3: 48, max: 59, n: 2 }]);
  });

  it('is null where there is nothing to show', () => {
    const none = { persons: [person('x', { name: '', surname: '' })], families: [], places: [] };
    for (const id of ['eventsOverTime', 'ageAtDeath', 'lifespanByCentury', 'ageAtMarriage', 'childrenPerFamily', 'birthMonths', 'birthMonthsOverTime', 'givenNames', 'surnames', 'namesOverTime', 'countries', 'occupations']) {
      expect(familyStatistic(id, none), id).toBeNull();
    }
  });
});

describe('statisticGraph', () => {
  it('draws every statistic in each language and theme with real text', () => {
    const records = tree();
    for (const name of STATISTICS.filter((id) => id !== 'countries' && id !== 'namesOverTime')) {
      for (const [locale, theme] of [['en', 'print'], ['ar', 'dark'], ['vi', 'light']]) {
        const graph = statisticGraph(name, records, { localization: { locale }, theme, width: 360 });
        expect(graph.svg, name).toMatch(/^<svg /);
        expect(graph.svg.includes('direction="rtl"')).toBe(locale === 'ar');
        expect(graph.svg).not.toMatch(/textLength|undefined|NaN|graphs\.|statistics\./);
        expect(graph.title).not.toBe('');
        expect(graph.table.rows.length).toBeGreaterThan(0);
      }
    }
  });

  it('names the only sex there is, instead of leaving its colour unexplained', () => {
    const records = { persons: [person('x', { name: 'Uma' }), person('y', { name: 'Vera' })], families: [] };
    const { svg, spec } = statisticGraph('givenNames', records);
    expect(spec.options.legend).toBe('bottom');
    expect(svg).toContain('>Female<');
  });

  it('uses the digits of the language and says what was left out', () => {
    const graph = statisticGraph('ageAtDeath', tree(), { localization: { locale: 'ar', numberingSystem: 'arab' } });
    expect(graph.svg).toContain('٥٠–٥٩');
    expect(graph.note).toContain('٢');
    expect(statisticGraph('ageAtDeath', tree()).note).toBe('Based on 2 of 7 people. Left out because the dates cannot be right: 2.');
  });

  it('does not count people the privacy policy hides', () => {
    const records = tree();
    const year = new Date().getFullYear() - 5;
    records.persons.push(person('kid', { name: 'Zed', birth: String(year) }), { ...person('secret', { name: 'Yan', birth: '1850' }), fields: { ...person('secret', { name: 'Yan' }).fields, isPrivate: field(true) } });
    expect(statisticGraph('givenNames', records).svg).toMatch(/Zed/);
    const shared = statisticGraph('givenNames', records, { privacy: { hideMarkedPrivate: true, hideLivingPersons: true } });
    expect(shared.svg).not.toMatch(/Zed|Yan/);
    const masked = statisticGraph('eventsOverTime', records, { privacy: { hideMarkedPrivate: true, hideLivingPersons: true, hideLivingDetailsOnly: true } });
    expect(masked.table.rows.some(([period]) => period.startsWith(String(Math.floor(year / 10) * 10)))).toBe(false);
  });
});

describe('plain graphs', () => {
  const localization = { locale: 'en', direction: 'ltr' };
  const graph = {
    kind: 'segments', title: 'Origins', categoryTitle: 'Origin', valueTitle: 'Share',
    categories: [{ label: '=North', full: '=North' }, { label: 'South', full: 'South' }],
    series: [{ label: 'Share', values: [3, 1], colors: ['#111111', '#222222'] }],
  };

  it('gives parts as shares in the read-out, the table and the file', () => {
    expect(graphReadout(graph, 0, 1, { theme: GRAPH_THEMES.light, localization }).rows[0].value).toBe('25%');
    expect(graphCsv(graph, localization)).toBe("Origin,Share\r\n'=North,75\r\nSouth,25\r\n");
    expect(graphSpec(graph, { theme: GRAPH_THEMES.light, localization, width: 300 }).parts[0]).toEqual({ label: '=North', value: 3, color: '#111111' });
  });

  it('names a list after what was pressed', () => {
    const model = graphFromStatistic(familyStatistic('eventsOverTime', tree()), localization);
    expect(listTitle(model, 2, 1)).toBe('1850–1859 · Deaths');
    expect(listTitle(graphFromStatistic(familyStatistic('completeness', tree()), localization), 0, 2)).toBe('Birth date: missing');
  });
});
