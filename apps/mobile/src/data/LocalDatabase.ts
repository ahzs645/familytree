/**
 * The record store on SQLite.
 *
 * Takes the place of the web app's Dexie `lib/LocalDatabase.js` (see
 * core-redirects.js) and keeps its method names, query semantics, ordering and
 * change events, so `getAppDataClient()` and every core module built on it
 * behave the same here.
 *
 * Records are stored as JSON, one row each, and mirrored in memory: a whole
 * family tree is a few megabytes, and the core's graph walks read it in small
 * steps that would be slow as separate SQL queries. SQLite stays the source of
 * truth; a write reaches memory only after it is committed.
 */
import { emitRecordChanges } from '@core/data/recordEvents.js';
import { DATASET_SCHEMA_VERSION_META_KEY, datasetSchemaVersionForImport } from '@core/datasetSchemaVersion.js';
import { compareStrings, matchesSearchText, startsWithSearchText } from '@core/i18n.js';
import { refToRecordName } from '@core/recordRef.js';
import { portableTreeMeta } from '@core/treeMeta.js';
import type { SqlDriver, SqlValue } from './driver';
import type { QueryOptions, RecordMutation, TreeAsset, TreeDataset, TreeRecord } from './records';

export const LOCAL_DB_VERSION = 1;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS records (recordName TEXT PRIMARY KEY NOT NULL, recordType TEXT, json TEXT NOT NULL) WITHOUT ROWID;
  CREATE INDEX IF NOT EXISTS records_type ON records (recordType);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, json TEXT);
  CREATE TABLE IF NOT EXISTS assets (assetId TEXT PRIMARY KEY NOT NULL, ownerRecordName TEXT, sourceIdentifier TEXT, json TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS assets_owner ON assets (ownerRecordName);
`;

/** Rows per INSERT. Three bound values each, well under SQLite's limit. */
const RECORD_BATCH = 400;
/** Assets hold whole files as base64, so few at a time. */
const ASSET_BATCH = 8;

interface Mirror {
  byName: Map<string, TreeRecord>;
  /** recordType -> records in recordName order, built when first asked for. */
  byType: Map<string, TreeRecord[]>;
  /** "type field" -> referenced recordName -> records. */
  byReference: Map<string, Map<string, TreeRecord[]>>;
}

const byRecordName = (a: TreeRecord, b: TreeRecord) =>
  a.recordName < b.recordName ? -1 : a.recordName > b.recordName ? 1 : 0;

/** IndexedDB hands out copies, and core code relies on that when it edits. */
const copy = (record: TreeRecord): TreeRecord => ({ ...record, fields: { ...record.fields } });

const chunk = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

const placeholders = (rowCount: number, columns: number) =>
  Array(rowCount).fill(`(${Array(columns).fill('?').join(',')})`).join(',');

export class LocalDatabase {
  private driver: SqlDriver | null;
  private ready: Promise<Mirror> | null = null;
  private tail: Promise<unknown> = Promise.resolve();

  constructor(driver: SqlDriver | null = null) {
    this.driver = driver;
  }

  /** Point the store at another tree's database file (or at none). */
  async use(driver: SqlDriver | null) {
    await this.tail;
    this.driver = driver;
    this.ready = null;
    emitRecordChanges('*');
  }

  async open(): Promise<Mirror> {
    const { driver } = this;
    if (!driver) return { byName: new Map(), byType: new Map(), byReference: new Map() };
    this.ready ??= (async () => {
      await driver.exec(SCHEMA);
      const rows = await driver.all<{ json: string }>('SELECT json FROM records');
      const byName = new Map<string, TreeRecord>();
      for (const row of rows) {
        const record = JSON.parse(row.json) as TreeRecord;
        byName.set(record.recordName, record);
      }
      return { byName, byType: new Map(), byReference: new Map() };
    })();
    return this.ready;
  }

  /** One write at a time: SQLite has a single writer and no nesting. */
  private write<T>(task: (driver: SqlDriver, mirror: Mirror) => Promise<T>): Promise<T> {
    const run = async () => {
      const mirror = await this.open();
      if (!this.driver) throw new Error('No family tree is open.');
      return task(this.driver, mirror);
    };
    const result = this.tail.then(run, run);
    this.tail = result.catch(() => undefined);
    return result;
  }

  private forgetIndexes(mirror: Mirror, types: Iterable<string> | '*') {
    if (types === '*') {
      mirror.byType.clear();
      mirror.byReference.clear();
      return;
    }
    for (const type of types) {
      mirror.byType.delete(type);
      for (const key of [...mirror.byReference.keys()]) {
        if (key.startsWith(`${type} `)) mirror.byReference.delete(key);
      }
    }
  }

  private ofType(mirror: Mirror, recordType: string): TreeRecord[] {
    let list = mirror.byType.get(recordType);
    if (!list) {
      list = [...mirror.byName.values()].filter((record) => record.recordType === recordType).sort(byRecordName);
      mirror.byType.set(recordType, list);
    }
    return list;
  }

  private referencing(mirror: Mirror, recordType: string, field: string, target: string): TreeRecord[] {
    const key = `${recordType} ${field}`;
    let index = mirror.byReference.get(key);
    if (!index) {
      index = new Map();
      for (const record of this.ofType(mirror, recordType)) {
        const envelope = record.fields?.[field];
        const name = envelope ? refToRecordName(envelope.value) : null;
        if (!name) continue;
        const list = index.get(name);
        if (list) list.push(record);
        else index.set(name, [record]);
      }
      mirror.byReference.set(key, index);
    }
    return index.get(target) ?? [];
  }

  private async putRecords(driver: SqlDriver, records: TreeRecord[]) {
    for (const batch of chunk(records, RECORD_BATCH)) {
      const params: SqlValue[] = [];
      for (const record of batch) params.push(record.recordName, record.recordType ?? null, JSON.stringify(record));
      await driver.run(`INSERT OR REPLACE INTO records (recordName, recordType, json) VALUES ${placeholders(batch.length, 3)}`, params);
    }
  }

  private async putAssets(driver: SqlDriver, assets: TreeAsset[]) {
    for (const batch of chunk(assets, ASSET_BATCH)) {
      const params: SqlValue[] = [];
      for (const asset of batch) {
        params.push(asset.assetId, asset.ownerRecordName ?? null, asset.sourceIdentifier ?? null, JSON.stringify(asset));
      }
      await driver.run(`INSERT OR REPLACE INTO assets (assetId, ownerRecordName, sourceIdentifier, json) VALUES ${placeholders(batch.length, 4)}`, params);
    }
  }

  private async deleteNames(driver: SqlDriver, table: 'records' | 'assets', column: string, names: string[]) {
    for (const batch of chunk(names, RECORD_BATCH)) {
      await driver.run(`DELETE FROM ${table} WHERE ${column} IN (${batch.map(() => '?').join(',')})`, batch);
    }
  }

  private async putMeta(driver: SqlDriver, key: string, value: unknown) {
    await driver.run('INSERT OR REPLACE INTO meta (key, json) VALUES (?, ?)', [key, JSON.stringify(value ?? null)]);
  }

  // -- Counts --

  async hasData() {
    return (await this.open()).byName.size > 0;
  }

  async getRecordCount() {
    return (await this.open()).byName.size;
  }

  async getRecordCountByType(recordType: string) {
    return this.ofType(await this.open(), recordType).length;
  }

  async getSummary() {
    const mirror = await this.open();
    const types: Record<string, number> = {};
    for (const record of mirror.byName.values()) types[record.recordType] = (types[record.recordType] || 0) + 1;
    return { types, total: mirror.byName.size, meta: await this.getMeta('importInfo') };
  }

  // -- Records --

  async getRecord(recordName: string): Promise<TreeRecord | undefined> {
    const record = (await this.open()).byName.get(recordName);
    return record && copy(record);
  }

  async getRecords(recordNames: string[]): Promise<TreeRecord[]> {
    const { byName } = await this.open();
    return recordNames.flatMap((name) => {
      const record = byName.get(name);
      return record ? [copy(record)] : [];
    });
  }

  async getAllRecords(): Promise<TreeRecord[]> {
    return [...(await this.open()).byName.values()].sort(byRecordName).map(copy);
  }

  async query(recordType: string, options: QueryOptions = {}): Promise<{ records: TreeRecord[]; hasMore: boolean }> {
    const mirror = await this.open();
    let records = options.referenceField && options.referenceValue
      ? this.referencing(mirror, recordType, options.referenceField, options.referenceValue)
      : this.ofType(mirror, recordType);

    for (const filter of options.filterBy ?? []) {
      if (!filter.fieldName || !filter.fieldValue) continue;
      const wanted = filter.fieldValue as { value?: unknown };
      const target = wanted.value ?? filter.fieldValue;
      records = records.filter((record) => {
        const field = record.fields?.[filter.fieldName];
        if (!field) return false;
        const { value } = field;
        switch (filter.comparator) {
          case 'EQUALS': return value === target;
          case 'NOT_EQUALS': return value !== target;
          case 'BEGINS_WITH': return typeof value === 'string' && startsWithSearchText(value, target);
          case 'IN': return Array.isArray(target) && target.includes(value);
          default: return true;
        }
      });
    }

    const { searchText } = options;
    if (searchText) {
      records = records.filter((record) => Object.values(record.fields ?? {}).some(
        (field) => typeof field?.value === 'string' && matchesSearchText(field.value, searchText),
      ));
    }

    const sort = options.sortBy?.[0];
    if (sort) {
      const valueOf = (record: TreeRecord) => record.fields?.[sort.fieldName]?.value ?? '';
      records = [...records].sort((a, b) => {
        const va = valueOf(a);
        const vb = valueOf(b);
        const order = typeof va === 'string' ? compareStrings(va, vb as string) : Number(va) - Number(vb);
        return sort.ascending === false ? -order : order;
      });
    }

    const limit = options.limit || 500;
    return { records: records.slice(0, limit).map(copy), hasMore: records.length > limit };
  }

  async saveRecord(record: TreeRecord) {
    await this.saveRecords([record]);
    return record;
  }

  async saveRecords(records: TreeRecord[]) {
    await this.applyRecordTransaction({ saveRecords: records });
    return records;
  }

  async applyRecordTransaction({ saveRecords = [], deleteRecordNames = [], saveAssets = [], deleteAssetIds = [] }: RecordMutation = {}) {
    const now = Date.now();
    const saves = saveRecords.filter((record): record is TreeRecord => Boolean(record));
    const deletes = deleteRecordNames.filter((name): name is string => Boolean(name));
    const assets = saveAssets.filter((asset) => asset?.assetId);
    const assetDeletes = deleteAssetIds.filter(Boolean);
    for (const record of saves) record.modified = { timestamp: now };

    await this.write(async (driver, mirror) => {
      const work = async () => {
        await this.putRecords(driver, saves);
        await this.deleteNames(driver, 'records', 'recordName', deletes);
        await this.putAssets(driver, assets);
        await this.deleteNames(driver, 'assets', 'assetId', assetDeletes);
      };
      await driver.transaction(work);
      for (const record of saves) mirror.byName.set(record.recordName, copy(record));
      for (const name of deletes) mirror.byName.delete(name);
      this.forgetIndexes(mirror, deletes.length ? '*' : new Set(saves.map((record) => record.recordType)));
    });
    emitRecordChanges(deletes.length ? '*' : new Set(saves.map((record) => record.recordType)));
  }

  async deleteRecord(recordName: string) {
    await this.applyRecordTransaction({ deleteRecordNames: [recordName] });
  }

  // -- Whole datasets --

  async importDataset(dataset: TreeDataset | Record<string, TreeRecord>) {
    const { records: recordMap, assets: rawAssets, meta, zones } = dataset as TreeDataset;
    // JSON drops the `undefined` fields some producers leave behind.
    const records = Object.values(recordMap || (dataset as Record<string, TreeRecord>))
      .map((record) => JSON.parse(JSON.stringify(record)) as TreeRecord);
    const assets = Array.isArray(rawAssets) ? rawAssets.filter((asset) => asset?.assetId) : [];

    await this.write(async (driver, mirror) => {
      await driver.transaction(async () => {
        await driver.exec('DELETE FROM records; DELETE FROM meta; DELETE FROM assets;');
        await this.putRecords(driver, records);
        await this.putMeta(driver, DATASET_SCHEMA_VERSION_META_KEY, datasetSchemaVersionForImport(dataset));
        if (meta) await this.putMeta(driver, 'importInfo', meta);
        if (zones) await this.putMeta(driver, 'zones', zones);
        // Books, saved reports and other work a backup carries beside its records.
        for (const [key, value] of Object.entries(portableTreeMeta((dataset as TreeDataset).treeMeta))) await this.putMeta(driver, key, value);
        await this.putAssets(driver, assets);
      });
      mirror.byName.clear();
      for (const record of records) mirror.byName.set(record.recordName, record);
      this.forgetIndexes(mirror, '*');
    });
    emitRecordChanges('*');
    return records.length;
  }

  async clearAll() {
    await this.write(async (driver, mirror) => {
      await driver.transaction(() => driver.exec('DELETE FROM records; DELETE FROM meta; DELETE FROM assets;'));
      mirror.byName.clear();
      this.forgetIndexes(mirror, '*');
    });
    emitRecordChanges('*');
  }

  // -- Assets --

  private async assetRows(where: string, params: SqlValue[]): Promise<TreeAsset[]> {
    await this.open();
    if (!this.driver) return [];
    const rows = await this.driver.all<{ json: string }>(`SELECT json FROM assets ${where}`, params);
    return rows.map((row) => JSON.parse(row.json) as TreeAsset);
  }

  async saveAsset(asset: TreeAsset) {
    if (!asset?.assetId) throw new Error('Asset must include assetId');
    await this.write((driver) => this.putAssets(driver, [asset]));
    return asset;
  }

  async getAsset(assetId: string): Promise<TreeAsset | undefined> {
    return (await this.assetRows('WHERE assetId = ?', [assetId]))[0];
  }

  async deleteAsset(assetId: string) {
    await this.write((driver) => this.deleteNames(driver, 'assets', 'assetId', [assetId]));
  }

  listAssetsForRecord(ownerRecordName: string) {
    return this.assetRows('WHERE ownerRecordName = ? ORDER BY assetId', [ownerRecordName]);
  }

  listAllAssets() {
    return this.assetRows('ORDER BY assetId', []);
  }

  async getAssetCount() {
    await this.open();
    if (!this.driver) return 0;
    const rows = await this.driver.all<{ n: number }>('SELECT COUNT(*) AS n FROM assets');
    return rows[0]?.n ?? 0;
  }

  // -- Metadata --

  async getMeta(key: string): Promise<unknown> {
    await this.open();
    if (!this.driver) return null;
    const rows = await this.driver.all<{ json: string }>('SELECT json FROM meta WHERE key = ?', [key]);
    return rows[0] ? (JSON.parse(rows[0].json) ?? null) : null;
  }

  async setMeta(key: string, value: unknown) {
    await this.write((driver) => this.putMeta(driver, key, value));
  }

  async getAllMeta(): Promise<Record<string, unknown>> {
    await this.open();
    if (!this.driver) return {};
    const rows = await this.driver.all<{ key: string; json: string }>('SELECT key, json FROM meta');
    return Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.json) as unknown]));
  }

  async setManyMeta(entries: Record<string, unknown>) {
    await this.write(async (driver) => {
      for (const [key, value] of Object.entries(entries ?? {})) await this.putMeta(driver, key, value);
    });
  }

  // -- Person graph --

  async getPersonBirthEvents(personRecordName: string) {
    const { records } = await this.query('PersonEvent', { referenceField: 'person', referenceValue: personRecordName });
    return records.filter((record) => record.fields?.conclusionType?.value === 'Birth' || record.fields?.eventType?.value === 'Birth');
  }

  async getPersonsParents(personRecordName: string) {
    const mirror = await this.open();
    const person = (ref: unknown) => {
      const record = mirror.byName.get(refToRecordName(ref) ?? '');
      return record ? copy(record) : null;
    };
    return this.referencing(mirror, 'ChildRelation', 'child', personRecordName).flatMap((relation) => {
      const family = mirror.byName.get(refToRecordName(relation.fields?.family?.value) ?? '');
      if (!family) return [];
      return [{
        family: copy(family),
        man: person(family.fields?.man?.value),
        woman: person(family.fields?.woman?.value),
        childRelation: copy(relation),
      }];
    });
  }

  async getPersonsChildrenInformation(personRecordName: string) {
    const mirror = await this.open();
    const families = new Set([
      ...this.referencing(mirror, 'Family', 'man', personRecordName),
      ...this.referencing(mirror, 'Family', 'woman', personRecordName),
    ]);
    return [...families].sort(byRecordName).map((family) => {
      const manId = refToRecordName(family.fields?.man?.value);
      const womanId = refToRecordName(family.fields?.woman?.value);
      const partner = mirror.byName.get((manId === personRecordName ? womanId : manId) ?? '');
      const childRelations = this.referencing(mirror, 'ChildRelation', 'family', family.recordName).flatMap((relation) => {
        const child = mirror.byName.get(refToRecordName(relation.fields?.child?.value) ?? '');
        return child ? [{ child: copy(child), relation: copy(relation) }] : [];
      });
      return {
        family: copy(family),
        partner: partner ? copy(partner) : null,
        children: childRelations.map((entry) => entry.child),
        childRelations,
      };
    });
  }
}

let instance: LocalDatabase | null = null;

export function getLocalDatabase(): LocalDatabase {
  instance ??= new LocalDatabase();
  return instance;
}

export default LocalDatabase;
