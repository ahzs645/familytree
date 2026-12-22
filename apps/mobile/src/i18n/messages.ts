/**
 * Every language is bundled: the app works offline from the first launch.
 * The shared catalogs from the web app are registered as they are, with the
 * strings that only the mobile app needs added under `m`.
 */
import { registerCatalog, translate } from '@core/translate.js';
import coreAr from '@core-src/locales/ar.json';
import coreEn from '@core-src/locales/en.json';
import coreVi from '@core-src/locales/vi.json';
import ar from '../locales/ar.json';
import en from '../locales/en.json';
import vi from '../locales/vi.json';

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'العربية' },
  { code: 'vi', label: 'Tiếng Việt' },
] as const;

export type Language = (typeof LANGUAGES)[number]['code'];

registerCatalog('en', { ...coreEn, m: en });
registerCatalog('ar', { ...coreAr, m: ar });
registerCatalog('vi', { ...coreVi, m: vi });

export { translate };
