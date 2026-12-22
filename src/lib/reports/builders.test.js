import { loadCatalog, translate } from '../translate.js';
import { localizeReportAst } from './localizeReport.js';
import * as appPreferences from '../appPreferences.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildChangesListReport, buildDNAReport, buildEventsList, buildGiaPhaLineageReport, buildKinshipReport, buildNarrativeReport, buildPersonEventsReport, buildStoryReport, buildTodayReport } from './builders.js';

const mockState = vi.hoisted(() => ({ db: null, assets: null }));

vi.mock('../data/AppDataClient.js', () => ({
  getAppDataClient: () => ({ records: mockState.db, assets: mockState.assets }),
}));

describe('report builders', () => {
  beforeEach(() => {
    mockState.db = createMockDb([]);
    mockState.assets = { get: vi.fn(async () => null), listForRecord: vi.fn(async () => []) };
  });

  it('builds a person events report with expected columns and linked family events', async () => {
    mockState.db = createMockDb([
      person('p1', 'John Doe'),
      person('p2', 'Jane Doe'),
      place('place1', 'Boston, Massachusetts'),
      family('fam1', 'p1', 'p2', 'John Doe & Jane Doe'),
      event('pe1', 'PersonEvent', { person: ref('p1', 'Person'), eventType: field('Birth'), date: field('1900-01-02'), place: ref('place1', 'Place'), description: field('Born at home'), agency: field('Boston Registry'), cause: field('Recorded cause') }),
      event('fe1', 'FamilyEvent', { family: ref('fam1', 'Family'), eventType: field('Marriage'), date: field('1920-03-04'), description: field('Wedding ceremony') }),
    ]);

    const report = await buildPersonEventsReport('p1');
    const table = report.blocks.find((entry) => entry.kind === 'table');

    expect(table.columns).toEqual(['Type', 'Date', 'Place', 'Description', 'Context']);
    expect(table.rows.length).toBeGreaterThanOrEqual(1);
    expect(table.rows).toContainEqual(['Birth', '1900-01-02', 'Boston, Massachusetts', 'Born at home · Authority: Boston Registry · Cause: Recorded cause', 'Personal event']);
    expect(table.rows).toContainEqual(['Marriage', '1920-03-04', '-', 'Wedding ceremony', 'Family with Jane Doe']);
  });

  it('builds a story report with section text and relations', async () => {
    mockState.db = createMockDb([
      person('p1', 'John Doe'),
      {
        recordName: 'story1',
        recordType: 'Story',
        fields: {
          title: field('Migration Story'),
          author: field('Family Historian'),
          text: field('Opening note.'),
        },
      },
      {
        recordName: 'section1',
        recordType: 'StorySection',
        fields: {
          story: ref('story1', 'Story'),
          title: field('Arrival'),
          text: field('They crossed the ocean.'),
          order: field(1, 'NUMBER'),
        },
      },
      {
        recordName: 'media1',
        recordType: 'MediaPicture',
        fields: { title: field('Harbor photo'), assetIds: field(['asset-1'], 'LIST') },
      },
      {
        recordName: 'storyrel1',
        recordType: 'StoryRelation',
        fields: { story: ref('story1', 'Story'), target: ref('p1', 'Person'), targetType: field('Person') },
      },
      {
        recordName: 'sectionrel1',
        recordType: 'StorySectionRelation',
        fields: { storySection: ref('section1', 'StorySection'), target: ref('media1', 'MediaPicture'), targetType: field('MediaPicture') },
      },
    ]);
    mockState.assets = { get: vi.fn(async () => ({ assetId: 'asset-1', mimeType: 'image/png', dataBase64: 'AAAA' })), listForRecord: vi.fn(async () => []) };

    const report = await buildStoryReport('story1');
    const paragraphs = report.blocks.filter((entry) => entry.kind === 'paragraph').map((entry) => entry.text);
    const relationTable = report.blocks.filter((entry) => entry.kind === 'table').at(-1);

    expect(paragraphs).toContain('They crossed the ocean.');
    expect(relationTable.columns).toEqual(['Scope', 'Target Type', 'Target', 'Record ID']);
    expect(relationTable.rows).toContainEqual(['Story', 'Person', 'John Doe', 'p1']);
    expect(relationTable.rows).toContainEqual(['Section: Arrival', 'Picture', 'Harbor photo', 'media1']);
    expect(report.blocks).toContainEqual(expect.objectContaining({ kind: 'image', src: 'data:image/png;base64,AAAA' }));
  });

  it('includes cause and authority in narrative output', async () => {
    mockState.db = createMockDb([
      person('p1', 'John Doe', { birth: '1900', death: '1980' }),
      event('pe-birth', 'PersonEvent', { person: ref('p1', 'Person'), eventType: field('Birth'), agency: field('City Registry') }),
      event('pe-death', 'PersonEvent', { person: ref('p1', 'Person'), eventType: field('Death'), agency: field('County Coroner'), cause: field('Pneumonia') }),
    ]);

    const report = await buildNarrativeReport('p1', 1);
    const paragraphs = report.blocks.filter((entry) => entry.kind === 'paragraph').map((entry) => entry.text);
    expect(paragraphs).toContain('Birth: recorded by City Registry.');
    expect(paragraphs).toContain('The recorded cause of death was Pneumonia.');
    expect(paragraphs).toContain('The death was recorded by County Coroner.');
  });

  it('reads canonical extended fields in the configurable events list', async () => {
    mockState.db = createMockDb([
      person('p1', 'John Doe'),
      event('pe1', 'PersonEvent', {
        person: ref('p1', 'Person'),
        eventType: field('Death'),
        date: field('1980-05-10'),
        time: field('14:35'),
        address: field('12 Registry Road'),
        agency: field('County Coroner'),
        cause: field('Pneumonia'),
      }),
    ]);

    const report = await buildEventsList({ showTime: true, showAddress: true, showAuthority: true, showCause: true });
    const table = report.blocks.find((entry) => entry.kind === 'table');
    expect(table.columns).toEqual(['Type', 'Date', 'Owner', 'Place', 'Description', 'Time', 'Address', 'Authority', 'Cause']);
    expect(table.rows).toContainEqual(['Death', '1980-05-10', 'John Doe', '-', '-', '14:35', '12 Registry Road', 'County Coroner', 'Pneumonia']);
  });

  it('keeps the events of living people out of the events list, also of those without a birth date', async () => {
    mockState.db = createMockDb([
      person('p1', 'Somebody Undated'),
      person('p2', 'Long Dead'),
      event('e1', 'PersonEvent', { person: ref('p1', 'Person'), eventType: field('Residence'), date: field('2001') }),
      event('e2', 'PersonEvent', { person: ref('p2', 'Person'), eventType: field('Burial'), conclusionType: ref('Burial', 'ConclusionPersonEventType'), date: field('1901') }),
    ]);
    const policy = vi.spyOn(appPreferences, 'getActivePrivacyPolicy');
    const listed = async () => (await buildEventsList({})).blocks.find((entry) => entry.kind === 'table').rows.flat().join(' ');
    expect(await listed()).toContain('2001');
    for (const hideLivingDetailsOnly of [true, false]) {
      policy.mockReturnValue({ hideLivingPersons: true, hideLivingDetailsOnly });
      expect(await listed()).toContain('1901');
      expect(await listed()).not.toContain('2001');
    }
    policy.mockRestore();
  });

  it('handles same-person kinship paths', async () => {
    mockState.db = createMockDb([person('p1', 'John Doe')]);

    const report = await buildKinshipReport('p1', 'p1');
    const paragraph = report.blocks.find((entry) => entry.kind === 'paragraph');
    const table = report.blocks.find((entry) => entry.kind === 'table');

    expect(paragraph.text).toBe('Relationship: Same person');
    expect(table.rows).toContainEqual(['1', 'Start', 'John Doe', '-']);
  });

  it('handles kinship no-path cases without throwing', async () => {
    mockState.db = createMockDb([person('p1', 'John Doe'), person('p2', 'Mary Smith')]);

    const report = await buildKinshipReport('p1', 'p2');
    const paragraph = report.blocks.find((entry) => entry.kind === 'paragraph');
    const table = report.blocks.find((entry) => entry.kind === 'table');

    expect(paragraph.text).toBe('No relationship path found between John Doe and Mary Smith.');
    expect(table.rows).toEqual([['John Doe', 'Mary Smith', 'No path found']]);
  });

  it('builds a Vietnamese-oriented gia pha lineage report', async () => {
    mockState.db = createMockDb([
      person('grandfather', 'Nguyễn Văn Tổ', { birth: '1850' }),
      person('father', 'Nguyễn Văn Cha', { birth: '1880-01-02' }),
      person('mother', 'Trần Thị Mẹ', { birth: '1884' }),
      person('root', 'Nguyễn Văn Gốc', { birth: '1910-03-04' }),
      person('spouse', 'Lê Thị Phối', { birth: '1912' }),
      person('child', 'Nguyễn Văn Con', { birth: '1940' }),
      family('fam-anc', 'grandfather', null, 'Nguyễn ancestors'),
      family('fam-parent', 'father', 'mother', 'Parents'),
      family('fam-root', 'root', 'spouse', 'Root family'),
      childRelation('cr-father', 'fam-anc', 'father'),
      childRelation('cr-root', 'fam-parent', 'root'),
      childRelation('cr-child', 'fam-root', 'child'),
    ]);

    const report = await buildGiaPhaLineageReport('root', 3);
    const tables = report.blocks.filter((entry) => entry.kind === 'table');

    expect(report.title).toBe('Gia phả / Family Lineage — Nguyễn Văn Gốc');
    expect(tables[0].columns).toEqual(['Đời', 'Vai trò', 'Mã nhánh', 'Họ tên', 'Sinh', 'Mất']);
    expect(tables[0].rows).toContainEqual(['2', 'Cha', 'F', 'Nguyễn Văn Cha', '1880-01-02', '-']);
    // The dates are written out with the rest, in the language of the report.
    await loadCatalog('vi');
    const vietnamese = { locale: 'vi' };
    const written = localizeReportAst(report, (key, params) => translate(key, params, { localization: vietnamese }), vietnamese);
    expect(written.blocks.filter((entry) => entry.kind === 'table')[0].rows)
      .toContainEqual(['2', 'Cha', 'F', 'Nguyễn Văn Cha', '2 thg 1, 1880', '-']);
    expect(tables[1].columns).toEqual(['Đời', 'Vai trò', 'Mã nhánh', 'Họ tên', 'Sinh', 'Mất', 'Phối ngẫu', 'Con']);
    expect(tables[1].rows).toContainEqual(['1', 'Gốc', '1', 'Nguyễn Văn Gốc', '1910-03-04', '-', 'Lê Thị Phối', 'Nguyễn Văn Con']);
  });

  it('builds a grouped Today report from person and family events', async () => {
    mockState.db = createMockDb([
      person('p1', 'Ada Smith', { birth: '1900-08-01' }),
      family('f1', 'p1', null, 'Smith family'),
      event('fe1', 'FamilyEvent', { family: ref('f1', 'Family'), eventType: field('Marriage'), date: field('1920-08-01') }),
    ]);
    const report = await buildTodayReport({ forDate: '2026-08-01', groupByEventType: true });
    expect(report.blocks.filter((entry) => entry.kind === 'title').map((entry) => entry.text)).toEqual(expect.arrayContaining(['Birth', 'Marriage']));
    expect(report.blocks.filter((entry) => entry.kind === 'table').flatMap((entry) => entry.rows)).toEqual(expect.arrayContaining([
      ['Ada Smith', '1900-08-01', '126'],
      ['Smith family', '1920-08-01', '106'],
    ]));
  });

  it('builds DNA report rows with normalized kinds and data/file presence', async () => {
    mockState.db = createMockDb([
      person('p1', 'Ada Smith'),
      { recordName: 'dna1', recordType: 'DNATestResult', fields: { person: ref('p1', 'Person'), testName: field('Kit A'), testType: field('Y-DNA'), lab: field('Lab'), haplogroup: field('R1b'), ystrMarkers: field('12=13'), rawDataFileName: field('kit.zip') } },
    ]);
    const report = await buildDNAReport();
    expect(report.blocks.find((entry) => entry.kind === 'table').rows).toContainEqual(['Ada Smith', 'Kit A', 'YDNA', 'Lab', 'R1b', 'Yes', 'kit.zip']);
  });

  it('filters and groups change-list rows with author and existence', async () => {
    mockState.db = createMockDb([
      person('p1', 'Ada Smith'),
      { recordName: 'c1', recordType: 'ChangeLogEntry', fields: { target: ref('p1', 'Person'), targetType: field('Person'), timestamp: field('2026-01-01T00:00:00Z'), author: field('Ada'), changeType: field('Change'), summary: field('Updated') } },
      { recordName: 'c2', recordType: 'ChangeLogEntry', fields: { target: ref('missing', 'Source'), targetType: field('Source'), timestamp: field('2025-01-01T00:00:00Z'), author: field('Ben'), changeType: field('Delete'), summary: field('Deleted') } },
    ]);
    const report = await buildChangesListReport({ includeSources: false, groupBy: 'author', showAuthor: true, showStillExists: true });
    expect(report.blocks.find((entry) => entry.kind === 'title' && entry.level === 2)?.text).toBe('Ada');
    expect(report.blocks.find((entry) => entry.kind === 'table').rows[0]).toEqual(expect.arrayContaining(['Ada', 'Yes']));
  });
});

function createMockDb(records) {
  const byId = new Map(records.map((record) => [record.recordName, record]));
  return {
    get: vi.fn(async (recordName) => byId.get(recordName) || null),
    query: vi.fn(async (recordType, options = {}) => {
      let found = records.filter((record) => record.recordType === recordType);
      if (options.referenceField && options.referenceValue) {
        found = found.filter((record) => refId(record.fields?.[options.referenceField]) === options.referenceValue);
      }
      return { records: found.slice(0, options.limit || 500), hasMore: found.length > (options.limit || 500) };
    }),
    personsParents: vi.fn(async (personRecordName) => {
      const childRelations = records.filter((record) => record.recordType === 'ChildRelation' && refId(record.fields?.child) === personRecordName);
      return Promise.all(childRelations.map(async (relation) => {
        const fam = byId.get(refId(relation.fields?.family));
        return hydrateFamily(fam, byId);
      }));
    }),
    childrenInformation: vi.fn(async (personRecordName) => {
      const families = records.filter((record) => {
        if (record.recordType !== 'Family') return false;
        return refId(record.fields?.man) === personRecordName || refId(record.fields?.woman) === personRecordName;
      });
      return Promise.all(families.map(async (fam) => {
        const manId = refId(fam.fields?.man);
        const womanId = refId(fam.fields?.woman);
        const partnerId = manId === personRecordName ? womanId : manId;
        const children = records
          .filter((record) => record.recordType === 'ChildRelation' && refId(record.fields?.family) === fam.recordName)
          .map((relation) => byId.get(refId(relation.fields?.child)))
          .filter(Boolean);
        return { family: fam, partner: byId.get(partnerId) || null, children };
      }));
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

function person(recordName, fullName, options = {}) {
  return {
    recordName,
    recordType: 'Person',
    fields: {
      cached_fullName: field(fullName),
      ...(options.birth ? { cached_birthDate: field(options.birth) } : {}),
      ...(options.death ? { cached_deathDate: field(options.death) } : {}),
    },
  };
}

function family(recordName, man, woman, familyName) {
  return {
    recordName,
    recordType: 'Family',
    fields: {
      man: ref(man, 'Person'),
      woman: ref(woman, 'Person'),
      cached_familyName: field(familyName),
    },
  };
}

function place(recordName, displayName) {
  return {
    recordName,
    recordType: 'Place',
    fields: { cached_standardizedLocationString: field(displayName) },
  };
}

function event(recordName, recordType, fields) {
  return { recordName, recordType, fields };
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
