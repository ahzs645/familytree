/**
 * Hermes ships most of Intl but not PluralRules on every platform, no
 * DisplayNames and no ListFormat, and its TextDecoder may know UTF-8 only. The
 * shared core relies on them: plural forms in messages, names of countries,
 * lists in a sentence, and GEDCOM files in UTF-16 or old Windows/Mac encodings.
 */
import '@formatjs/intl-locale/polyfill.js';
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-pluralrules/locale-data/en';
import '@formatjs/intl-pluralrules/locale-data/ar';
import '@formatjs/intl-pluralrules/locale-data/vi';
import '@formatjs/intl-displaynames/polyfill.js';
import '@formatjs/intl-displaynames/locale-data/en';
import '@formatjs/intl-displaynames/locale-data/ar';
import '@formatjs/intl-displaynames/locale-data/vi';
import '@formatjs/intl-listformat/polyfill.js';
import '@formatjs/intl-listformat/locale-data/en';
import '@formatjs/intl-listformat/locale-data/ar';
import '@formatjs/intl-listformat/locale-data/vi';
import { installTextDecoder } from './textDecoder';

installTextDecoder();
