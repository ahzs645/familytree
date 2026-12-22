import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { PackageReader } from '../src/data/driver';
import { memoryDrivers } from './nodeDriver';

export const drivers = memoryDrivers();

export async function openPackageDatabase(bytes: Uint8Array): Promise<PackageReader> {
  const dir = mkdtempSync(path.join(tmpdir(), 'familytree-'));
  const file = path.join(dir, 'database');
  writeFileSync(file, bytes);
  const db = new DatabaseSync(file, { readOnly: true });
  return {
    query: (sql) => db.prepare(sql).all() as Record<string, unknown>[],
    close: () => {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
