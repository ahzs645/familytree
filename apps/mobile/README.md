# Family Tree for iOS, Android and wide windows

The React Native app: one codebase for phones, tablets and a wide window. It
opens MacFamilyTree packages (`.mftpkg`, `.mftsql`, zipped or not), GEDCOM and
this project's JSON backups, keeps each tree in its own SQLite file on the
device, and works offline apart from the map.

Expo SDK 58, React Native 0.88, TypeScript, expo-router. Its dependencies are
its own: this folder is not an npm workspace of the repository.

## Run

```sh
cd apps/mobile
npm install

npm run ios        # needs a Mac with Xcode
npm run android    # needs the Android SDK and Java 17 or newer
npm run web        # in a browser, for development
```

`npm run ios` and `npm run android` generate the native project, build it and
start it on a simulator, emulator or connected device. The app uses native
modules that Expo Go does not contain, so it always needs its own build.

An APK that runs without a development server:

```sh
npx expo prebuild -p android
cd android && ./gradlew assembleRelease
# android/app/build/outputs/apk/release/app-release.apk
```

The generated project signs it with the debug key. For a store, add your own
signing key.

## Check

```sh
npm run typecheck
npm test
npm run bundle:check                            # JS bundles for both phones
FAMILYTREE_REFERENCE=/path/to/tree.mftpkg.zip npm test   # also imports a real file
```

The tests run the same SQL as the phones on Node's built-in SQLite. The
fixtures are invented; keep real family files out of the repository.

## Platforms

@@PLATFORMS@@

## Native projects are generated

`ios/` (Swift) and `android/` (Kotlin) come from `app.json` through
`npx expo prebuild` and are not committed. Change `app.json` or add a config
plugin rather than editing them. To keep them by hand instead, remove the two
lines from `.gitignore` and stop running `prebuild`.

## How the core is shared

Nothing is copied from the web app. `@core/*` is `../../src/lib/*` and
`@core-src/*` is `../../src/*`, resolved by `metro.config.js`, `tsconfig.json`
and `vitest.config.mts`. Import, export, search, relationships, statistics,
the change log, dates and translations are the web app's own modules.

The seam is `core-redirects.js`. Only these are swapped:

| Web module | Here |
| --- | --- |
| `lib/LocalDatabase.js` (Dexie) | `src/data/LocalDatabase.ts`, same methods on SQLite |
| `lib/treeLibrary.js` (Dexie) | `src/data/treeLibrary.ts`, one SQLite file per tree |
| `lib/import/sqlJs.js` (script loader) | expo-sqlite opens the package |
| `lucide-react` (icons in shared catalogs) | an empty stand-in |

Records keep the web app's shape, so files and backups move both ways. A shared
module that needs a browser API must not be imported here; if one does, add an
adapter to that list instead of editing the web app.

## Languages

`src/i18n/messages.ts` registers the web app's catalogs plus this app's own
strings, `src/locales/{en,ar,vi}.json`, under `m`. A new language is one import
and one line in `LANGUAGES`. The tests fail when a key, a placeholder or an
event type is missing in one of them.

Arabic mirrors at once, without a restart: the root view sets `direction` and
styles use `start` and `end`. Parts the system draws, such as the text
selection menu, follow at the next launch.

## Layout

- `src/app`: screens, one file per route
- `src/features`: people, tree, editing, places, import
- `src/data`: storage, import, the family model, edits with change log
- `src/platform`: everything that differs per platform, one small file each
- `src/theme`, `src/components`: colours, type, controls

From 700 points the tab bar becomes a side rail; from 900 the people list sits
beside the person. This follows the window, not the device, so it also covers
rotation and split screen.

### Tree views

`src/features/tree/views.ts` lists the ways to draw the tree. The 2D canvas is
there. A 3D scene implements `TreeViewProps`, is set as `TREE_VIEWS['3d']`, and
the 2D/3D choice then appears under Tree options.

## Desktop

There is no macOS or Windows app yet. The browser build in a wide window shows
what the layout would be, with keyboard (Escape, Enter, Command or Control+K,
`+`, `-`, `0`), hover, and wheel zoom on the tree.

What a native desktop app needs:

1. **A matching React Native.** `react-native-macos` is at 0.83 and
   `react-native-windows` at 0.85, both behind the 0.88 used here (December
   2026). Expo does not generate either project; they live in their own
   folders with their own dependency versions.
2. **The platform files.** Everything system-specific is in `src/platform`
   (`database`, `files`, `system`, `shortcuts`, `wheel`) and
   `src/features/places/PlacesMap`. A desktop target adds `.macos.ts` or
   `.windows.ts` versions.
3. **Libraries.** Gesture handler, reanimated, svg and safe-area-context
   mention macOS in their packages; svg also ships Windows code. Reanimated
   and expo-sqlite show no Windows support, and the map library supports
   neither. None of this has been tried.

Until then the web app, installed from the browser, or an iPad build on a Mac
with Apple silicon are the shorter routes to a desktop.

## Map

MapLibre with CARTO's basemap styles, which need no key but do need a network
connection. Check CARTO's terms before publishing the app, or point
`src/features/places/mapStyle.ts` at another style.
