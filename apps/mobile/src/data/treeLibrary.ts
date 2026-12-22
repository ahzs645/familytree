/**
 * The trees on this device: one SQLite file per tree, plus `library.db` with
 * the list of trees and the app-wide preferences. Switching trees only swaps
 * the file behind the shared record store.
 */
import { resetChangeLogAuthor } from '@core/changeLog.js';
import { generateId } from '@core/ids.js';
import type { DriverFactory, SqlDriver } from './driver';
import { getLocalDatabase, LocalDatabase } from './LocalDatabase';
import { drivers as platformDrivers } from '../platform/database';
import type { TreeDataset } from './records';

export interface TreeEntry {
  id: string;
  name: string;
  source: string;
  people: number;
  records: number;
  createdAt: number;
  openedAt: number;
}

const ACTIVE_KEY = 'activeTree';

let drivers: DriverFactory = platformDrivers;
let library: Promise<SqlDriver> | null = null;
let openDriver: SqlDriver | null = null;
let active: TreeEntry | null = null;
const listeners = new Set<() => void>();
const changed = () => [...listeners].forEach((listener) => listener());

export function subscribeTrees(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const activeTree = () => active;
export const activeTreeName = () => active?.name ?? '';

function openLibrary() {
  library ??= (async () => {
    const db = await drivers.open('library.db');
    await db.exec(`
      CREATE TABLE IF NOT EXISTS trees (
        id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, source TEXT NOT NULL DEFAULT '',
        people INTEGER NOT NULL DEFAULT 0, records INTEGER NOT NULL DEFAULT 0,
        createdAt INTEGER NOT NULL, openedAt INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY NOT NULL, json TEXT NOT NULL);
    `);
    return db;
  })();
  return library;
}

export async function readPreference<T>(key: string): Promise<T | null> {
  const db = await openLibrary();
  const [row] = await db.all<{ json: string }>('SELECT json FROM preferences WHERE key = ?', [key]);
  return row ? (JSON.parse(row.json) as T) : null;
}

export async function writePreference(key: string, value: unknown) {
  const db = await openLibrary();
  await db.run('INSERT OR REPLACE INTO preferences (key, json) VALUES (?, ?)', [key, JSON.stringify(value ?? null)]);
}

export async function listTrees(): Promise<TreeEntry[]> {
  const db = await openLibrary();
  return db.all<TreeEntry>('SELECT * FROM trees ORDER BY openedAt DESC, createdAt DESC');
}

const fileFor = (id: string) => `${id}.db`;

async function activate(entry: TreeEntry | null, driver: SqlDriver | null) {
  const previous = openDriver;
  openDriver = driver;
  active = entry;
  resetChangeLogAuthor();
  await getLocalDatabase().use(driver);
  await writePreference(ACTIVE_KEY, entry?.id ?? null);
  await previous?.close();
  changed();
}

export async function openTree(id: string) {
  if (active?.id === id) return;
  const db = await openLibrary();
  const [entry] = await db.all<TreeEntry>('SELECT * FROM trees WHERE id = ?', [id]);
  if (!entry) throw new Error('This tree is no longer on the device.');
  const openedAt = Date.now();
  await db.run('UPDATE trees SET openedAt = ? WHERE id = ?', [openedAt, id]);
  await activate({ ...entry, openedAt }, await drivers.open(fileFor(id)));
}

/** Opens the tree used last. Resolves to null on a fresh install. */
export async function restoreActiveTree(): Promise<TreeEntry | null> {
  const wanted = await readPreference<string>(ACTIVE_KEY);
  const trees = await listTrees();
  const entry = trees.find((tree) => tree.id === wanted) ?? trees[0];
  if (entry) await openTree(entry.id);
  return active;
}

/**
 * Writes the dataset into a new file and opens it. The current tree stays open
 * and untouched until the new one is complete, so a failed import costs nothing.
 */
export async function createTree(name: string, dataset: TreeDataset, source = ''): Promise<TreeEntry> {
  const id = generateId('tree');
  const now = Date.now();
  const driver = await drivers.open(fileFor(id));
  try {
    const target = new LocalDatabase(driver);
    const records = await target.importDataset(dataset);
    const people = await target.getRecordCountByType('Person');
    const entry: TreeEntry = { id, name: name.trim(), source, people, records, createdAt: now, openedAt: now };
    const db = await openLibrary();
    await db.run(
      'INSERT INTO trees (id, name, source, people, records, createdAt, openedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, entry.name, source, people, records, now, now],
    );
    await activate(entry, driver);
    return entry;
  } catch (error) {
    await driver.close().catch(() => undefined);
    await drivers.remove(fileFor(id)).catch(() => undefined);
    throw error;
  }
}

export async function renameTree(id: string, name: string) {
  const db = await openLibrary();
  await db.run('UPDATE trees SET name = ? WHERE id = ?', [name.trim(), id]);
  if (active?.id === id) active = { ...active, name: name.trim() };
  changed();
}

export async function deleteTree(id: string) {
  const db = await openLibrary();
  await db.run('DELETE FROM trees WHERE id = ?', [id]);
  if (active?.id === id) {
    const [next] = await listTrees();
    if (next) await openTree(next.id);
    else await activate(null, null);
  }
  await drivers.remove(fileFor(id)).catch(() => undefined);
  changed();
}

/** Keeps the counts shown in the tree switcher in step with edits. */
export async function updateActiveCounts(people: number, records: number) {
  if (!active || (active.people === people && active.records === records)) return;
  active = { ...active, people, records };
  const db = await openLibrary();
  await db.run('UPDATE trees SET people = ?, records = ? WHERE id = ?', [people, records, active.id]);
  changed();
}

/** Tests run the library on node:sqlite. */
export function useDriversForTesting(next: DriverFactory) {
  drivers = next;
  library = null;
  openDriver = null;
  active = null;
}
