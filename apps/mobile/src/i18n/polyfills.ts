/**
 * Hermes ships most of Intl but not PluralRules on every platform, no
 * DisplayNames and no ListFormat, and its TextDecoder may know UTF-8 only. The
 * shared core relies on them: plural forms in messages, names of countries,
 * lists in a sentence, and GEDCOM files in UTF-16 or old Windows/Mac encodings.
 */
import '@formatjs/intl-locale/polyfill.js';
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-pluralrules/locale-data/cs';
import '@formatjs/intl-pluralrules/locale-data/da';
import '@formatjs/intl-pluralrules/locale-data/de';
import '@formatjs/intl-pluralrules/locale-data/en';
import '@formatjs/intl-pluralrules/locale-data/es';
import '@formatjs/intl-pluralrules/locale-data/fr';
import '@formatjs/intl-pluralrules/locale-data/it';
import '@formatjs/intl-pluralrules/locale-data/hu';
import '@formatjs/intl-pluralrules/locale-data/nl';
import '@formatjs/intl-pluralrules/locale-data/nb';
import '@formatjs/intl-pluralrules/locale-data/pl';
import '@formatjs/intl-pluralrules/locale-data/pt';
import '@formatjs/intl-pluralrules/locale-data/fi';
import '@formatjs/intl-pluralrules/locale-data/sv';
import '@formatjs/intl-pluralrules/locale-data/vi';
import '@formatjs/intl-pluralrules/locale-data/ru';
import '@formatjs/intl-pluralrules/locale-data/ar';
import '@formatjs/intl-displaynames/polyfill.js';
import '@formatjs/intl-displaynames/locale-data/cs';
import '@formatjs/intl-displaynames/locale-data/da';
import '@formatjs/intl-displaynames/locale-data/de';
import '@formatjs/intl-displaynames/locale-data/en';
import '@formatjs/intl-displaynames/locale-data/es';
import '@formatjs/intl-displaynames/locale-data/fr';
import '@formatjs/intl-displaynames/locale-data/it';
import '@formatjs/intl-displaynames/locale-data/hu';
import '@formatjs/intl-displaynames/locale-data/nl';
import '@formatjs/intl-displaynames/locale-data/nb';
import '@formatjs/intl-displaynames/locale-data/pl';
import '@formatjs/intl-displaynames/locale-data/pt';
import '@formatjs/intl-displaynames/locale-data/fi';
import '@formatjs/intl-displaynames/locale-data/sv';
import '@formatjs/intl-displaynames/locale-data/vi';
import '@formatjs/intl-displaynames/locale-data/ru';
import '@formatjs/intl-displaynames/locale-data/ar';
import '@formatjs/intl-listformat/polyfill.js';
import '@formatjs/intl-listformat/locale-data/cs';
import '@formatjs/intl-listformat/locale-data/da';
import '@formatjs/intl-listformat/locale-data/de';
import '@formatjs/intl-listformat/locale-data/en';
import '@formatjs/intl-listformat/locale-data/es';
import '@formatjs/intl-listformat/locale-data/fr';
import '@formatjs/intl-listformat/locale-data/it';
import '@formatjs/intl-listformat/locale-data/hu';
import '@formatjs/intl-listformat/locale-data/nl';
import '@formatjs/intl-listformat/locale-data/nb';
import '@formatjs/intl-listformat/locale-data/pl';
import '@formatjs/intl-listformat/locale-data/pt';
import '@formatjs/intl-listformat/locale-data/fi';
import '@formatjs/intl-listformat/locale-data/sv';
import '@formatjs/intl-listformat/locale-data/vi';
import '@formatjs/intl-listformat/locale-data/ru';
import '@formatjs/intl-listformat/locale-data/ar';
import { installTextDecoder } from './textDecoder';

installTextDecoder();
