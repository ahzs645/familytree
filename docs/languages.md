# Languages

The web app and the phone app speak the 17 languages in `SUPPORTED_LOCALES`
(`src/lib/i18n.js`). A language consists of:

| What | Where |
|---|---|
| The texts, names of event, fact and name types, wording of dates ("about 1900") | `src/locales/<code>.json` |
| Texts only the phone app has | `apps/mobile/src/locales/<code>.json` |
| What relatives are called | `src/lib/kinship/<language>.js`, listed in `names.js` |
| Name of the installed web app | `public/manifest.<code>.json` |
| How a century is numbered | `CENTURY_NUMBERS` in `src/lib/genealogyMetrics.js` |

Numbers, months, names of countries and sorting come from the browser or phone.

## Changing a text

English is the source. A key added to `en.json` has to be added to all the
others: `npm test` compares keys and `{placeholders}` and names what is missing.
A text that depends on a number is a set of plural forms (`one`, `other`, and
`few` and `many` where the language has them).

## Adding a language

Besides the files above: `SUPPORTED_LOCALES`, `CATALOG_LOADERS` in
`src/lib/translate.js`, the two lists of codes in the script in `index.html`,
`apps/mobile/src/i18n/catalogs.ts`, `polyfills.ts` and the two lists in
`apps/mobile/app.json`.

## State of the translations

English, Arabic and Vietnamese came first. The other 14 were translated by
Claude in one go and have not been read by native speakers; corrections are
welcome in the files above. Portuguese is Brazilian. The titles of the world
history events (`src/lib/worldHistory.js`) are in English in every language.
