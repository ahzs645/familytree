/**
 * The few SQL calls the data layer needs, so that one implementation of the
 * record store runs on expo-sqlite (iOS, Android), sql.js (web) and
 * node:sqlite (unit tests).
 */
export type SqlValue = string | number | null;

export interface SqlDriver {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<void>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
  /** Runs `task` in one transaction; any throw rolls everything back. */
  transaction(task: () => Promise<void>): Promise<void>;
  close(): Promise<void>;
}

export interface DriverFactory {
  open(name: string): Promise<SqlDriver>;
  remove(name: string): Promise<void>;
}

/** A foreign SQLite file (a MacFamilyTree package) opened only for reading. */
export interface PackageReader {
  query(sql: string): Record<string, unknown>[];
  close(): void;
}
