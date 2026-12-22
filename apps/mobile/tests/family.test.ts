import { describe, expect, it } from 'vitest';
import { matchesSearchText } from '@core/i18n.js';
import { FamilyModel } from '../src/data/family';
import { searchPeople } from '../src/data/search';
import { person, sampleRecords } from './fixtures';

const ids = (people: { id: string }[]) => people.map((entry) => entry.id);

describe('family model', () => {
  const model = new FamilyModel(sampleRecords());

  it('links parents, partners, children and siblings', () => {
    expect(model.person('salim')).toMatchObject({ fatherId: 'adam', motherId: 'huda', sex: 'male', birthYear: 1920 });
    expect(ids(model.children('salim'))).toEqual(['omar', 'ziad', 'noor']);
    expect(ids(model.siblings('rana'))).toEqual(['salim']);
    expect(model.ownFamilies('salim').map((family) => model.partnerIn(family, 'salim')?.id)).toEqual(['layla', 'mona']);
    expect(model.descendantCount('adam')).toBe(6);
    expect(model.ancestorCount('yusuf')).toBe(5);
    expect(model.defaultPersonId()).toBe('salim');
  });

  it('writes patronymics in the script of the name', () => {
    const father = new FamilyModel(sampleRecords(), { nameStyle: 'father' });
    expect(father.person('salim')?.name).toBe('سليم بن آدم الزيتوني');
    expect(father.person('rana')?.name).toBe('رنا بنت آدم الزيتوني');
    const lineage = new FamilyModel(sampleRecords(), { nameStyle: 'lineage' });
    expect(lineage.person('yusuf')?.name).toBe('يوسف بن عُمر بن سليم بن آدم الزيتوني');
  });

  it('describes people without a name by their father', () => {
    const nameless = person('x', '', 1);
    nameless.fields = { gender: { value: 1 } };
    const records = [...sampleRecords(), nameless, {
      recordName: 'f1-x', recordType: 'ChildRelation', fields: { family: { value: 'f1---Family' }, child: { value: 'x---Person' } },
    }];
    expect(new FamilyModel(records).person('x')).toMatchObject({ named: false, name: 'بنت آدم' });
  });

  it('withholds dates of people who may be living', () => {
    const year = new Date().getFullYear() - 30;
    const records = [person('young', 'Sami', 0, { cached_birthDate: { value: String(year) } }), person('old', 'Adam', 0, { cached_birthDate: { value: '1850' } })];
    const masked = new FamilyModel(records, { maskLiving: true });
    expect(masked.person('young')).toMatchObject({ masked: true, birth: '', birthYear: null });
    expect(masked.person('old')).toMatchObject({ masked: false, birthYear: 1850 });
  });
});

describe('people search', () => {
  const model = new FamilyModel(sampleRecords());
  const localization = { locale: 'ar' };

  it('finds the same people as the shared matcher', () => {
    for (const query of ['عمر', 'omar', 'ادم', 'أدم', 'ليلي', 'zay', 'يوسف عمر', 'الزيتوني', 'zzz', 'سل', 'yousef']) {
      const expected = model.people
        .filter((entry) => matchesSearchText(entry.searchText, query, localization as never))
        .map((entry) => entry.id).sort();
      expect(ids(searchPeople(model, query, localization)).sort(), query).toEqual(expected);
    }
  });

  it('ranks names that start with the query first', () => {
    expect(searchPeople(model, 'سليم', localization)[0]?.id).toBe('salim');
  });
});
