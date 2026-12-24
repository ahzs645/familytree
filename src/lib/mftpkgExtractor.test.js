import { existsSync } from 'node:fs';
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { extractMFTPKGDataset } from './mftpkgExtractor.js';
import { readLabel } from './schema.js';

// Private data, so it is never in the repo: point this at a .mftpkg's `database`.
const SAMPLE_DB = process.env.FAMILYTREE_SAMPLE_DB || '';

describe('MacFamilyTree event extraction', () => {
  it('maps the event columns exposed by the shared Core Data event entity', () => {
    const query = (sql) => {
      if (sql.includes('FROM Z_PRIMARYKEY')) return [
        { Z_ENT: 24, Z_NAME: 'FamilyEvent' },
        { Z_ENT: 25, Z_NAME: 'PersonEvent' },
      ];
      if (sql.includes('SELECT Z_PK, Z_ENT FROM ZBASEOBJECT')) return [];
      if (sql.includes('WHERE e.Z_ENT = 25')) return [{
        Z_PK: 1,
        ZPERSON: 7,
        ZDATE: '10 MAY 1999',
        ZAGENCY: 'County Registry',
        ZCAUSE: 'Pneumonia',
        ZTIME: '14:35',
      }];
      if (sql.includes('WHERE e.Z_ENT = 24')) return [{
        Z_PK: 2,
        ZFAMILY: 8,
        ZDATE: '1 JAN 1950',
        ZAGENCY: 'Civil Registrar',
        ZCAUSE: 'Marriage licence',
        ZTIME: '09:15',
      }];
      return [];
    };

    const dataset = extractMFTPKGDataset({ query, sourceName: 'events.mftpkg' });
    expect(dataset.records['personevent-1'].fields).toMatchObject({
      agency: { value: 'County Registry' },
      cause: { value: 'Pneumonia' },
      time: { value: '14:35' },
    });
    expect(dataset.records['familyevent-2'].fields).toMatchObject({
      agency: { value: 'Civil Registrar' },
      cause: { value: 'Marriage licence' },
      time: { value: '09:15' },
    });
  });
});

describe('MacFamilyTree event dates', () => {
  it('reads the date of a family event from the column that holds it', () => {
    const db = new Database(':memory:');
    try {
      db.exec(`
        CREATE TABLE Z_PRIMARYKEY (Z_ENT INTEGER, Z_NAME TEXT);
        INSERT INTO Z_PRIMARYKEY VALUES (24, 'FamilyEvent'), (25, 'PersonEvent');
        CREATE TABLE ZCONCLUSIONTYPE (Z_PK INTEGER, Z_ENT INTEGER, ZTYPENAME TEXT, ZUNIQUEID TEXT);
        CREATE TABLE ZBASEOBJECT (
          Z_PK INTEGER, Z_ENT INTEGER, ZPERSON1 INTEGER, ZFAMILY INTEGER, ZDATE1 TEXT, ZDATE2 TEXT,
          ZASSIGNEDPLACE INTEGER, ZUSERDESCRIPTION1 TEXT, ZAGENCY TEXT, ZCAUSE TEXT, ZTIME TEXT, ZVALUE TEXT,
          ZUNIQUEID TEXT, ZCHANGEDATE REAL, ZCREATIONDATE REAL, ZCONCLUSIONTYPE1 INTEGER, ZCONCLUSIONTYPE2 INTEGER
        );
        INSERT INTO ZBASEOBJECT (Z_PK, Z_ENT, ZFAMILY, ZDATE1, ZDATE2) VALUES (1, 24, 8, NULL, '2 FEB 1950'), (2, 24, 9, '3 MAR 1951', NULL), (3, 24, 10, NULL, NULL);
        INSERT INTO ZBASEOBJECT (Z_PK, Z_ENT, ZPERSON1, ZDATE2) VALUES (4, 25, 7, '4 APR 1952');
      `);
      const { records } = extractMFTPKGDataset({ sourceName: 'dates.mftpkg', query: (sql) => db.prepare(sql).all() });
      expect(records['familyevent-1'].fields.date.value).toBe('2 FEB 1950');
      expect(records['familyevent-2'].fields.date.value).toBe('3 MAR 1951');
      expect(records['familyevent-3'].fields.date).toBeUndefined();
      expect(records['personevent-4'].fields.date.value).toBe('4 APR 1952');
    } finally { db.close(); }
  });
});

describe.skipIf(!existsSync(SAMPLE_DB))('MacFamilyTree package extraction', () => {
  it('imports the provided sample tables that were previously missing', () => {
    const db = new Database(SAMPLE_DB, { readonly: true });
    try {
      const dataset = extractMFTPKGDataset({
        sourceName: 'sample.mftpkg',
        query: (sql) => db.prepare(sql).all(),
      });
      expect(dataset.counts.Person).toBe(836);
      expect(dataset.counts.Family).toBe(282);
      expect(dataset.counts.AdditionalName).toBe(16);
      expect(dataset.counts.ToDo).toBe(1);
      expect(dataset.counts.ToDoRelation).toBe(1);
      expect(dataset.counts.SavedChart).toBe(2);
      expect(dataset.counts.Scope).toBe(17);
      expect(dataset.counts.ResearchAssistantQuestionInfo).toBe(440);
      expect(dataset.counts.SourceKeyValue).toBe(10);
      expect(dataset.counts.SourceTemplateKey).toBe(72);
      expect(dataset.counts.SourceTemplateKeyRelation).toBe(640);
      const importedScope = dataset.records['scope-35'];
      const decodedScope = JSON.parse(importedScope.fields.archivedFiltersDecoded.value);
      expect(decodedScope.status).toBe('decoded');
      expect(decodedScope.summary.entityName).toBe('Family');
      expect(decodedScope.summary.identifier).toBe('StandardScope_Families_MarriageDate');
      expect(decodedScope.summary.filters.some((filter) => filter.selectionDictionary?.A1 === '01.01.1950')).toBe(true);
      const importedLabel = Object.values(dataset.records).find((record) => record.recordType === 'Label');
      expect(readLabel(importedLabel).name).toBeTruthy();
      const sourceRelation = Object.values(dataset.records).find((record) => record.recordType === 'SourceRelation');
      const lineageBatch = Object.values(dataset.records).find((record) => record.recordType === 'LineageBatch');
      const lineageEvent = Object.values(dataset.records).find((record) => record.recordType === 'LineageEvent');
      expect(sourceRelation?.fields.lineageOperation.value).toBe('mftpkgImport');
      expect(sourceRelation?.fields.lineageBatch.value).toBe(`${lineageBatch.recordName}---LineageBatch`);
      expect(sourceRelation?.fields.lineageCreatedByEvent.value).toBe(`${lineageEvent.recordName}---LineageEvent`);
      expect(Object.keys(dataset.records).length).toBeGreaterThan(6500);
    } finally {
      db.close();
    }
  });
});
