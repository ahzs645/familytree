/** Expo SQLite, on iOS and Android. `database.web.ts` is the web stand-in. */
import * as SQLite from 'expo-sqlite';
import type { DriverFactory, PackageReader, SqlDriver, SqlValue } from '../data/driver';

function wrap(db: SQLite.SQLiteDatabase): SqlDriver {
  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params: SqlValue[] = []) => {
      await db.runAsync(sql, params);
    },
    all: <T,>(sql: string, params: SqlValue[] = []) => db.getAllAsync<T>(sql, params),
    transaction: (task) => db.withTransactionAsync(task),
    close: () => db.closeAsync(),
  };
}

export const drivers: DriverFactory = {
  async open(name) {
    const db = await SQLite.openDatabaseAsync(name);
    await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
    return wrap(db);
  },
  async remove(name) {
    await SQLite.deleteDatabaseAsync(name);
  },
};

export async function openPackageDatabase(bytes: Uint8Array): Promise<PackageReader> {
  const db = await SQLite.deserializeDatabaseAsync(bytes);
  return {
    query: (sql) => db.getAllSync<Record<string, unknown>>(sql),
    close: () => db.closeSync(),
  };
}
