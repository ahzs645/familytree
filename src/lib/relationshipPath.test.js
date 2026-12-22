import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildRelationshipMatrix, collectRelatives, computeKinshipCoefficient, findRelationshipPath, findRelationshipPaths, relationshipLabel } from './relationshipPath.js';

const mockState = vi.hoisted(() => ({ db: null }));

vi.mock('./data/AppDataClient.js', () => ({
  getAppDataClient: () => ({ records: mockState.db }),
}));

describe('relationship path discovery', () => {
  beforeEach(() => {
    mockState.db = createMockDb([]);
  });

  it('keeps the single-path API compatible for direct parent paths', async () => {
    mockState.db = createMockDb([
      person('parent', 'Pat Parent'),
      person('child', 'Casey Child'),
      family('fam1', 'parent', null),
      childRelation('cr1', 'fam1', 'child'),
    ]);

    const path = await findRelationshipPath('child', 'parent');

    expect(path.label).toBe('Parent');
    expect(path.steps.map((step) => step.recordName)).toEqual(['child', 'parent']);
    expect(path.edgeCounts).toEqual({ parent: 1, child: 0, spouse: 0 });
  });

  it('returns multiple selectable bloodline paths when more than one route exists', async () => {
    mockState.db = createMockDb([
      person('father', 'Frank Doe'),
      person('mother', 'Mary Doe'),
      person('a', 'Alex Doe'),
      person('b', 'Bailey Doe'),
      family('fam1', 'father', 'mother'),
      childRelation('cr1', 'fam1', 'a'),
      childRelation('cr2', 'fam1', 'b'),
    ]);

    const result = await findRelationshipPaths('a', 'b', { bloodlineOnly: true, maxPaths: 4 });

    expect(result.paths).toHaveLength(2);
    expect(result.paths.map((path) => path.steps.map((step) => step.recordName))).toEqual([
      ['a', 'father', 'b'],
      ['a', 'mother', 'b'],
    ]);
    expect(result.selectedPathId).toBe(result.paths[0].id);
  });

  it('includes spouse paths by default and removes them in bloodline-only mode', async () => {
    mockState.db = createMockDb([
      person('a', 'Alex Doe'),
      person('b', 'Blair Doe'),
      family('fam1', 'a', 'b'),
    ]);

    const withSpouse = await findRelationshipPaths('a', 'b');
    const bloodlineOnly = await findRelationshipPaths('a', 'b', { bloodlineOnly: true });

    expect(withSpouse.paths).toHaveLength(1);
    expect(withSpouse.paths[0].label).toBe('Spouse');
    expect(withSpouse.paths[0].edgeCounts.spouse).toBe(1);
    expect(bloodlineOnly.paths).toEqual([]);
    expect(bloodlineOnly.selectedPathId).toBeNull();
  });

  it('localizes Arabic parent-side kinship labels', async () => {
    mockState.db = createMockDb([
      person('grandfather', 'جد', 0),
      person('father', 'أب', 0),
      person('uncle', 'عم', 0),
      person('me', 'أنا', 0),
      person('cousin', 'ابن العم', 0),
      family('fam1', 'grandfather', null),
      family('fam2', 'father', null),
      family('fam3', 'uncle', null),
      childRelation('cr1', 'fam1', 'father'),
      childRelation('cr2', 'fam1', 'uncle'),
      childRelation('cr3', 'fam2', 'me'),
      childRelation('cr4', 'fam3', 'cousin'),
    ]);

    const uncle = await findRelationshipPaths('me', 'uncle', { localization: { locale: 'ar' } });
    const cousin = await findRelationshipPaths('me', 'cousin', { localization: { locale: 'ar' } });

    expect(uncle.paths[0].label).toBe('عم');
    expect(cousin.paths[0].label).toBe('ابن عم');
  });

  it('localizes Arabic mother-side kinship labels', async () => {
    mockState.db = createMockDb([
      person('grandmother', 'جدة', 1),
      person('mother', 'أم', 1),
      person('aunt', 'خالة', 1),
      person('me', 'أنا', 0),
      person('cousin', 'بنت الخالة', 1),
      family('fam1', null, 'grandmother'),
      family('fam2', null, 'mother'),
      family('fam3', null, 'aunt'),
      childRelation('cr1', 'fam1', 'mother'),
      childRelation('cr2', 'fam1', 'aunt'),
      childRelation('cr3', 'fam2', 'me'),
      childRelation('cr4', 'fam3', 'cousin'),
    ]);

    const aunt = await findRelationshipPaths('me', 'aunt', { localization: { locale: 'ar' } });
    const cousin = await findRelationshipPaths('me', 'cousin', { localization: { locale: 'ar' } });

    expect(aunt.paths[0].label).toBe('خالة');
    expect(cousin.paths[0].label).toBe('ابنة خالة');
  });

  it('localizes Vietnamese kinship labels', async () => {
    mockState.db = createMockDb([
      person('grandfather', 'Ông Nội', 0),
      person('father', 'Cha', 0),
      person('aunt', 'Cô', 1),
      person('me', 'Tôi', 0),
      person('cousin', 'Anh Em Họ', 0),
      family('fam1', 'grandfather', null),
      family('fam2', 'father', null),
      family('fam3', null, 'aunt'),
      childRelation('cr1', 'fam1', 'father'),
      childRelation('cr2', 'fam1', 'aunt'),
      childRelation('cr3', 'fam2', 'me'),
      childRelation('cr4', 'fam3', 'cousin'),
    ]);

    const aunt = await findRelationshipPaths('me', 'aunt', { localization: { locale: 'vi' } });
    const cousin = await findRelationshipPaths('me', 'cousin', { localization: { locale: 'vi' } });

    expect(aunt.paths[0].label).toBe('cô');
    expect(cousin.paths[0].label).toBe('anh/chị/em họ');
  });

  it('respects maxDepth to prevent runaway traversal', async () => {
    mockState.db = createMockDb([
      person('grandparent', 'Gale Elder'),
      person('parent', 'Pat Parent'),
      person('child', 'Casey Child'),
      family('fam1', 'grandparent', null),
      family('fam2', 'parent', null),
      childRelation('cr1', 'fam1', 'parent'),
      childRelation('cr2', 'fam2', 'child'),
    ]);

    const tooShallow = await findRelationshipPaths('child', 'grandparent', { maxDepth: 1 });
    const enoughDepth = await findRelationshipPaths('child', 'grandparent', { maxDepth: 2 });

    expect(tooShallow.paths).toEqual([]);
    expect(enoughDepth.paths[0].steps.map((step) => step.recordName)).toEqual(['child', 'parent', 'grandparent']);
  });

  it('builds a pairwise relationship matrix for selected people', async () => {
    mockState.db = createMockDb([
      person('father', 'Frank Doe'),
      person('mother', 'Mary Doe'),
      person('a', 'Alex Doe'),
      person('b', 'Bailey Doe'),
      family('fam1', 'father', 'mother'),
      childRelation('cr1', 'fam1', 'a'),
      childRelation('cr2', 'fam1', 'b'),
    ]);

    const matrix = await buildRelationshipMatrix(['a', 'b'], { bloodlineOnly: true, maxPeople: 4 });

    expect(matrix.people.map((entry) => entry.id)).toEqual(['a', 'b']);
    expect(matrix.rows[0].cells.map((cell) => cell.label)).toEqual(['Self', 'Sibling']);
    expect(matrix.rows[1].cells.map((cell) => cell.label)).toEqual(['Sibling', 'Self']);
  });
});

describe('relationships through marriage and further generations', () => {
  const household = () => createMockDb([
    person('greatGrandfather', 'صالح', 0),
    person('grandfather', 'فارس', 0),
    person('father', 'ناصر', 0),
    person('mother', 'هناء', 1),
    person('secondWife', 'سمر', 1),
    person('me', 'وليد', 0),
    person('brother', 'زياد', 0),
    person('halfBrother', 'مازن', 0),
    person('brothersWife', 'ريم', 1),
    person('wife', 'دانة', 1),
    person('wifesFather', 'بدر', 0),
    family('f0', 'greatGrandfather', null),
    family('f1', 'grandfather', null),
    family('f2', 'father', 'mother'),
    family('f3', 'father', 'secondWife'),
    family('f4', 'brother', 'brothersWife'),
    family('f5', 'me', 'wife'),
    family('f6', 'wifesFather', null),
    childRelation('c0', 'f0', 'grandfather'),
    childRelation('c1', 'f1', 'father'),
    childRelation('c2', 'f2', 'me'),
    childRelation('c3', 'f2', 'brother'),
    childRelation('c4', 'f3', 'halfBrother'),
    childRelation('c5', 'f6', 'wife'),
  ]);
  const label = async (to, options = {}) => (
    (await findRelationshipPaths('me', to, { localization: { locale: 'ar' }, ...options })).paths[0]?.label
  );

  it('names in-laws, step-parents and great-grandparents in Arabic', async () => {
    mockState.db = household();
    expect(await label('secondWife')).toBe('زوجة الأب');
    expect(await label('wifesFather')).toBe('حمو');
    expect(await label('brothersWife')).toBe('زوجة الأخ');
    expect(await label('greatGrandfather')).toBe('والد الجد');
    expect(await label('brother')).toBe('أخ شقيق');
    expect(await label('halfBrother')).toBe('أخ لأب');
  });

  it('never offers a mother as the father’s wife, or a co-parent as blood', async () => {
    mockState.db = household();
    const { paths } = await findRelationshipPaths('me', 'mother', { localization: { locale: 'ar' } });
    expect(paths[0].label).toBe('أم');
    expect(paths.map((path) => path.label)).not.toContain('زوجة الأب');
    expect((await findRelationshipPaths('father', 'mother', { bloodlineOnly: true })).paths).toEqual([]);
  });

  it('labels a roster of relatives the same way', async () => {
    mockState.db = household();
    const relatives = await collectRelatives('me');
    const labels = Object.fromEntries(relatives.map((entry) => [entry.id, relationshipLabel(entry.steps, 'ar')]));
    expect(labels).toMatchObject({ halfBrother: 'أخ لأب', secondWife: 'زوجة الأب', wifesFather: 'حمو' });
  });
});

describe('computeKinshipCoefficient', () => {
  it('gives full siblings r = 0.5 and φ = 0.25 when grandparents are recorded', async () => {
    const records = [
      person('gf', 'Gerald', 0), person('gm', 'Greta', 1), person('dad', 'Dan', 0), person('mum', 'Mia', 1),
      person('a', 'Ann', 1), person('b', 'Ben', 0),
      family('f1', 'gf', 'gm'), family('f2', 'dad', 'mum'),
      childRelation('c1', 'f1', 'dad'), childRelation('c2', 'f2', 'a'), childRelation('c3', 'f2', 'b'),
    ];
    mockState.db = {
      ...createMockDb(records),
      query: vi.fn(async (type) => ({ records: records.filter((record) => record.recordType === type) })),
    };
    const result = await computeKinshipCoefficient('a', 'b');
    expect(result.relationshipCoefficient).toBe(0.5);
    expect(result.kinshipCoefficient).toBe(0.25);
    expect(result.contributions.map((entry) => entry.ancestorId).sort()).toEqual(['dad', 'mum']);
  });
});

describe('relationshipLabel', () => {
  it('labels removed cousin relationships in English', () => {
    expect(relationshipLabel(pathEdges(['parent', 'parent', 'parent', 'child', 'child']))).toBe('1st Cousin Once Removed');
    expect(relationshipLabel(pathEdges(['parent', 'parent', 'parent', 'parent', 'child', 'child']))).toBe('1st Cousin Twice Removed');
    expect(relationshipLabel(pathEdges(['parent', 'parent', 'parent', 'child', 'child', 'child']))).toBe('2nd Cousin');
  });
});

function createMockDb(records) {
  const byId = new Map(records.map((record) => [record.recordName, record]));
  return {
    get: vi.fn(async (recordName) => byId.get(recordName) || null),
    personsParents: vi.fn(async (personRecordName) => {
      const childRelations = records.filter((record) => record.recordType === 'ChildRelation' && refId(record.fields?.child) === personRecordName);
      return childRelations.map((relation) => {
        const fam = byId.get(refId(relation.fields?.family));
        return hydrateFamily(fam, byId);
      });
    }),
    childrenInformation: vi.fn(async (personRecordName) => {
      const families = records.filter((record) => {
        if (record.recordType !== 'Family') return false;
        return refId(record.fields?.man) === personRecordName || refId(record.fields?.woman) === personRecordName;
      });
      return families.map((fam) => {
        const manId = refId(fam.fields?.man);
        const womanId = refId(fam.fields?.woman);
        const partnerId = manId === personRecordName ? womanId : manId;
        const children = records
          .filter((record) => record.recordType === 'ChildRelation' && refId(record.fields?.family) === fam.recordName)
          .map((relation) => byId.get(refId(relation.fields?.child)))
          .filter(Boolean);
        return { family: fam, partner: byId.get(partnerId) || null, children };
      });
    }),
  };
}

function hydrateFamily(fam, byId) {
  if (!fam) return { family: null, man: null, woman: null };
  return {
    family: fam,
    man: byId.get(refId(fam.fields?.man)) || null,
    woman: byId.get(refId(fam.fields?.woman)) || null,
  };
}

function person(recordName, fullName, gender = 2) {
  return {
    recordName,
    recordType: 'Person',
    fields: { cached_fullName: field(fullName), gender: field(gender, 'INT64') },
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

function childRelation(recordName, familyRecordName, childRecordName) {
  return {
    recordName,
    recordType: 'ChildRelation',
    fields: {
      family: ref(familyRecordName, 'Family'),
      child: ref(childRecordName, 'Person'),
    },
  };
}

function field(value, type = 'STRING') {
  return { value, type };
}

function ref(recordName, recordType) {
  return { value: `${recordName}---${recordType}`, type: 'REFERENCE' };
}

function refId(input) {
  const value = input?.value ?? input;
  if (typeof value !== 'string') return null;
  return value.includes('---') ? value.slice(0, value.indexOf('---')) : value;
}

function pathEdges(edges) {
  return [
    { recordName: 'start', edgeFromPrev: null },
    ...edges.map((edge, index) => ({ recordName: `p${index}`, edgeFromPrev: edge })),
  ];
}
