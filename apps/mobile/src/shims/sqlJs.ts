/** Replaces lib/import/sqlJs.js, whose loader injects a <script> tag. */
export async function getSqlJs(): Promise<never> {
  throw new Error('Packages are opened through src/data/openPackage on this platform.');
}
