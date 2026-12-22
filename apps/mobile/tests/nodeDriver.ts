import { DatabaseSync } from 'node:sqlite';
import type { DriverFactory, SqlDriver, SqlValue } from '../src/data/driver';

/** The app's SQL, run by Node's own SQLite. */
export function memoryDrivers() {
  const files = new Map<string, DatabaseSync>();
  const factory: DriverFactory & { files: typeof files } = {
    files,
    async open(name) {
      const db = files.get(name) ?? new DatabaseSync(':memory:');
      files.set(name, db);
      const driver: SqlDriver = {
        exec: async (sql) => db.exec(sql),
        run: async (sql, params: SqlValue[] = []) => void db.prepare(sql).run(...params),
        all: async <T,>(sql: string, params: SqlValue[] = []) => db.prepare(sql).all(...params) as T[],
        async transaction(task) {
          db.exec('BEGIN');
          try {
            await task();
            db.exec('COMMIT');
          } catch (error) {
            db.exec('ROLLBACK');
            throw error;
          }
        },
        close: async () => undefined,
      };
      return driver;
    },
    async remove(name) {
      files.delete(name);
    },
  };
  return factory;
}
