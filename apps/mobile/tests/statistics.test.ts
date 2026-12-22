import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countryName } from '@core/placeCountry.js';
import { formatList } from '@core/i18n.js';
import { loadStatistics } from '../src/data/statistics';
import { createTree, useDriversForTesting } from '../src/data/treeLibrary';
import '../src/i18n/messages';
import { memoryDrivers } from './nodeDriver';
import { sampleDataset } from './fixtures';

const at = (locale: string) => ({ locale, direction: locale === 'ar' ? 'rtl' : 'ltr', numberingSystem: locale === 'ar' ? 'arab' : 'latn', calendar: 'gregory' });

const dataset = () => {
  const data = sampleDataset();
  data.records.place = { recordName: 'place', recordType: 'Place', fields: { placeName: { value: 'Basra, Iraq', type: 'STRING' } } };
  return data;
};

describe('statistics', () => {
  beforeEach(() => useDriversForTesting(memoryDrivers()));

  it('takes its numbers and words from the shared graphs', async () => {
    await createTree('Olive', dataset());
    const stats = await loadStatistics(at('en'));
    expect(stats).toMatchObject({ people: 10, averageAge: 70, averageOf: { sample: 1, total: 10 }, withBirth: 3 });
    const graph = (id: string) => stats.graphs.find((entry) => entry.id === id)!;
    expect(graph('gender').rows.map((row) => [row.label, row.total])).toEqual([['Male', 5], ['Female', 5]]);
    expect(graph('birthsByCentury').rows.map((row) => row.total)).toEqual([1, 2]);
    expect(graph('surnames').rows).toHaveLength(1);
    expect(graph('completeness').percent).toBe(true);
    for (const { title, note, rows } of stats.graphs) {
      for (const words of [title, note, ...rows.map((row) => row.label)]) expect(words).not.toMatch(/^(statistics|graphs)\./);
    }
  });

  it('speaks the language of the app', async () => {
    await createTree('Olive', dataset());
    for (const [locale, country] of [['ar', 'العراق'], ['vi', 'Iraq'], ['en', 'Iraq']] as const) {
      const { graphs } = await loadStatistics(at(locale));
      expect(graphs.find((entry) => entry.id === 'countries')!.rows[0]!.label).toBe(country);
    }
  });

  it('counts nothing in an empty tree', async () => {
    await createTree('Empty', { records: {}, assets: [] });
    expect(await loadStatistics(at('en'))).toMatchObject({ people: 0, graphs: [] });
  });
});

describe('what the phones’ JavaScript engine lacks', () => {
  const { DisplayNames, ListFormat } = Intl;
  afterEach(() => Object.assign(Intl, { DisplayNames, ListFormat }));

  it('is filled in for the names of countries and for lists', async () => {
    Object.assign(Intl, { DisplayNames: undefined, ListFormat: undefined });
    vi.resetModules();
    await import('../src/i18n/polyfills');
    expect(Intl.DisplayNames).toBeTypeOf('function');
    expect(countryName('IQ', { locale: 'ar' } as never)).toBe('العراق');
    expect(countryName('VN', { locale: 'vi' } as never)).toBe('Việt Nam');
    expect(formatList(['أ', 'ب'], { locale: 'ar' } as never)).toBe('أ وب');
    const started = Date.now();
    const fresh = await import('@core/placeCountry.js');
    expect(fresh.placeCountry({ fields: { placeName: { value: 'بغداد، العراق' } } } as never, { locale: 'en' } as never)).toBe('Iraq');
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
