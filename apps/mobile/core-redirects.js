/**
 * The seam between the shared core (../../src) and this app.
 *
 * Every core module is imported as it is. Only the few files below, which are
 * browser storage or browser script loading, are swapped for a mobile
 * implementation, and because the rest of the core reaches storage through
 * them, everything above keeps working unchanged. Metro and vitest both read
 * this list, so the app and its tests resolve the core in the same way.
 */
const path = require('path');

const appRoot = __dirname;
const repoRoot = path.resolve(appRoot, '../..');
const coreRoot = path.join(repoRoot, 'src');

const coreFiles = {
  // Dexie/IndexedDB storage -> SQLite with the same method names.
  'lib/LocalDatabase.js': 'src/data/LocalDatabase.ts',
  // Dexie tree library -> one SQLite file per tree (src/data/treeLibrary.ts).
  'lib/treeLibrary.js': 'src/shims/treeLibrary.ts',
  // <script> loader for sql.js; the mobile importer opens packages itself.
  'lib/import/sqlJs.js': 'src/shims/sqlJs.ts',
};

/** Packages the core imports only for screens this app does not use. */
const packages = {
  'lucide-react': 'src/shims/lucideReact.js',
};

const fileMap = new Map(
  Object.entries(coreFiles).map(([from, to]) => [path.join(coreRoot, from), path.join(appRoot, to)]),
);
const packageMap = new Map(
  Object.entries(packages).map(([from, to]) => [from, path.join(appRoot, to)]),
);

const isCoreFile = (file) => file.startsWith(coreRoot + path.sep);

module.exports = { appRoot, repoRoot, coreRoot, fileMap, packageMap, isCoreFile };
