/** Small invented families. No real person's data belongs in this repo. */
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { TreeDataset, TreeRecord } from '../src/data/records';

const str = (value: string) => ({ value, type: 'STRING' });
const ref = (name: string, type: string) => ({ value: `${name}---${type}`, type: 'REFERENCE' });

export function person(id: string, first: string, gender: number, extra: TreeRecord['fields'] = {}): TreeRecord {
  return {
    recordName: id,
    recordType: 'Person',
    fields: { firstName: str(first), lastName: str('الزيتوني'), cached_fullName: str(`${first} الزيتوني`), gender: { value: gender, type: 'NUMBER' }, ...extra },
  };
}

export function family(id: string, man: string | null, woman: string | null, children: string[]): TreeRecord[] {
  const fields: TreeRecord['fields'] = {};
  if (man) fields.man = ref(man, 'Person');
  if (woman) fields.woman = ref(woman, 'Person');
  return [
    { recordName: id, recordType: 'Family', fields },
    ...children.map((child, order) => ({
      recordName: `${id}-${child}`,
      recordType: 'ChildRelation',
      fields: { family: ref(id, 'Family'), child: ref(child, 'Person'), order: { value: order, type: 'NUMBER' } },
    })),
  ];
}

/** Four generations; `salim` has two wives. */
export function sampleRecords(): TreeRecord[] {
  return [
    person('adam', 'آدم', 0, { cached_birthDate: str('1890'), cached_deathDate: str('1960') }),
    person('huda', 'هدى', 1),
    person('salim', 'سليم', 0, { cached_birthDate: str('1920'), isStartPerson: { value: true, type: 'BOOLEAN' } }),
    person('layla', 'ليلى', 1),
    person('mona', 'منى', 1),
    person('omar', 'عُمر', 0, { cached_birthDate: str('12 MAR 1950') }),
    person('rana', 'رنا', 1),
    person('ziad', 'زياد', 0),
    person('noor', 'نور', 1),
    person('yusuf', 'يوسف', 0),
    ...family('f1', 'adam', 'huda', ['salim', 'rana']),
    ...family('f2', 'salim', 'layla', ['omar', 'ziad']),
    ...family('f3', 'salim', 'mona', ['noor']),
    ...family('f4', 'omar', null, ['yusuf']),
  ];
}

export function sampleDataset(): TreeDataset {
  return { records: Object.fromEntries(sampleRecords().map((record) => [record.recordName, record])), assets: [], datasetSchemaVersion: 1 };
}

export const sampleGedcom = `0 HEAD
1 SOUR TEST
1 GEDC
2 VERS 5.5.1
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Adam /Olive/
1 SEX M
1 BIRT
2 DATE 4 MAY 1901
2 PLAC Springfield
0 @I2@ INDI
1 NAME Hazel /Birch/
1 SEX F
0 @I3@ INDI
1 NAME Rowan /Olive/
1 SEX M
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
0 TRLR
`;

/** A minimal package database in MacFamilyTree's Core Data layout. */
export function packageDatabase(): Uint8Array {
  const dir = mkdtempSync(path.join(tmpdir(), 'familytree-fixture-'));
  const file = path.join(dir, 'database');
  const db = new DatabaseSync(file);
  const personColumns = [
    'ZFIRSTNAME', 'ZLASTNAME', 'ZGENDER', 'ZNAMEPREFIX', 'ZNAMESUFFIX', 'ZNAMEMIDDLE', 'ZCACHED_BIRTHDATE',
    'ZCACHED_DEATHDATE', 'ZCACHED_FULLNAME', 'ZCACHED_FULLNAMEFORSORTING', 'ZUNIQUEID', 'ZISSTARTPERSON',
    'ZISBOOKMARKED1', 'ZISBOOKMARKED2', 'ZISPRIVATE', 'ZGEDCOMID', 'ZREFERENCENUMBERID', 'ZANCESTRALFILENUMBERID',
    'ZFAMILYSEARCHID', 'ZTHUMBNAILFILEIDENTIFIER', 'ZCHANGEDATE', 'ZCREATIONDATE', 'ZMAN', 'ZWOMAN', 'ZCACHED_MARRIAGEDATE',
  ];
  db.exec(`
    CREATE TABLE Z_PRIMARYKEY (Z_ENT INTEGER, Z_NAME TEXT);
    INSERT INTO Z_PRIMARYKEY VALUES (20, 'Person'), (21, 'Family');
    CREATE TABLE ZBASEOBJECT (Z_PK INTEGER, Z_ENT INTEGER, ${personColumns.join(', ')});
    INSERT INTO ZBASEOBJECT (Z_PK, Z_ENT, ZFIRSTNAME, ZGENDER, ZCACHED_FULLNAME, ZISSTARTPERSON)
      VALUES (1, 20, 'سليم', 0, 'سليم', 1), (2, 20, 'ليلى', 1, 'ليلى', 0), (3, 20, 'زياد', 0, 'زياد', 0);
    INSERT INTO ZBASEOBJECT (Z_PK, Z_ENT, ZMAN, ZWOMAN) VALUES (4, 21, 1, 2);
    CREATE TABLE ZCHILDRELATION (Z_PK INTEGER, ZFAMILY INTEGER, ZCHILD INTEGER);
    INSERT INTO ZCHILDRELATION VALUES (5, 4, 3);
  `);
  db.close();
  const bytes = new Uint8Array(readFileSync(file));
  rmSync(dir, { recursive: true, force: true });
  return bytes;
}
