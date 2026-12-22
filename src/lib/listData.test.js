import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isPatrilinealNameTree,
  loadDistinctivePersonRows,
  loadFactRows,
  loadLdsOrdinanceRows,
  loadMarriageRows,
  loadPersonAnalysisRows,
  loadPersonRows,
  patrilinealNameShare,
} from './listData.js';
import { Gender } from '../models/index.js';

const mockState = vi.hoisted(() => ({ db: null }));

vi.mock('./data/AppDataClient.js', () => ({
  getAppDataClient: () => ({ records: mockState.db }),
}));

describe('list data helpers', () => {
  beforeEach(() => {
    mockState.db = createMockDb([]);
  });

  it('detects distinctive markers and rule-based person signals', async () => {
    mockState.db = createMockDb([
      person('p1', 'Ada Lovelace', { distinctivePerson: field(true), isBookmarked: field(true), thumbnailFileIdentifier: field('thumb') }),
      person('p2', 'No', { firstName: field('No'), lastName: field(''), cached_birthDate: field('1900') }),
    ]);

    const rows = await loadDistinctivePersonRows();
    const ada = rows.find((row) => row.id === 'p1');
    const noSurname = rows.find((row) => row.id === 'p2');

    expect(ada.markerField).toBe('distinctivePerson');
    expect(ada.tags).toEqual(expect.arrayContaining(['Marked: distinctivePerson', 'Bookmarked', 'Has photo']));
    expect(noSurname.tags).toContain('Missing surname');
  });

  it('builds person analysis metrics for missing dates and duplicate risks', async () => {
    mockState.db = createMockDb([
      person('p1', 'Sam Reed', { cached_birthDate: field('1900') }),
      person('p2', 'Sam Reed', { cached_birthDate: field('1900') }),
      person('p3', 'Alex Stone'),
      family('fam1', 'p1', 'missing-person'),
      childRelation('cr1', 'missing-family', 'p3'),
    ]);

    const rows = await loadPersonAnalysisRows();
    const sam = rows.find((row) => row.personId === 'p1');
    const alex = rows.find((row) => row.personId === 'p3');

    expect(sam.duplicateRisk).toBe('High');
    expect(sam.missingDates).toContain('Death');
    expect(sam.orphanedRelationships).toBeGreaterThan(0);
    expect(alex.relationshipIssues).toContain('Child relation cr1 references a missing family');
  });

  it('labels Mac-style person fact identifiers for display', async () => {
    mockState.db = createMockDb([
      person('p1', 'Jane Doe'),
      {
        recordName: 'fact1',
        recordType: 'PersonFact',
        fields: {
          person: ref('p1', 'Person'),
          conclusionType: ref('_PersonFact_EyeColor', 'ConclusionPersonFactType'),
          description: field('Brown'),
        },
      },
    ]);

    const rows = await loadFactRows();

    expect(rows).toContainEqual(expect.objectContaining({
      personName: 'Jane Doe',
      factType: '_PersonFact_EyeColor',
      factTypeLabel: 'Eye Color',
      value: 'Brown',
    }));
  });

  it('uses custom person fact type names when no catalog label exists', async () => {
    mockState.db = createMockDb([
      person('p1', 'Jane Doe'),
      {
        recordName: 'fact1',
        recordType: 'PersonFact',
        fields: {
          person: ref('p1', 'Person'),
          conclusionType: ref('UniqueID_PersonFact_FavoriteFood', 'ConclusionPersonFactType'),
          description: field('Dolma'),
        },
      },
    ]);

    const rows = await loadFactRows();

    expect(rows[0]).toEqual(expect.objectContaining({
      factType: 'UniqueID_PersonFact_FavoriteFood',
      factTypeLabel: 'Favorite Food',
    }));
  });

  it('gates LDS ordinances when no LDS-like schema exists', async () => {
    mockState.db = createMockDb([person('p1', 'Jane Doe')]);

    const result = await loadLdsOrdinanceRows();

    expect(result.schemaPresent).toBe(false);
    expect(result.rows).toEqual([]);
  });

  it('lists LDS ordinance-like rows when schema fields are present', async () => {
    mockState.db = createMockDb([
      person('p1', 'Jane Doe'),
      {
        recordName: 'ord1',
        recordType: 'Ordinance',
        fields: {
          person: ref('p1', 'Person'),
          ordinanceType: field('Endowment'),
          templeName: field('Salt Lake Temple'),
          completedDate: field('1901-02-03'),
          status: field('Complete'),
        },
      },
    ]);

    const result = await loadLdsOrdinanceRows();

    expect(result.schemaPresent).toBe(true);
    expect(result.detectedSchema).toContain('Ordinance');
    expect(result.rows).toContainEqual(expect.objectContaining({
      ownerId: 'p1',
      ownerName: 'Jane Doe',
      ordinance: 'Endowment',
      temple: 'Salt Lake Temple',
      status: 'Complete',
    }));
  });

  it('does not list event-type definitions, or records that merely mention the words', async () => {
    mockState.db = createMockDb([
      person('p1', 'Jane Doe', { note: field('Received confirmation of the temple visit') }),
      {
        recordName: 'UniqueID_PersonEvent_LDSBaptism',
        recordType: 'ConclusionPersonEventType',
        fields: { ordinance: field('_PersonEvent_LDSBaptism') },
      },
      {
        recordName: 'UniqueID_FamilyEvent_Divorce_Filing',
        recordType: 'ConclusionFamilyEventType',
        fields: { identifier: field('_FamilyEvent_Divorce_Filing_Confirmation') },
      },
      { recordName: 'tpl1', recordType: 'SourceTemplate', fields: { name: field('Sealed records') } },
    ]);

    const result = await loadLdsOrdinanceRows();

    expect(result.rows).toEqual([]);
    expect(result.schemaPresent).toBe(false);
  });

  it('lists an event recorded with an LDS type', async () => {
    mockState.db = createMockDb([
      person('p1', 'Jane Doe'),
      {
        recordName: 'pe1',
        recordType: 'PersonEvent',
        fields: {
          person: ref('p1', 'Person'),
          conclusionType: ref('UniqueID_PersonEvent_LDSBaptism', 'ConclusionPersonEventType'),
          date: field('1901-02-03'),
        },
      },
      {
        recordName: 'pe2',
        recordType: 'PersonEvent',
        fields: { person: ref('p1', 'Person'), conclusionType: ref('UniqueID_PersonEvent_Illness', 'ConclusionPersonEventType') },
      },
    ]);

    const result = await loadLdsOrdinanceRows();

    expect(result.rows).toEqual([expect.objectContaining({ id: 'pe1', ownerName: 'Jane Doe', ordinance: 'LDS Baptism' })]);
  });

  it('counts children per family and puts undated marriages last', async () => {
    const dated = (id, date) => {
      const record = family(id, 'p1', 'x');
      return { ...record, fields: { ...record.fields, cached_marriageDate: field(date) } };
    };
    mockState.db = createMockDb([
      person('p1', 'Sam Reed'),
      family('undated', 'p1', 'x'),
      dated('late', '3 March 1950'),
      dated('early', 'ABT 1901'),
      childRelation('cr1', 'late', 'c1'),
      childRelation('cr2', 'late', 'c2'),
    ]);

    const rows = await loadMarriageRows();

    expect(rows.map((row) => row.id)).toEqual(['early', 'late', 'undated']);
    expect(rows.map((row) => row.childrenCount)).toEqual([0, 2, 0]);
  });
});

describe('Arabic lineage column default', () => {
  const ENGLISH = { locale: 'en', direction: 'ltr' };

  it('keeps the column on for a patrilineal Arabic tree', async () => {
    mockState.db = createMockDb(arabicTree());

    const rows = await loadPersonRows();

    expect(rows.find((row) => row.id === 'child').arabicPatrilinealName).toBe('يوسف بن أحمد بن رعد');
    expect(patrilinealNameShare(rows)).toBeGreaterThan(0.5);
    expect(isPatrilinealNameTree(rows, ENGLISH)).toBe(true);
  });

  it('defaults the column off for an all-Latin English tree', async () => {
    mockState.db = createMockDb(englishTree());

    const rows = await loadPersonRows();

    // The chain is still built out of Arabic connectives — which is exactly why
    // "this row has an arabicPatrilinealName" is not usable as the signal.
    expect(rows.find((row) => row.id === 'child').arabicPatrilinealName).toBe('John بن Samir بن Edward');
    expect(patrilinealNameShare(rows)).toBe(0);
    expect(isPatrilinealNameTree(rows, ENGLISH)).toBe(false);
  });

  it('keeps the column on whenever the reader is working in Arabic or RTL', async () => {
    mockState.db = createMockDb(englishTree());

    const rows = await loadPersonRows();

    expect(isPatrilinealNameTree(rows, { locale: 'ar', direction: 'rtl' })).toBe(true);
    expect(isPatrilinealNameTree(rows, { locale: 'en', direction: 'rtl' })).toBe(true);
  });

  it('still names a record with no given name after its father', async () => {
    mockState.db = createMockDb(arabicTree());

    const rows = await loadPersonRows();
    const nameless = rows.find((row) => row.id === 'nameless');

    // Independent of the column: this substitution is what keeps hundreds of
    // nameless records distinguishable from each other.
    expect(nameless.fullName).toBe('ابن أحمد بن رعد');
    expect(nameless.nameIsPatrilineal).toBe(true);
  });
});

function arabicTree() {
  return [
    person('grandfather', 'رعد الجليل', { gender: field(Gender.Male, 'NUMBER') }),
    person('father', 'أحمد الجليل', { gender: field(Gender.Male, 'NUMBER') }),
    person('child', 'يوسف الجليل', { gender: field(Gender.Male, 'NUMBER') }),
    namelessPerson('nameless', Gender.Male),
    family('fam1', 'grandfather', 'unknown-woman'),
    family('fam2', 'father', 'unknown-woman'),
    childRelation('cr1', 'fam1', 'father'),
    childRelation('cr2', 'fam2', 'child'),
    childRelation('cr3', 'fam2', 'nameless'),
  ];
}

function englishTree() {
  return [
    person('grandfather', 'Edward Blake', { gender: field(Gender.Male, 'NUMBER') }),
    person('father', 'Samir Blake', { gender: field(Gender.Male, 'NUMBER') }),
    person('child', 'John Blake', { gender: field(Gender.Male, 'NUMBER') }),
    family('fam1', 'grandfather', 'unknown-woman'),
    family('fam2', 'father', 'unknown-woman'),
    childRelation('cr1', 'fam1', 'father'),
    childRelation('cr2', 'fam2', 'child'),
  ];
}

function namelessPerson(recordName, gender) {
  return {
    recordName,
    recordType: 'Person',
    fields: { gender: field(gender, 'NUMBER') },
  };
}

function createMockDb(records) {
  return {
    all: vi.fn(async () => records),
    query: vi.fn(async (recordType, options = {}) => {
      let found = records.filter((record) => record.recordType === recordType);
      if (options.referenceField && options.referenceValue) {
        found = found.filter((record) => readRefId(record.fields?.[options.referenceField]) === options.referenceValue);
      }
      return { records: found.slice(0, options.limit || 500), hasMore: found.length > (options.limit || 500) };
    }),
  };
}

function person(recordName, fullName, extraFields = {}) {
  const [firstName = '', lastName = ''] = fullName.split(/\s+/, 2);
  return {
    recordName,
    recordType: 'Person',
    fields: {
      firstName: field(firstName),
      lastName: field(lastName),
      cached_fullName: field(fullName),
      ...extraFields,
    },
  };
}

function family(recordName, man, woman) {
  return {
    recordName,
    recordType: 'Family',
    fields: {
      man: ref(man, 'Person'),
      woman: ref(woman, 'Person'),
    },
  };
}

function childRelation(recordName, familyId, childId) {
  return {
    recordName,
    recordType: 'ChildRelation',
    fields: {
      family: ref(familyId, 'Family'),
      child: ref(childId, 'Person'),
    },
  };
}

function field(value, type = 'STRING') {
  return { value, type };
}

function ref(recordName, recordType) {
  return { value: `${recordName}---${recordType}`, type: 'REFERENCE' };
}

function readRefId(input) {
  const value = input?.value ?? input;
  if (typeof value !== 'string') return null;
  return value.includes('---') ? value.slice(0, value.indexOf('---')) : value;
}
