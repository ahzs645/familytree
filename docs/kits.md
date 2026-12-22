# The shared kits

Three of our own libraries live under `vendor/` as Git submodules, so every app that uses them draws the same way:

| Kit | What it does here | Where the app uses it |
| --- | --- | --- |
| [document-kit](https://github.com/ahzs645/document-kit) | Every document the app writes: Word, PDF, web page, Excel | `src/lib/documents/` |
| [graph-kit](https://github.com/ahzs645/graph-kit) | Every data graph: statistics, distributions, breakdowns | `src/lib/graphs/`, `src/components/graphs/` |
| [geo-toolkit](https://github.com/ahzs645/geo-toolkit) | Every map and the globe, the same way PG Maps uses it | `src/components/map/` |

They are compiled from source with the app. `kits.config.js` maps their package names to files under `vendor/`; there is
no separate build step and nothing is published to npm.

geo-toolkit has a submodule of its own, another copy of graph-kit. The app does not use that part, so it is left empty.

## Getting them

```bash
git clone --recurse-submodules https://github.com/ahzs645/familytree
```

In an existing clone, `npm install` fetches whatever is missing (it runs `scripts/kits.mjs`). `npm run kits` does the same
on its own.

## Fixes that are not in a kit yet

`vendor/patches/<kit>/*.patch` holds changes this app needs before they reach the kit's own repository.
`scripts/kits.mjs` applies them after the submodule is fetched and skips any that are already there.

To change a kit: make the change in a clone of its repository, with its own tests, and commit it there. Then either

- push it, move the submodule to the new commit and delete the patch it replaces, or
- until it is pushed, export it with `git format-patch <pinned commit> -o vendor/patches/<kit>`.

Do not edit files under `vendor/<kit>` directly. The submodules are marked `ignore = dirty`, so Git will not show the
change and it will be lost.

## Documents

A report or book is plain data (`src/lib/reports/ast.js`). `src/lib/documents/` turns it into a file:

- `fromReport.js` describes it as a document-kit document. It is pure, so the phone app and the tests run it too.
- `look.js` holds the colours of each report and book theme, `fontFamilies.js` the typefaces.
- `pictures.js` and `fonts.js` fetch what the document needs, in the browser.
- `toWorkbook.js` writes the tables to Excel.
- `index.js` is the way in: `writeReport(format, report, { theme })`. Import it lazily.

PDFs are laid out by the kit from the same Word file, so the two match page for page. The typefaces cover Latin, Greek,
Cyrillic, Vietnamese and Arabic. A document with other letters (Chinese, Hebrew, emoji) cannot be drawn as a PDF here:
`writeReport` throws `UndrawableTextError`, and the app opens the browser's print window instead.

## Maps

`src/components/map/Map.jsx` is the only component that uses geo-toolkit's map. Pages give it pins, connections, heat and
options; they never touch MapLibre.

- `basemap.js` lists the backgrounds, `useBasemap.js` notices when one cannot be fetched. The app then draws the outline
  in `src/assets/world-land.geojson` (Natural Earth, public domain), and everything of the tree stays on it.
- `pinGroups.js` and `MapPins.jsx` draw events at one place as a single pin that lists them.
- `layers.jsx` holds the heat map, the lines between events, night, satellite pictures and the language of place names.
- `mapPicture.js` saves the map as a picture large enough to print.

In tests, replace MapLibre by `src/test/fakeMaplibre.js`: jsdom has no WebGL.
