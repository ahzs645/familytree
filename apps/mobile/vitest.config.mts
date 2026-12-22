import path from 'node:path';
import { createRequire } from 'node:module';
import { defineConfig, type Plugin } from 'vitest/config';

const require = createRequire(import.meta.url);
const { appRoot, coreRoot, fileMap, packageMap, isCoreFile } = require('./core-redirects.js');

/** The same swaps metro.config.js makes, so tests exercise the real wiring. */
function coreRedirects(): Plugin {
  return {
    name: 'core-redirects',
    enforce: 'pre',
    async resolveId(source, importer) {
      const from = importer?.split('?')[0] ?? '';
      const shim = isCoreFile(from) && packageMap.get(source);
      if (shim) return shim;
      let absolute: string | null = null;
      if (source.startsWith('@core/')) absolute = path.join(coreRoot, 'lib', source.slice(6));
      else if (source.startsWith('@core-src/')) absolute = path.join(coreRoot, source.slice(10));
      else if (source.startsWith('.') && from) absolute = path.resolve(path.dirname(from), source);
      // expo-sqlite needs a device; node:sqlite runs the same SQL.
      if (absolute === path.join(appRoot, 'src/platform/database')) return path.join(appRoot, 'tests/platform.node.ts');
      // Reads the texts with require(), which only Metro understands.
      if (absolute === path.join(appRoot, 'src/i18n/catalogs')) return path.join(appRoot, 'tests/catalogs.node.ts');
      if (absolute) {
        const replacement = fileMap.get(absolute);
        if (replacement) return replacement;
        if (source.startsWith('@')) return absolute;
      }
      if (isCoreFile(from) && !source.startsWith('.') && !path.isAbsolute(source)) {
        return this.resolve(source, path.join(appRoot, 'package.json'), { skipSelf: true });
      }
      return null;
    },
  };
}

export default defineConfig({
  plugins: [coreRedirects()],
  resolve: { alias: { '@': path.join(appRoot, 'src') } },
  server: { fs: { allow: [appRoot, coreRoot] } },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
