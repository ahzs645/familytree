/**
 * Hermes ships most of Intl but not PluralRules on every platform, and its
 * TextDecoder may know UTF-8 only. The shared core relies on both: plural
 * forms in messages, and GEDCOM files in UTF-16 or old Windows/Mac encodings.
 */
import '@formatjs/intl-locale/polyfill.js';
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-pluralrules/locale-data/en';
import '@formatjs/intl-pluralrules/locale-data/ar';
import '@formatjs/intl-pluralrules/locale-data/vi';
import { installTextDecoder } from './textDecoder';

installTextDecoder();
