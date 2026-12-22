// Fetches the shared kits (Git submodules under vendor/) when they are missing
// and lays this app's pending fixes over them. Runs after every `npm install`.
//
// vendor/patches/<kit>/*.patch holds changes that are not in the kit's own
// repository yet. Each is applied once; one the kit already has is skipped, so
// moving a submodule to a commit that includes it needs no other change here.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KITS } from '../kits.config.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
}

function succeeds(cwd, ...args) {
  try {
    git(cwd, ...args);
    return true;
  } catch {
    return false;
  }
}

for (const { name, dir, probe } of KITS) {
  if (!existsSync(join(dir, probe))) {
    try {
      git(root, 'submodule', 'update', '--init', '--depth', '1', `vendor/${name}`);
    } catch (error) {
      console.error(`${name} is missing and could not be fetched. Run: git submodule update --init\n${error.stderr ?? error}`);
      process.exit(1);
    }
  }

  const patches = join(root, 'vendor', 'patches', name);
  if (!existsSync(patches)) continue;
  const files = readdirSync(patches).filter((file) => file.endsWith('.patch')).sort().map((file) => join(patches, file));
  // The last patch being in place means they all are; an earlier one cannot be
  // taken back on its own once a later one has changed the same lines.
  if (files.length && succeeds(dir, 'apply', '--reverse', '--check', files.at(-1))) continue;
  for (const file of files) {
    if (succeeds(dir, 'apply', '--check', file)) {
      git(dir, 'apply', '--whitespace=nowarn', file);
      console.log(`${name}: applied ${file.slice(patches.length + 1)}`);
    } else if (!succeeds(dir, 'apply', '--reverse', '--check', file)) {
      console.error(`${name}: ${file} does not fit vendor/${name}. Reset it with: git submodule update --init --force vendor/${name}`);
      process.exit(1);
    }
  }
}
