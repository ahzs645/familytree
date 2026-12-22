import { describe, expect, it } from 'vitest';
import { livingPersonIds } from './livingPeople.js';

const fields = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }]));
const person = (recordName, values = {}) => ({ recordName, recordType: 'Person', fields: fields(values) });
const family = (recordName, man, woman) => ({ recordName, fields: fields({ man, woman }) });
const child = (familyId, id) => ({ recordName: `${familyId}-${id}`, fields: fields({ family: familyId, child: id }) });
const living = (tree, options) => [...livingPersonIds(tree, { thisYear: 2020, ...options })].sort();

describe('livingPersonIds', () => {
  it('goes by the dates where there are any', () => {
    expect(living({
      persons: [person('young', { cached_birthDate: '1990' }), person('old', { cached_birthDate: '1900' }), person('died', { cached_birthDate: '1990', cached_deathDate: '2010' })],
    })).toEqual(['young']);
  });

  it('counts somebody nothing is known about as living', () => {
    expect(living({ persons: [person('who'), person('dead', { isDeceased: true })] })).toEqual(['who']);
  });

  it('takes a burial without a date for a death', () => {
    const personEvents = [{ recordName: 'e', fields: fields({ person: 'a', conclusionType: 'UniqueID_PersonEvent_Burial---ConclusionPersonEventType' }) }];
    expect(living({ persons: [person('a')], personEvents })).toEqual([]);
  });

  it('estimates from relatives, however far away the nearest date is', () => {
    const persons = [person('grandfather'), person('father'), person('mother'), person('son', { cached_birthDate: '1940' }), person('grandson'), person('stranger')];
    const families = [family('f1', 'grandfather'), family('f2', 'father', 'mother'), family('f3', 'son')];
    const childRels = [child('f1', 'father'), child('f2', 'son'), child('f3', 'grandson')];
    // The parents would be about 108: still possible.
    expect(living({ persons, families, childRels })).toEqual(['father', 'grandson', 'mother', 'son', 'stranger']);
    expect(living({ persons, families, childRels }, { undated: 'estimate' })).toEqual(['father', 'grandson', 'mother', 'son']);
    expect(living({ persons, families, childRels }, { undated: 'dead' })).toEqual(['son']);
    expect(living({ persons, families, childRels }, { years: 60 })).toEqual(['grandson', 'stranger']);
  });
});
