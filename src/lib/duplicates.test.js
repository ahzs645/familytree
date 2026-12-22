import { describe, expect, it } from 'vitest';
import { duplicatePairKey, findDuplicatePersonCandidates } from './duplicates.js';

describe('duplicatePairKey', () => {
  it('is stable regardless of pair order', () => {
    const a = { recordName: 'person-b', recordType: 'Person' };
    const b = { recordName: 'person-a', recordType: 'Person' };

    expect(duplicatePairKey('Person', a, b)).toBe('Person:person-a:person-b');
    expect(duplicatePairKey('Person', b, a)).toBe('Person:person-a:person-b');
  });

  it('accepts raw record names', () => {
    expect(duplicatePairKey('Source', 's2', 's1')).toBe('Source:s1:s2');
  });
});

describe('findDuplicatePersonCandidates', () => {
  it('uses Gramps-style date, place, and parent signals for person matches', () => {
    const records = [
      person('p1', 'John', 'Smith', '1900', 0),
      person('p2', 'Jon', 'Smith', '1900', 0),
      person('father1', 'William', 'Smith', '1870', 0),
      person('father2', 'William', 'Smith', '1870', 0),
      place('birthplace', 'Salem, Essex, Massachusetts, USA'),
      event('b1', 'p1', 'Birth', '1900', 'birthplace'),
      event('b2', 'p2', 'Birth', '1900', 'birthplace'),
      family('fam1', 'father1', null),
      family('fam2', 'father2', null),
      childRelation('cr1', 'fam1', 'p1'),
      childRelation('cr2', 'fam2', 'p2'),
    ];

    const pairs = findDuplicatePersonCandidates(records, 0.82);

    const pair = pairs.find((candidate) => candidate.a.recordName === 'p1' && candidate.b.recordName === 'p2');
    expect(pair).toBeTruthy();
    expect(pair.reasons).toEqual(expect.arrayContaining([
      'Same birth year',
      'Same birth place',
      'Matching parent names',
    ]));
  });

  it('excludes ancestor and descendant pairs even when names and dates match', () => {
    const records = [
      person('parent', 'John', 'Smith', '1900', 0),
      person('child', 'John', 'Smith', '1900', 0),
      family('fam1', 'parent', null),
      childRelation('cr1', 'fam1', 'child'),
    ];

    expect(findDuplicatePersonCandidates(records, 0.1)).toEqual([]);
  });
});

describe('Arabic names', () => {
  const MALE = 0;
  const pairOf = (records, a, b, threshold) => findDuplicatePersonCandidates(records, threshold)
    .find((pair) => [pair.a.recordName, pair.b.recordName].sort().join() === [a, b].sort().join());

  it.each([
    ['أحمد', 'العلي', 'احمد', 'العلي'],
    ['عبد الله', 'العلي', 'عبدالله', 'علي'],
    ['فاطمة', 'الهادي', 'فاطمه', 'الهادى'],
    ['مُحمّد', 'الهاشمي', 'محـمد', 'الهاشمى'],
    ['إسراء', 'فؤاد', 'اسرا', 'فواد'],
    ['صلاح الدين', 'أبو بكر', 'صلاحالدين', 'ابوبكر'],
  ])('matches «%s %s» with «%s %s» born the same year', (first, last, otherFirst, otherLast) => {
    const records = [person('a', first, last, '1950', MALE), person('b', otherFirst, otherLast, '1950', MALE)];
    expect(pairOf(records, 'a', 'b')?.reasons).toContain('Identical names');
  });

  /** أحمد بن محمد بن علي entered twice, the second time with his own father and grandfather. */
  const twoLines = (grandfatherB = 'علي', fatherB = 'محمد') => [
    person('a', 'أحمد', '', '', MALE), person('fa', 'محمد', '', '', MALE), person('ga', 'علي', '', '', MALE),
    person('b', 'احمد', '', '', MALE), person('fb', fatherB, '', '', MALE), person('gb', grandfatherB, '', '', MALE),
    family('f1', 'fa', null), family('f2', 'ga', null), family('f3', 'fb', null), family('f4', 'gb', null),
    childRelation('c1', 'f1', 'a'), childRelation('c2', 'f2', 'fa'), childRelation('c3', 'f3', 'b'), childRelation('c4', 'f4', 'fb'),
  ];

  it('recognises a person by name, father and grandfather without dates or surname', () => {
    expect(pairOf(twoLines(), 'a', 'b')?.reasons).toContain('Same father and grandfather names');
    expect(pairOf(twoLines('حسن'), 'a', 'b')).toBeUndefined();
    expect(pairOf(twoLines('علي', 'محمود'), 'a', 'b')).toBeUndefined();
  });

  it('does not take cousins named after one grandfather for one person', () => {
    const records = [
      person('jad', 'سالم', 'العلي', '1900', MALE),
      person('u1', 'ناصر', 'العلي', '1930', MALE), person('u2', 'فهد', 'العلي', '1932', MALE),
      person('a', 'سالم', 'العلي', '1960', MALE), person('b', 'سالم', 'العلي', '1960', MALE),
      family('f0', 'jad', null), family('f1', 'u1', null), family('f2', 'u2', null),
      childRelation('c1', 'f0', 'u1'), childRelation('c2', 'f0', 'u2'), childRelation('c3', 'f1', 'a'), childRelation('c4', 'f2', 'b'),
    ];
    expect(findDuplicatePersonCandidates(records)).toEqual([]);
  });

  it('does not take a child named after a dead sibling for that sibling', () => {
    const siblings = (first, second) => {
      const records = [
        person('f', 'ناصر', 'العلي', '1920', MALE), person('m', 'هناء', 'العلي', '1925', 1),
        person('a', 'سالم', 'العلي', first.birth, MALE), person('b', 'سالم', 'العلي', second.birth, MALE),
        family('f1', 'f', 'm'), childRelation('c1', 'f1', 'a'), childRelation('c2', 'f1', 'b'),
      ];
      records[2].fields.cached_deathDate = field(first.death || '');
      return findDuplicatePersonCandidates(records);
    };
    expect(siblings({ birth: '1950', death: '1951' }, { birth: '1951' })).toEqual([]);
    expect(siblings({ birth: '', death: '1951' }, { birth: '1953' })).toEqual([]);
    expect(siblings({ birth: '', death: '1951' }, { birth: '' })).toEqual([]);
    // Entered twice: same parents, same name, same year.
    expect(siblings({ birth: '1950', death: '1951' }, { birth: '1950' })).toHaveLength(1);
  });

  it('never pairs a man with a woman', () => {
    const records = [person('a', 'نور', 'العلي', '1950', MALE), person('b', 'نور', 'العلي', '1950', 1)];
    expect(findDuplicatePersonCandidates(records)).toEqual([]);
  });

  it('stays fast when a thousand people share a surname', () => {
    const names = ['أحمد', 'محمد', 'علي', 'حسن', 'سالم', 'خالد', 'عمر', 'ناصر', 'فهد', 'بدر'];
    const records = Array.from({ length: 1000 }, (_, index) => (
      person(`p${index}`, `${names[index % 10]} ${names[Math.floor(index / 10) % 10]}`, 'العلي', String(1900 + (index % 97)), MALE)
    ));
    const start = performance.now();
    findDuplicatePersonCandidates(records);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

function person(recordName, firstName, lastName, birthDate = '', gender = 2) {
  return {
    recordName,
    recordType: 'Person',
    fields: {
      firstName: field(firstName),
      lastName: field(lastName),
      cached_birthDate: field(birthDate),
      gender: field(gender, 'NUMBER'),
    },
  };
}

function place(recordName, label) {
  return { recordName, recordType: 'Place', fields: { placeName: field(label), cached_normallocationString: field(label) } };
}

function event(recordName, personName, conclusionType, date, placeName) {
  return {
    recordName,
    recordType: 'PersonEvent',
    fields: {
      person: ref(personName, 'Person'),
      conclusionType: field(conclusionType),
      date: field(date),
      place: ref(placeName, 'Place'),
    },
  };
}

function family(recordName, man, woman) {
  return {
    recordName,
    recordType: 'Family',
    fields: {
      ...(man ? { man: ref(man, 'Person') } : {}),
      ...(woman ? { woman: ref(woman, 'Person') } : {}),
    },
  };
}

function childRelation(recordName, familyName, childName) {
  return {
    recordName,
    recordType: 'ChildRelation',
    fields: {
      family: ref(familyName, 'Family'),
      child: ref(childName, 'Person'),
    },
  };
}

function field(value, type = 'STRING') {
  return { value, type };
}

function ref(recordName, recordType) {
  return { value: `${recordName}---${recordType}`, type: 'REFERENCE' };
}
