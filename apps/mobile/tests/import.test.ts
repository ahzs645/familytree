import { existsSync, readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { beforeEach, describe, expect, it } from 'vitest';
import { getAppDataClient } from '@core/data/AppDataClient.js';
import { ImportError, normalizeTreeUrl, readTreeFile, treeNameFromFile } from '../src/data/importTree';
import * as library from '../src/data/treeLibrary';
import { packageDatabase, sampleDataset, sampleGedcom } from './fixtures';
import { memoryDrivers } from './nodeDriver';

const text = (value: string) => new TextEncoder().encode(value);
const typesOf = (dataset: { records: Record<string, { recordType: string }> }) => {
  const counts: Record<string, number> = {};
  for (const { recordType } of Object.values(dataset.records)) counts[recordType] = (counts[recordType] ?? 0) + 1;
  return counts;
};

describe('reading tree files', () => {
  it('reads a bare package database and a zipped package, named after its folder', async () => {
    const bytes = packageDatabase();
    const bare = await readTreeFile(bytes, 'mine.mftsql');
    expect(typesOf(bare.dataset)).toMatchObject({ Person: 3, Family: 1, ChildRelation: 1 });
    expect(bare.name).toBe('mine');

    const zip = new JSZip();
    zip.file('عائلة الزيتون.mftpkg/database', bytes);
    const zipped = await readTreeFile(await zip.generateAsync({ type: 'uint8array' }), 'download.mftpkg.zip');
    expect(zipped.name).toBe('عائلة الزيتون');
    expect(typesOf(zipped.dataset)).toMatchObject({ Person: 3, Family: 1, ChildRelation: 1 });
  });

  it('reads GEDCOM, plain and zipped', async () => {
    const plain = await readTreeFile(text(sampleGedcom), 'olive.ged');
    expect(typesOf(plain.dataset)).toMatchObject({ Person: 3, Family: 1, ChildRelation: 1, Place: 1 });
    const zip = new JSZip();
    zip.file('gedcom.ged', sampleGedcom);
    const zipped = await readTreeFile(await zip.generateAsync({ type: 'uint8array' }), 'olive.gdz');
    expect(typesOf(zipped.dataset).Person).toBe(3);
  });

  it("reads the web app's JSON backup", async () => {
    const backup = { format: 'cloudtreeweb-backup', version: 2, ...sampleDataset() };
    const { dataset } = await readTreeFile(text(JSON.stringify(backup)), 'olive-backup.json');
    expect(typesOf(dataset).Person).toBe(10);
  });

  it('explains files it cannot read', async () => {
    await expect(readTreeFile(new Uint8Array(), 'a.ged')).rejects.toMatchObject({ code: 'empty' });
    await expect(readTreeFile(text('hello'), 'a.txt')).rejects.toBeInstanceOf(ImportError);
    await expect(readTreeFile(text(`CTWLOCK1${'x'.repeat(64)}`), 'a.mftpkg.locked')).rejects.toMatchObject({ code: 'locked' });
  });
});

describe('names and addresses', () => {
  it('derives a tree name', () => {
    expect(treeNameFromFile('Our%20Family.mftpkg.zip')).toBe('Our Family');
    expect(treeNameFromFile('family_tree.ged')).toBe('family tree');
  });

  it('accepts only https addresses', () => {
    expect(normalizeTreeUrl('example.org/a.ged')).toBe('https://example.org/a.ged');
    expect(normalizeTreeUrl('http://example.org/a.ged')).toBe('https://example.org/a.ged');
    expect(normalizeTreeUrl('file:///etc/passwd')).toBeNull();
    expect(normalizeTreeUrl('nonsense')).toBeNull();
  });
});

/** Opt-in check against a real package: FAMILYTREE_REFERENCE=/path/to/file. */
const reference = process.env.FAMILYTREE_REFERENCE ?? '';
describe.skipIf(!existsSync(reference))('reference package', () => {
  beforeEach(() => library.useDriversForTesting(memoryDrivers()));

  it('imports every record', async () => {
    const { name, dataset } = await readTreeFile(new Uint8Array(readFileSync(reference)), 'reference.zip');
    await library.createTree(name, dataset);
    const summary = await getAppDataClient().records.summary();
    expect(summary.total).toBe(6598);
    expect(summary.types).toMatchObject({ Person: 836, Family: 282, PersonEvent: 136, Place: 18, Source: 11 });
    const stored = await getAppDataClient().records.all();
    expect(Object.fromEntries(stored.map((record: any) => [record.recordName, record])))
      .toEqual(JSON.parse(JSON.stringify(dataset.records)));
  });
});
