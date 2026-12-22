# CloudTreeWeb

A family tree that stays on your device. It opens MacFamilyTree packages and
GEDCOM files, and every name, date and photo is kept in the browser (or, in the
mobile app, on the phone): there is no account and no upload.

- **People and families**: profiles, sources, media, places, stories, to-dos, DNA results, change log
- **Trees and charts**: 3D and flat trees, ancestor, descendant, fan, hourglass and relationship charts, statistics, maps and a globe
- **Kinship**: what two people are to each other, in the words each language uses («ابن عم», «خال»), marriages between relatives, milk kinship, tribal affiliations
- **Sharing**: GEDCOM, MacFamilyTree packages, websites, books, reports, and merging a relative's edits back in
- **Languages**: 17. Arabic (right to left, Hijri dates), Czech, Danish, Dutch, English, Finnish, French, German, Hungarian, Italian, Norwegian, Polish, Portuguese, Russian, Spanish, Swedish and Vietnamese ([how they are put together](docs/languages.md))

## Run it

Needs Node 22.12 or later.

```bash
git clone --recurse-submodules https://github.com/ahzs645/familytree.git
cd familytree
npm ci
npm run prepare:assets
npm run dev
```

In a copy cloned without `--recurse-submodules`, `npm ci` fetches the three kits
in `vendor/` itself.

`prepare:assets` copies the SQLite reader into `public/`; without it,
MacFamilyTree packages cannot be opened.

| Command | What it does |
|---|---|
| `npm test` | Unit and component tests |
| `npm run typecheck` | Type checks |
| `npm run build` | Production build in `dist/` |
| `npm run crawl -- <url>` | Opens every page in a real browser and lists what is broken; options are at the top of `scripts/crawl.mjs` |
| `npm run kits` | Fetches the kits in `vendor/` again and puts our changes back on them |
| `npm run parity -- <file>` | Checks an import against a saved summary of the same tree |

A push to `main` deploys the web app to GitHub Pages.

## The mobile app

`apps/mobile` is a React Native app for iOS and Android. It shares the import,
kinship, date and language code in `src/lib` with the web app and has its own
native screens. See [apps/mobile/README.md](apps/mobile/README.md).

## Where things are

| Folder | Contents |
|---|---|
| `src/routes` | One file per page; the list of pages is `manifest.js` |
| `src/components` | Screens' parts, by feature; `ui/` holds the shared controls |
| `src/lib` | Everything that is not on screen: storage, import and export, kinship, dates, reports |
| `src/locales` | Every text, in each language |
| `apps/mobile` | The iOS and Android app |
| `vendor` | Git submodules: [document-kit](https://github.com/ahzs645/document-kit) writes every document, [graph-kit](https://github.com/ahzs645/graph-kit) draws the statistics, [geo-toolkit](https://github.com/ahzs645/geo-toolkit) draws the maps; see [docs/kits.md](docs/kits.md) |
| `docs` | Notes on the import, the 3D tree and the kits, and an archive of earlier audits |

[src/ARCHITECTURE.md](src/ARCHITECTURE.md) explains how it fits together.

## Private data

Never commit a real tree, or screenshots of one: this repository is public.
Tests that need a real tree read it from the path in `FAMILYTREE_SAMPLE_DB` and
are skipped without it.
