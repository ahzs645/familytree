import { describe, expect, it } from 'vitest';
import { computeRichStatistics } from './genealogyMetrics.js';
import { placeCountry } from './placeCountry.js';
import { familyStatistic } from './graphs/familyStatistics.js';

const place = (recordName, fields) => ({
  recordName,
  recordType: 'Place',
  fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { value }])),
});
const en = { locale: 'en' };

describe('placeCountry', () => {
  it('reads the country the place records, and otherwise a country at the end of its name', () => {
    expect(placeCountry(place('a', { placeName: 'Elmville', placetemplate_keyname_country: 'Canada' }), en)).toBe('Canada');
    expect(placeCountry(place('b', { placeName: 'Elmville, Ontario, Canada' }), en)).toBe('Canada');
    expect(placeCountry(place('c', { placeName: 'USA' }), en)).toBe('United States');
  });

  it('does not take a town or a province for a country', () => {
    expect(placeCountry(place('a', { placeName: 'Elmville' }), en)).toBe('');
    expect(placeCountry(place('b', { placeName: 'Elmville, Oakshire' }), en)).toBe('');
  });

  it('keeps a country that no longer exists when the place records it', () => {
    expect(placeCountry(place('a', { placetemplate_keyname_country: 'Prussia' }), en)).toBe('Prussia');
  });

  it('shows one name in the reader’s language', () => {
    expect(placeCountry(place('a', { placeName: 'Elmville, Canada' }), { locale: 'ar' })).toBe('كندا');
  });
});

it('counts one country once however it is written, and opens the same places', () => {
  const places = [
    place('a', { placeName: 'Elmville, Iraq' }),
    place('b', { placeName: 'قرية، العراق' }),
    place('c', { placeName: 'Elmville' }),
  ];
  const records = { persons: [], families: [], childRelations: [], places, personEvents: [], familyEvents: [], facts: [] };
  const statistics = computeRichStatistics(records);
  expect(statistics.countriesByCount).toEqual([{ name: 'Iraq', count: 2 }]);
  expect(statistics.coverage.countries).toMatchObject({ sample: 2, population: 3 });
  const { categories, series } = familyStatistic('countries', records);
  expect([...series[0].ids[categories.findIndex((country) => country.value === 'Iraq')]].sort()).toEqual(['a', 'b']);
});
