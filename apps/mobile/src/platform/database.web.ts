/**
 * Web stand-in for expo-sqlite, used for development and automated checks in a
 * browser: the same SQL on sql.js, with each database file kept in IndexedDB.
 */
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm';
import type { DriverFactory, PackageReader, SqlDriver, SqlValue } from '../data/driver';

let engine: Promise<SqlJsStatic> | null = null;
function sqlJs() {
  engine ??= initSqlJs({ locateFile: () => (typeof wasmUrl === 'string' ? wasmUrl : (wasmUrl as { uri: string }).uri) });
  return engine;
}

const STORE = 'files';
let filesDb: Promise<IDBDatabase> | null = null;
function files(): Promise<IDBDatabase> {
  filesDb ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('familytree-mobile-web', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return filesDb;
}

async function withStore<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await files();
  return new Promise((resolve, reject) => {
    const request = act(db.transaction(STORE, mode).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function rows<T>(db: Database, sql: string, params: SqlValue[]): T[] {
  const statement = db.prepare(sql);
  const out: T[] = [];
  try {
    statement.bind(params);
    while (statement.step()) out.push(statement.getAsObject() as T);
  } finally {
    statement.free();
  }
  return out;
}

function wrap(db: Database, name: string): SqlDriver {
  let depth = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const persist = async () => {
    timer = null;
    // export() resets the connection, which would end an open transaction.
    if (depth > 0) return schedule();
    const bytes = db.export();
    await withStore('readwrite', (store) => store.put(bytes, name));
  };
  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void persist(), 150);
  }
  return {
    async exec(sql) {
      db.exec(sql);
      schedule();
    },
    async run(sql, params = []) {
      db.run(sql, params);
      schedule();
    },
    async all<T>(sql: string, params: SqlValue[] = []) {
      return rows<T>(db, sql, params);
    },
    async transaction(task) {
      depth += 1;
      db.exec('BEGIN');
      try {
        await task();
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      } finally {
        depth -= 1;
        schedule();
      }
    },
    async close() {
      if (timer) {
        clearTimeout(timer);
        await persist();
      }
      db.close();
    },
  };
}

export const drivers: DriverFactory = {
  async open(name) {
    const SQL = await sqlJs();
    const saved = await withStore<Uint8Array | undefined>('readonly', (store) => store.get(name));
    return wrap(saved ? new SQL.Database(saved) : new SQL.Database(), name);
  },
  async remove(name) {
    await withStore('readwrite', (store) => store.delete(name));
  },
};

export async function openPackageDatabase(bytes: Uint8Array): Promise<PackageReader> {
  const SQL = await sqlJs();
  const db = new SQL.Database(bytes);
  return {
    query: (sql) => rows<Record<string, unknown>>(db, sql, []),
    close: () => db.close(),
  };
}
