// Every catalog is loaded for tests, so they can assert on any language
// synchronously; the app itself fetches them on demand.
import { afterAll } from 'vitest';
import { registerCatalog } from '../lib/translate.js';
import ar from '../locales/ar.json';
import vi from '../locales/vi.json';

registerCatalog('ar', ar);
registerCatalog('vi', vi);

if (typeof window !== 'undefined') {
  // The default second is too short for a page that loads a tree while the
  // rest of the suite is using every core.
  const { configure } = await import('@testing-library/react');
  configure({ asyncUtilTimeout: 5000 });

  // Components left mounted by a file's last test outlive jsdom, and their
  // pending timers then fail the whole run on "window is not defined".
  afterAll(async () => {
    const { cleanup } = await import('@testing-library/react');
    cleanup();
  });

  // Dexie announces every write through the global `dispatchEvent`. A write
  // that lands after jsdom is torn down has nobody to tell, but would throw.
  // jsdom's own function is removed at teardown; this one sits underneath it.
  Object.getPrototypeOf(globalThis).dispatchEvent ??= () => true;
}
