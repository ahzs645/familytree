import { afterEach, describe, expect, it } from 'vitest';
import { setAppDataClientForTesting } from '../data/index.js';
import { buildGedcom, buildGedcomPackage, GEDCOM_VERSIONS } from '../gedcomExport.js';
import { analyzeGedcomText, buildGedcomDataset, parseGedcom } from '../gedcomImport.js';

afterEach(() => setAppDataClientForTesting(null));

const ref = (id, type) => ({ value: `${id}---${type}`, type: 'REFERENCE' });
const field = (value) => ({ value, type: 'STRING' });

function record(recordType, recordName, fields) {
  return {
    recordName,
    recordType,
    fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value && typeof value === 'object' ? value : field(value)])),
  };
}

const person = (id, firstName, lastName, gender, fields = {}) => record('Person', id, { firstName, lastName, gender: { value: gender }, ...fields });
const personEvent = (id, personId, type, fields = {}) => record('PersonEvent', id, {
  person: ref(personId, 'Person'), conclusionType: ref(`UniqueID_PersonEvent_${type}`, 'ConclusionPersonEventType'), ...fields,
});
const fact = (id, personId, type, description, fields = {}) => record('PersonFact', id, {
  person: ref(personId, 'Person'), conclusionType: ref(type, 'ConclusionPersonFactType'), description, ...fields,
});
const name = (id, personId, type, fields) => record('AdditionalName', id, {
  person: ref(personId, 'Person'), conclusionType: ref(type, 'ConclusionAdditionalNameType'), ...fields,
});

/** An invented family: every kind of record the exporter knows. */
function inventedTree() {
  return [
    person('p1', 'سالم', 'النجار', 0, { nameMiddle: 'فهد', namePrefix: 'الحاج', cached_birthDate: '1900', ownReferenceNumber: '17-A', familySearchID: 'ABCD-123' }),
    person('p2', 'ليلى', 'الخياط', 1, { cached_birthDate: '1910-05-01', cached_deathDate: '12 رمضان 1380 هـ' }),
    person('p3', 'عبد الله', 'النجار', 0, { nameMiddle: 'سالم' }),
    person('p4', 'Mariam', 'O@k', 1, { nameSuffix: 'II' }),
    person('p5', 'زينب', 'الحداد', 1, { isDeceased: { value: true } }),
    person('p6', 'Karim', 'Haddad', 0),
    person('p7', 'Nour', '', 2),
    record('Family', 'f1', { man: ref('p1', 'Person'), woman: ref('p2', 'Person'), cached_marriageDate: '1930-01-15' }),
    record('Family', 'f2', { man: ref('p6', 'Person'), woman: ref('p5', 'Person') }),
    record('ChildRelation', 'c1', { family: ref('f1', 'Family'), child: ref('p3', 'Person'), order: { value: 1 } }),
    record('ChildRelation', 'c2', { family: ref('f1', 'Family'), child: ref('p4', 'Person'), order: { value: 0 }, fatherRelationType: 'Adopted', motherRelationType: 'Adopted' }),
    record('ChildRelation', 'c3', { family: ref('f2', 'Family'), child: ref('p7', 'Person'), fatherRelationType: 'Biological', motherRelationType: 'Step' }),

    personEvent('e1', 'p1', 'Birth', { date: '10 04 1900', assignedPlace: ref('pl1', 'Place'), userDescription: 'وُلد في بيت العائلة' }),
    personEvent('e2', 'p2', 'Death', {}),
    personEvent('e3', 'p1', 'Occupation', { userDescription: 'نجار', date: 'FROM 1920 TO 1950' }),
    personEvent('e4', 'p1', 'Nationality', { userDescription: 'عراقي' }),
    personEvent('e5', 'p3', 'Birth', { date: '1380 هـ' }),
    personEvent('e6', 'p3', 'Circumcision', { date: 'ABT 1387 AH' }),
    personEvent('e7', 'p4', 'Birth', { date: 'BET 1940 AND 1945', cause: '', agency: 'Registry' }),
    personEvent('e8', 'p4', 'Graduation', { date: '2000-06', time: '14:35', address: '1 Main Road\nFloor 2' }),
    personEvent('e9', 'p1', 'الحج', { date: 'ذو الحجة ١٣٥٠', userDescription: 'مع القافلة' }),
    record('FamilyEvent', 'fe1', { family: ref('f1', 'Family'), conclusionType: ref('UniqueID_FamilyEvent_MarriageReligion', 'ConclusionFamilyEventType'), date: '1930-01-15', assignedPlace: ref('pl1', 'Place') }),
    record('FamilyEvent', 'fe2', { family: ref('f2', 'Family'), conclusionType: ref('Separation', 'ConclusionFamilyEventType'), date: 'AFT 1970' }),

    fact('x1', 'p1', 'TribeName', 'بنو مثال'),
    fact('x2', 'p1', 'Clan', 'آل النجار'),
    fact('x3', 'p1', 'EyeColor', 'بني'),
    fact('x4', 'p4', 'Phone', '555-0100', { date: '1999' }),
    fact('x5', 'p4', 'NationalID', '12345'),

    name('n1', 'p1', 'Kunya', { name: 'أبو عبد الله' }),
    name('n2', 'p1', 'Laqab', { name: 'الأعرج' }),
    name('n3', 'p2', 'MarriedName', { name: 'النجار', lastName: 'النجار' }),
    name('n4', 'p4', 'Nickname', { name: 'Mimi' }),
    name('n5', 'p4', 'ArtistsName', { name: 'Mariam Star' }),
    name('n6', 'p6', 'ReligiousName', { name: 'Yusuf' }),

    record('Place', 'pl1', { placeName: 'Exampleville, Sample Province, Iraq', coordinate: ref('co1', 'Coordinate') }),
    record('Coordinate', 'co1', { place: ref('pl1', 'Place'), latitude: { value: 33.3125 }, longitude: { value: -44.361488 } }),

    record('AssociateRelation', 'a1', { sourcePerson: ref('p1', 'Person'), targetPerson: ref('p6', 'Person'), relationType: ref('BestFriend', 'ConclusionAssociateRelationType'), type: 'BestFriend', date: '1935' }),
    record('AssociateRelation', 'a2', { sourceFamily: ref('f1', 'Family'), targetPerson: ref('p6', 'Person'), relationType: ref('WitnessOfMarriage', 'ConclusionAssociateRelationType'), type: 'WitnessOfMarriage' }),
    record('MilkKinship', 'm1', { child: ref('p7', 'Person'), nursingMother: ref('p2', 'Person'), milkFather: ref('p1', 'Person'), startDate: '1340 هـ', endDate: '1342 هـ', notes: 'خمس رضعات', isActive: { value: false } }),
    record('MilkKinship', 'm2', { child: ref('p7', 'Person'), milkFather: ref('p6', 'Person'), isActive: { value: true } }),

    record('Source', 's1', { title: 'سجل النفوس', author: 'دائرة الأحوال', text: 'first line\n  indented @line', note: 'copy', sourceRepository: ref('r1', 'SourceRepository') }),
    record('SourceRepository', 'r1', { name: 'Example Archive', address: '5 Archive Road', phone: '555-0199' }),
    record('SourceRelation', 'sr1', { source: ref('s1', 'Source'), target: ref('p1', 'Person'), targetType: 'Person', page: '12', text: 'household', note: 'faded' }),
    record('SourceRelation', 'sr2', { source: ref('s1', 'Source'), target: ref('e1', 'PersonEvent'), targetType: 'PersonEvent', page: '13' }),
    record('SourceRelation', 'sr3', { source: ref('s1', 'Source'), target: ref('f1', 'Family'), targetType: 'Family' }),
    record('SourceRelation', 'sr4', { source: ref('s1', 'Source'), target: ref('x1', 'PersonFact'), targetType: 'PersonFact' }),
    record('Note', 'no1', { person: ref('p1', 'Person'), text: `${'كَلِمَاتٌ طَوِيلَةٌ '.repeat(40)}\nemail someone@example.test`, title: 'سيرة' }),
    record('Note', 'no2', { target: ref('f1', 'Family'), targetType: 'Family', text: '@ starts with an at sign' }),
  ];
}

function useRecords(records) {
  setAppDataClientForTesting({
    records: { query: async (type) => ({ records: records.filter((item) => item.recordType === type) }) },
    meta: { get: async () => null },
  });
}

async function exportAndImport(version, records = inventedTree(), options = {}) {
  useRecords(records);
  const text = await buildGedcom({ version, ...options });
  return { text, imported: parseGedcom(text) };
}

const value = (item, key) => item?.fields?.[key]?.value;
const id = (reference) => String(reference || '').split('---')[0];

/** Look records up by what they say, since import gives them new ids. */
function reader(records) {
  const ofType = (type) => records.filter((item) => item.recordType === type);
  const byName = (first) => ofType('Person').find((item) => value(item, 'firstName') === first);
  const nameOf = (reference) => value(records.find((item) => item.recordName === id(reference)), 'firstName');
  const typesOf = (type, owner, ownerField = 'person') => Object.fromEntries(ofType(type)
    .filter((item) => id(value(item, ownerField)) === owner.recordName)
    .map((item) => [value(item, 'conclusionType'), item]));
  return { ofType, byName, nameOf, typesOf };
}

describe('what the exporter used to get wrong', () => {
  it('writes birth and death once when both a cached date and an event exist', async () => {
    const { text } = await exportAndImport('5.5.1');
    const salim = text.split('\n0 ').find((block) => block.startsWith('@I1@'));
    const layla = text.split('\n0 ').find((block) => block.startsWith('@I2@'));
    expect(salim.match(/^1 BIRT/gm)).toHaveLength(1);
    expect(salim).toContain('2 DATE 10 APR 1900');
    // The event has no date of its own, so the cached one goes into it.
    expect(layla.match(/^1 DEAT/gm)).toHaveLength(1);
    expect(layla).toContain('2 DATE INT 27 FEB 1961 (12 رمضان 1380 هـ)');
  });

  it('writes the marriage once, whichever kind of marriage the event is', async () => {
    const { text } = await exportAndImport('5.5.1');
    expect(text.match(/^1 MARR/gm)).toHaveLength(1);
    expect(text).toContain('1 MARR\n2 TYPE Religious\n2 DATE 15 JAN 1930');
  });

  it('writes no ISO dates', async () => {
    for (const version of GEDCOM_VERSIONS) {
      const { text } = await exportAndImport(version);
      expect(text).not.toMatch(/^\d+ DATE .*\d{4}-\d/m);
      expect(text).toMatch(/^1 DATE \d{1,2} [A-Z]{3} \d{4}$/m);
    }
  });

  it('uses the standard tag for types stored the way the Mac app stores them', async () => {
    const { text } = await exportAndImport('5.5.1');
    expect(text).toContain('1 GRAD\n2 DATE JUN 2000');
    expect(text).toContain('1 OCCU نجار');
  });

  it('leaves out the events of living people whose details are hidden', async () => {
    const year = new Date().getFullYear() - 20;
    const { text } = await exportAndImport('5.5.1', [
      person('p1', 'Younes', 'Example', 0, { cached_birthDate: String(year) }),
      personEvent('e1', 'p1', 'Birth', { date: String(year) }),
      fact('x1', 'p1', 'Phone', '555-0142'),
    ], { hideLivingDetailsOnly: true, hideLiving: true });
    expect(text).toContain('Younes /Example/');
    expect(text).not.toContain(String(year));
    expect(text).not.toContain('555-0142');
  });
});

describe.each(GEDCOM_VERSIONS)('GEDCOM %s round trip of an invented tree', (version) => {
  it('brings back every record', async () => {
    const { imported } = await exportAndImport(version);
    const count = (records) => records.reduce((counts, item) => ({ ...counts, [item.recordType]: (counts[item.recordType] || 0) + 1 }), {});
    const expected = count(inventedTree());
    // A birth known only from the cached date, and a death known only from the
    // "deceased" mark, come back as events.
    expected.PersonEvent += 2;
    expect(count(imported)).toEqual(expected);
  });

  it('keeps people and their names', async () => {
    const { ofType, byName, typesOf } = reader((await exportAndImport(version)).imported);
    const salim = byName('سالم');
    expect(salim.fields).toMatchObject({
      nameMiddle: { value: 'فهد' }, lastName: { value: 'النجار' }, namePrefix: { value: 'الحاج' }, gender: { value: 0 },
      ownReferenceNumber: { value: '17-A' }, familySearchID: { value: 'ABCD-123' },
    });
    expect(byName('عبد الله').fields).toMatchObject({ nameMiddle: { value: 'سالم' } });
    expect(byName('Mariam').fields).toMatchObject({ lastName: { value: 'O@k' }, nameSuffix: { value: 'II' } });
    expect(value(byName('Nour'), 'gender')).toBe(2);
    expect(value(byName('زينب'), 'isDeceased')).toBe(true);
    const names = ofType('AdditionalName').map((item) => [value(item, 'conclusionType'), value(item, 'name')]);
    expect(names.sort()).toEqual([
      ['ArtistsName', 'Mariam Star'], ['Kunya', 'أبو عبد الله'], ['Laqab', 'الأعرج'], ['MarriedName', 'النجار'], ['Nickname', 'Mimi'], ['ReligiousName', 'Yusuf'],
    ].sort());
    expect(value(typesOf('AdditionalName', byName('ليلى')).MarriedName, 'lastName')).toBe('النجار');
  });

  it('keeps events, facts and the wording of Hijri dates', async () => {
    const { byName, typesOf, ofType } = reader((await exportAndImport(version)).imported);
    const salim = typesOf('PersonEvent', byName('سالم'));
    expect(salim.Birth.fields).toMatchObject({ date: { value: '10 APR 1900' }, description: { value: 'وُلد في بيت العائلة' } });
    expect(salim.Occupation.fields).toMatchObject({ date: { value: 'FROM 1920 TO 1950' }, description: { value: 'نجار' } });
    expect(value(salim.Nationality, 'description')).toBe('عراقي');
    expect(salim['الحج'].fields).toMatchObject({ date: { value: 'ذو الحجة ١٣٥٠' }, description: { value: 'مع القافلة' } });
    expect(value(typesOf('PersonEvent', byName('ليلى')).Death, 'date')).toBe('12 رمضان 1380 هـ');
    expect(value(byName('ليلى'), 'cached_deathDate')).toBe('12 رمضان 1380 هـ');
    const abdullah = typesOf('PersonEvent', byName('عبد الله'));
    expect(value(abdullah.Birth, 'date')).toBe('1380 هـ');
    expect(value(abdullah.Circumcision, 'date')).toBe('ABT 1387 AH');
    expect(typesOf('PersonEvent', byName('Mariam')).Graduation.fields).toMatchObject({
      date: { value: 'JUN 2000' }, time: { value: '14:35' }, address: { value: '1 Main Road\nFloor 2' },
    });
    expect(ofType('FamilyEvent').map((item) => value(item, 'conclusionType')).sort()).toEqual(['MarriageReligion', 'Separation']);
    expect(ofType('PersonFact').map((item) => [value(item, 'conclusionType'), value(item, 'description')]).sort()).toEqual([
      ['Clan', 'آل النجار'], ['EyeColor', 'بني'], ['NationalID', '12345'], ['Phone', '555-0100'], ['TribeName', 'بنو مثال'],
    ]);
  });

  it('keeps how children belong to their parents, in order', async () => {
    const { ofType, nameOf } = reader((await exportAndImport(version)).imported);
    expect(ofType('ChildRelation').map((item) => [nameOf(value(item, 'child')), value(item, 'fatherRelationType'), value(item, 'motherRelationType')])).toEqual([
      ['Mariam', 'Adopted', 'Adopted'],
      ['عبد الله', undefined, undefined],
      ['Nour', 'Biological', 'Step'],
    ]);
  });

  it('keeps associates and milk kinship apart', async () => {
    const { ofType, nameOf } = reader((await exportAndImport(version)).imported);
    const [friend, witness] = ofType('AssociateRelation').sort((a, b) => value(a, 'relationType').localeCompare(value(b, 'relationType')));
    expect(friend.fields).toMatchObject({ relationType: { value: 'BestFriend' }, date: { value: '1935' } });
    expect(nameOf(value(friend, 'targetPerson'))).toBe('Karim');
    expect(value(witness, 'relationType')).toBe('WitnessOfMarriage');
    expect(value(witness, 'sourceFamily')).toMatch(/---Family$/);

    const [both, fatherOnly] = ofType('MilkKinship').sort((a, b) => Number(!!value(b, 'nursingMother')) - Number(!!value(a, 'nursingMother')));
    expect([value(both, 'child'), value(both, 'nursingMother'), value(both, 'milkFather')].map(nameOf)).toEqual(['Nour', 'ليلى', 'سالم']);
    expect(both.fields).toMatchObject({ startDate: { value: '1340 هـ' }, endDate: { value: '1342 هـ' }, notes: { value: 'خمس رضعات' }, isActive: { value: false } });
    expect(nameOf(value(fatherOnly, 'milkFather'))).toBe('Karim');
    expect(value(fatherOnly, 'nursingMother')).toBeUndefined();
  });

  it('keeps places, notes, sources and what they are attached to', async () => {
    const { ofType } = reader((await exportAndImport(version)).imported);
    expect(ofType('Coordinate')[0].fields).toMatchObject({ latitude: { value: 33.3125 }, longitude: { value: -44.361488 } });
    const notes = ofType('Note');
    expect(notes.map((item) => value(item, 'targetType')).sort()).toEqual(['Family', 'Person']);
    const original = inventedTree().filter((item) => item.recordType === 'Note');
    expect(notes.map((item) => value(item, 'text')).sort()).toEqual(original.map((item) => value(item, 'text')).sort());
    expect(value(notes.find((item) => value(item, 'targetType') === 'Person'), 'title')).toBe('سيرة');
    expect(ofType('Source')[0].fields).toMatchObject({ title: { value: 'سجل النفوس' }, text: { value: 'first line\n  indented @line' }, note: { value: 'copy' } });
    expect(ofType('SourceRepository')[0].fields).toMatchObject({ name: { value: 'Example Archive' }, phone: { value: '555-0199' } });
    expect(ofType('SourceRelation').map((item) => value(item, 'targetType')).sort()).toEqual(['Family', 'Person', 'PersonEvent', 'PersonFact']);
    expect(ofType('SourceRelation').find((item) => value(item, 'targetType') === 'Person').fields).toMatchObject({ page: { value: '12' }, text: { value: 'household' }, note: { value: 'faded' } });
  });

  it('settles: exporting the import again gives the same file', async () => {
    const strip = (text) => text.replace(/^2 TIME .*$/m, '');
    const first = await exportAndImport(version);
    const second = await exportAndImport(version, first.imported);
    const third = await exportAndImport(version, second.imported);
    expect(strip(third.text)).toBe(strip(second.text));
  });

  it('passes the importer’s own review without warnings', async () => {
    const { text } = await exportAndImport(version);
    expect(analyzeGedcomText(text).issues).toEqual([]);
  });
});

describe('what each version spells differently', () => {
  it('5.5.1', async () => {
    const { text } = await exportAndImport('5.5.1');
    expect(text).toContain('2 VERS 5.5.1');
    expect(text).toContain('1 CHAR UTF-8');
    expect(text).toMatch(/^1 SUBM @SUBM1@$/m);
    expect(text).toMatch(/^2 CONC /m);
    expect(text.split('\n').every((line) => line.length <= 255)).toBe(true);
    expect(text).toContain('someone@@example.test');
    expect(text).toContain('2 PEDI adopted');
    expect(text).toContain('2 RELA Best Friend');
    expect(text).toContain('3 _HIJRI 1380 هـ');
    expect(text).toContain('2 TYPE Kunya\n2 NICK أبو عبد الله');
    expect(text).toContain('4 LATI N33.3125\n4 LONG W44.361488');
  });

  it('7.0', async () => {
    const { text } = await exportAndImport('7.0');
    expect(text.startsWith('0 HEAD\n1 GEDC\n2 VERS 7.0\n1 SCHMA\n2 TAG _')).toBe(true);
    expect(text).not.toMatch(/^\d+ (?:CONC|CHAR|RELA|_HIJRI|_ASSO)\b/m);
    expect(text).toContain('someone@example.test');
    expect(text).toMatch(/^1 NOTE @@ starts with an at sign$/m);
    expect(text).toContain('2 PEDI ADOPTED');
    expect(text).toContain('2 PEDI OTHER\n3 PHRASE Biological');
    expect(text).toContain('2 ROLE FRIEND\n3 PHRASE Best Friend');
    expect(text).toContain('2 DATE BET 25 JUN 1960 AND 13 JUN 1961\n3 PHRASE 1380 هـ');
    expect(text).toContain('2 TYPE AKA\n3 PHRASE Kunya\n2 NICK أبو عبد الله');
    const declared = [...text.matchAll(/^2 TAG (_\w+) https:/gm)].map((match) => match[1]).sort();
    const used = [...new Set([...text.matchAll(/^\d+ (_\w+)/gm)].map((match) => match[1]))].sort();
    expect(declared).toEqual(used);
  });

  it('packages 7.0 as .gdz and 5.5.1 as a plain zip', async () => {
    const records = [
      person('p1', 'Salma', 'Example', 1),
      record('MediaPicture', 'mp1', { caption: 'صورة', assetIds: { value: ['as1'] } }),
      record('MediaRelation', 'mr1', { media: ref('mp1', 'MediaPicture'), target: ref('p1', 'Person') }),
    ];
    useRecords(records);
    setAppDataClientForTesting({
      records: { query: async (type) => ({ records: records.filter((item) => item.recordType === type) }) },
      meta: { get: async () => null },
      assets: { get: async () => ({ dataBase64: 'aGk=', mimeType: 'image/png' }) },
    });
    const seven = await buildGedcomPackage({ version: '7.0' });
    expect(seven.extension).toBe('gdz');
    expect(Object.keys(seven.zip.files)).toEqual(expect.arrayContaining(['gedcom.ged', 'media/mp1.png']));
    expect(await seven.zip.file('gedcom.ged').async('string')).toContain('1 FILE media/mp1.png\n2 FORM image/png\n2 TITL صورة');
    const five = await buildGedcomPackage({ version: '5.5.1' });
    expect(five.extension).toBe('zip');
    expect(await five.zip.file('gedcom.ged').async('string')).toContain('1 FILE media/mp1.png\n2 FORM png');
  });
});

describe('files other programs write', () => {
  it('reads GEDCOM 7 shared notes, escaped media paths and name pieces', () => {
    const text = [
      '0 HEAD', '1 GEDC', '2 VERS 7.0',
      '0 @N1@ SNOTE Written once,', '1 CONT  used twice',
      '0 @O1@ OBJE', '1 FILE media/%D8%B5%D9%88%D8%B1%D8%A9%201.jpg', '2 FORM image/jpeg',
      '0 @I1@ INDI', '1 NAME', '2 GIVN Salma', '2 SURN Example', '1 SEX X', '1 SNOTE @N1@', '1 OBJE @O1@',
      '1 BIRT', '2 DATE', '3 PHRASE in the year of the flood', '2 SNOTE @N1@',
      '1 FAMC @F1@', '2 PEDI FOSTER',
      '0 @F1@ FAM', '1 CHIL @I1@',
      '0 TRLR',
    ].join('\n');
    const { ofType } = reader(parseGedcom(text));
    const [salma] = ofType('Person');
    expect(salma.fields).toMatchObject({ firstName: { value: 'Salma' }, lastName: { value: 'Example' }, gender: { value: 3 } });
    expect(ofType('Note').map((item) => value(item, 'text'))).toEqual(['Written once,\n used twice']);
    expect(ofType('PersonEvent')[0].fields).toMatchObject({ date: { value: 'in the year of the flood' }, description: { value: 'Written once,\n used twice' } });
    expect(ofType('ChildRelation')[0].fields).toMatchObject({ fatherRelationType: { value: 'Foster' }, motherRelationType: { value: 'Foster' } });
    const { assets } = buildGedcomDataset(text, { resourceFiles: [{ path: 'media/صورة 1.jpg', name: 'صورة 1.jpg', bytes: new Uint8Array([1]) }] });
    expect(assets).toHaveLength(1);
  });
});
