# Site design review — desktop & mobile — 2026-08-10

> **Status:** every finding below has been fixed on this branch. See
> [§5 What was fixed](#5-what-was-fixed) for the after-numbers, the four
> additional defects the fix pass turned up, and what is deliberately still
> open. The findings themselves describe the state *before* those changes.
>
> Fixes were verified against the **real reference tree**
> (`family_tree_arabic.mftpkg`, 836 persons / 282 families / 6,598 records),
> not the synthetic fixture the review was written against.

A full pass over the interface at two viewports, with data loaded. Every claim
below was measured in a real browser against a real dataset, not inferred from
reading the code; where a finding has a root cause in the source it is cited
with `file:line`.

## Method

- **Data:** a synthetic GEDCOM imported through the app's own importer
  (`importGedcomText`) — 692 persons, 226 families, 1,770 events, 20 places
  with coordinates, 6 sources, 4 repositories, 5,015 records. Mixed
  Latin/Arabic names so bidi rendering is exercised. Dates in standard GEDCOM
  `DD MMM YYYY` form.
- **Viewports:** desktop 1440×900 (`deviceScaleFactor: 1`) and phone 390×844
  (`deviceScaleFactor: 2`, `isMobile`, `hasTouch` — so the `pointer: coarse`
  rules in `index.css` are live).
- **Coverage:** 74 routes screenshotted at both viewports (148 shots), plus
  light and dark, plus interaction states (mobile drawer, command palette,
  collapsed rail). Instrumented per route for page errors, horizontal
  overflow, oversized elements, and undersized tap targets.
- **Token contrast** computed directly from the HSL values in `src/index.css`.
- Harness and screenshots: `scripts/screenshots/_review/` (gitignored).

---

## 0. What is already good

This is not a courtesy section — it's context for the findings below, several
of which are regressions *against* the app's own standards.

- **No structural breakage anywhere.** Across 148 route renders: zero page
  errors, zero horizontal page overflow, no unreachable content. That is
  unusual for a 94-route app and worth protecting.
- **Token discipline is real.** Every surface reads from the same variables;
  dark mode is a token swap, not a second stylesheet, and it holds up on every
  screen I checked including charts, statistics and maps.
- **Text contrast passes** at every size in both themes (see §3.1) — the one
  marginal case is a hint style, not body copy.
- **The two-rung control scale** (`Button.jsx:32-50`) and the 11px type floor
  (`tailwind.config.js`) are documented, justified, and mostly adhered to.
- **RTL is structural, not bolted on** — `ps-/pe-`, `start/end`, and direction-
  aware chevrons throughout.
- **The mobile shell is the right shape**: page-name-not-brand in the title bar,
  the rarely-used controls (theme, locale, record count) demoted to the drawer
  footer, safe-area insets respected.

---

## 1. Broken — fix first

### 1.1 Every record editor's section nav is illegible on a phone

**Severity: high. Affects person, family, place, source, media and event
editors — the most-used screens in the app, on the viewport where they are
hardest to use already.**

The section chip strip renders every chip at exactly **40px wide** while its
label needs 41–134px. `whitespace-nowrap` means the text can't reflow, so each
label paints outside its own box and on top of its neighbours. The result is a
single unreadable smear of overlapping words.

Measured on `/person/:id` at 390px:

| Chip | Box | Content needs |
|---|---|---|
| Parents & Relatives | 40px | 126px |
| Evidence Summary | 40px | 126px |
| Milk Kinship / الرضاعة | 40px | 134px |
| Reference Numbers | 40px | 129px |
| Events | 40px | 51px |

(13 chips, container `scrollWidth` 1044px in a 390px box — so the strip *does*
know it overflows; it just isn't allowed to.)

**Root cause** — an interaction between two correct-in-isolation rules:

1. `EditorSectionNav.jsx:115-136` renders the chips as flex items with no
   `shrink-0`. A flex item's automatic minimum size is normally `min-content`,
   which for nowrap text is the full label width — so this alone would be fine.
2. `index.css:324-328` sets `min-width: 40px` on every `button` under
   `pointer: coarse`. That **replaces** `min-width: auto`, which removes the
   min-content floor and lets the items shrink to 40px.

So the touch-target rule silently disabled the thing that was keeping the strip
intact. Nothing else in the app hits this — I swept 22 routes for flex items
squeezed below their content width and only the editor strip (person and
family) came back positive.

**Fix:** add `shrink-0` to the chip class list in `EditorSectionNav.jsx:128`.
One word. Worth also auditing future horizontal flex strips for the same trap.

### 1.2 Settings › General shows "Select…" for Theme, and can't set System

`ThemeContext` persists three values — `light`, `dark`, `system` — and defaults
to `system` (`ThemeContext.jsx:24-33`). `SettingsContext.jsx:111` passes
`themePreference` into the Theme control, but `GeneralPanel.jsx:15-18` only
offers `light` and `dark`. On a default install the value matches no option, so
the select renders its placeholder: **"Select…"**, as if nothing were
configured. There is also no way to get *back* to System from Settings once you
pick one — only the sidebar toggle, which sets an explicit value.

**Fix:** add a `system` option.

### 1.3 Statistics numbers are wrong for GEDCOM-style dates

`/statistics` reported, on a tree whose lifespans are all 48–92 years:

- **Average lifespan: 10 yrs** (n=59 of 137 people who have a death date)
- **Births by century: "1th c." — 692**

`parseMetricYear` (`genealogyMetrics.js:9-16`) takes the first 1–4 digit run in
the date string. For `18 APR 1830` that is **18**. So the birth year is 18, the
century is `floor(18/100)+1 = 1`, and lifespans come out as `12 − 18 = −6`
(discarded) or small positive noise (kept, and averaged).

This is a lone outlier: the app has four other year parsers and all of them are
correct — `listData.js:23` (`/(\d{4})/`), `familyGraph.js:97`
(`/\b([12]\d{3})\b/`), `listGrouping.js:29`, `quizQuestions.js:68`. The Persons
list shows "1887 – 1937" correctly on the same records.

**Fix:** make `parseMetricYear` require 3–4 digits, or delegate to
`listGrouping.yearFromListDate`. Better still, consolidate five parsers into
one.

Separately, `en.json:3754` is `"century": "{century}th c."` — which renders
"21th c." and "1th c." Needs proper ordinal handling
(`Intl.PluralRules('en', {type:'ordinal'})`).

### 1.4 Arabic patrilineal names appear in English trees by default

In the Persons list, English-named people show a second line reading
`بن Samir`, `بنت Edward` — Arabic connectives inside an otherwise
English, left-to-right list.

- `Persons.jsx:42` declares `arabicPatrilinealName` **without**
  `defaultVisible: false`, so it is on for every tree regardless of locale or
  content.
- `PersonList.jsx:213-217` renders it with `[direction:rtl] text-start`, which
  in an LTR list right-aligns the line — it detaches from the name it belongs
  to and floats against the opposite edge, reading as an orphaned fragment.
  On mobile this stretches each row to three lines and ~106px.

The feature is right for the trees it was built for. The default and the
alignment are wrong for everyone else.

**Fix:** default the column off unless the tree's locale is Arabic or a
patrilineal name actually exists on a meaningful share of records; and render
the line inline under the name (`BdiText` already handles the bidi isolation)
rather than in a forced-RTL block.

### 1.5 The mobile title bar shows the URL slug on the editors

`AppShell.jsx:251-259` falls back to the first path segment when a route has no
label key. Four routes have none — and they are the two record editors:

| Route | Mobile title bar shows |
|---|---|
| `/person/:id` | **person** |
| `/person/new` | **person** |
| `/family/:id` | **family** |
| `/welcome` | **welcome** |

Lowercase, unstyled, next to a correctly-titled record header underneath. On
desktop the same string is the `sr-only` `<h1>`, so screen-reader users hear
"person" as the page name there too.

**Fix:** add label keys for these four in `navigationLabels.js`, or have the
editors publish their own title through `PageMetaContext`.

---

## 2. Structural design issues

### 2.1 Home is a landing page pretending to be a dashboard

With 5,015 records loaded, `/` still opens with a marketing hero ("Your family
tree, in the browser" + a paragraph explaining what .mftpkg import is) and a
large empty dashed drop zone. On the phone that is **1,100px of onboarding copy
before the first fact about the user's own tree**; on desktop it's the top 40%
of the viewport, and the bottom 35% is empty.

The only action offered on the loaded state is **Clear data** — destructive,
and the only button on the page.

`Home.jsx:146-195` renders the hero and drop zone unconditionally;
`!hasData` only gates the *extra* CTAs.

**Fix:** branch the page. First run keeps the hero and the drop zone. A loaded
tree leads with the tree — continue where you left off, the stats card, the
anniversaries — and demotes import to a secondary action.

### 2.2 The mobile toolbar pattern exists but is used on exactly one route

Persons condenses its filters into a single overflow button
(`MobileFiltersMenu`, defined at `Persons.jsx:683` and **used nowhere else**).
Every other list route stacks its full desktop toolbar vertically on a phone.

Measured pixels of chrome above the first row of real content, 844px viewport:

| Route | Chrome | Share of screen |
|---|---|---|
| `/persons` (uses the menu) | 149px | 18% |
| `/places` | 292px | 35% |
| `/sources` | 309px | 37% |
| `/events` | 401px | 48% |
| `/person/:id` | 355px | 42% |
| `/reports` | 429px | 51% |

On `/places` the toolbar is four stacked rows — search, count, *Smart filter*,
*Sort profile*, *Group by* + *Columns* — with the labels sitting to the left of
their controls, so every control starts at a different x and the column is
visibly ragged.

**Fix:** promote `MobileFiltersMenu` into `src/components/lists/` and adopt it
on Places, Sources, Events, Family events, Families and Media. This is the
single highest-yield mobile change available.

### 2.3 The canvas views ship three toolbars and duplicate their own controls

`/tree` and `/charts` each render a floating top-left cluster, a floating
overlay cluster, and a bottom bar:

- **`/tree`**: top-left `Return to Family Tree · Options · Style · Size to Fit ·
  Actions…`; top-right `+ − Fit`; bottom panel with a *Size to Fit* slider,
  three stat tiles, `Parent · Partner · Child · Navigate…`, and
  `Options… · Camera · Nav · People · Inspector · Header`. **Size to Fit and
  Options… each appear twice.**
- **`/charts`**: top bar `Person · Relative Set… · Type · Gen · More ▾`; canvas
  overlay `+ − Reset SVG PNG Print`; bottom bar `Focus · Save · Share · Browse
  people · Options` + `Export`. **Export exists twice** (SVG/PNG/Print above,
  Export below).

On the phone this gets worse: `/tree`'s top-left cluster wraps to three rows
and **overlaps the zoom cluster behind it**, and the bottom panel loses its
last row entirely (People / Inspector / Header are simply gone). The floating
panels also use their own type scale — "Navigate…" renders at ~20px bold
against the app's 13px controls.

**Fix:** one toolbar per surface with an overflow menu; move view-mode controls
into the existing top bar; drop the duplicates.

### 2.4 Chart and tree views don't fit their content on first paint

- `/charts?type=fan` for a person with no ancestors renders a **single pink
  circle 700px across** with the name at 48px. On the phone the circle is wider
  than the viewport and the name is clipped at both edges.
- `/heritage-tree` opens with the tree in the bottom-right corner and the top-
  left 55% of the canvas empty; content measures 1,505px in a 1,200px pane, so
  the right-hand cards are cut. The floating Legend card overlaps a person card.
- `/tree` opens on a single node for a 692-person tree.

Each of these has a "Fit"/"Size to Fit" control that produces the right result
when pressed. The default should be that result.

### 2.5 Report and book option panels are one control per card

`ReportsApp.jsx:687-697` renders every boolean option as a `<Field label>`
(its own heading) wrapping a full-width bordered row. Person Summary therefore
shows five headings — *Parents, Families, Events, Citations, Header* — above
five identical boxes each containing one checkbox. That is roughly five times
the height of a single "Include" group with five checkboxes, in the pane that
is already competing with the preview for space.

The Style & Page row underneath has three unlabeled controls: **White**, **48**,
and (in Books) **Pure**. Nothing on screen says what they set.

`/books` compounds it — a single wrapping flex toolbar with ~22 controls, where
the inline group labels are anchored with `ms-auto` (`BooksApp.jsx:451,457`).
At 1440px the label **Publish:** ends row 2 and the controls it introduces
start row 3, so the label is orphaned from its own group.

### 2.6 The person editor's right rail is a second app nav

"Actions for This Record" carries 20+ links in four groups — Interactive Tree,
Timeline, Map, seven chart types, two reports, plausibility, duplicates, web
search — in a fixed column on every editor screen. Most of those destinations
are already in the sidebar; what's genuinely record-specific ("Find Duplicates
for This Record") is buried among them.

The same screen also mixes two card-header idioms: coloured dot bullets
(Parents & Relatives, Oldest Ancestors, Evidence Summary) and lucide icons
(Name & Gender, Labels, Reference Numbers, Bookmarks) — side by side.

Smaller things on the same screen:

- **"Always open editors in Edit mode"** is a global preference living in a
  per-record toolbar, crowding the primary **Edit** action.
- The **Parents & Relatives** card shows a centered "No parents recorded" empty
  state and then an orphaned label reading **"Parent"** with no control under
  it.
- Empty fields (Middle Name, Title, Suffix) render as label + blank space
  rather than collapsing or showing a muted em-dash, so read mode is mostly
  whitespace.
- **"Unlocked"** reads ambiguously — state or action?

### 2.7 Empty states are a single grey sentence

`/duplicates` on a 1440×900 desktop is 90% blank with one line of muted text
("Pick an entity type and click Scan to find potential duplicates.") floating
at 1/6 height, and its toolbar stranded top-left. No heading, no explanation of
what the scan does or how long it takes, no illustration, no visual weight.

Several other routes (`/todos`, `/stories`, `/dna`, `/groups`, `/labels`,
`/tribal-affiliations`) are the same shape. `/places` detail is worse — its
"Place Details · 0" empty state says *"Use the button above to add one"* when
there is no button above it.

`/media`'s fallback for a media record with no stored asset is the browser's
raw broken-image glyph, 95 times in a grid, each captioned identically.

### 2.8 The map has no failure state

`Map.jsx` fetches remote basemap styles (CARTO / Esri / openmaptiles glyphs)
and registers **no `map.on('error')` handler**. When tiles can't be fetched the
user gets a silently blank white rectangle with a floating toolbar over it and
a header confidently reading "20 of 20 places plotted". That is exactly what
`/map` rendered in my sandbox, where the tile host is unreachable — so the
blankness in that screenshot is environmental, but the *absence of any
explanation for it* is the finding, and it will reproduce for anyone offline,
behind a restrictive proxy, or on a blocked CDN.

### 2.9 Sidebar and command palette disagree about what exists

Two independent catalogues drive navigation — `navigationConfig.js` (54 links)
and `functionCatalog.js` (49 routes, which is what ⌘K searches):

- **In ⌘K but not the sidebar (8):** `/lists`, `/chart-split`,
  `/reference-numbering`, `/custom-validation`, `/person/new`,
  `/views/virtual-map`, `/views/media-gallery`, `/views/family-quiz`
- **In the sidebar but not findable in ⌘K (13):** `/heritage-tree`,
  `/lineages`, `/tribal-affiliations`, `/dna`, `/events`, `/world-history`,
  `/map`, `/slideshow`, `/quiz`, `/duplicates`, `/plausibility`, `/templates`,
  `/`
- **In neither:** `/smart-filters` and `/custom-types`, reachable only from
  `/maintenance` or a deep link inside Search.

Also: `/views/*` is a parallel shell whose children (`virtual-map`,
`media-gallery`, `family-quiz`) duplicate `/map`, `/media` and `/quiz`, which
are the ones in the sidebar. Plus seven redirect aliases
(`/marriages`↔`/marriage-list`, `/facts`↔`/facts-list`,
`/anniversaries`↔`/anniversary-list`, …).

**Fix:** derive both surfaces from one catalogue.

---

## 3. Polish, consistency, accessibility

### 3.1 Control borders fail WCAG 1.4.11 in both themes

Computed from the tokens in `src/index.css`
(`scripts/screenshots/_review/contrast.mjs`):

| Pair | Light | Dark | Required |
|---|---|---|---|
| `--border` on `--background` | **1.24:1** | **1.54:1** | 3:1 |
| `--input` on `--card` | **1.24:1** | **1.42:1** | 3:1 |
| `--muted-foreground` on `--muted` | **4.42:1** | 4.99:1 | 4.5:1 |
| `--success` on `--background` (status dot) | **2.59:1** | 8.41:1 | 3:1 |
| `--warning` on `--background` (status dot) | **2.14:1** | 9.58:1 | 3:1 |
| body text, secondary text, links, button labels, destructive/success/warning text | 4.85 – 17.33:1 | 4.57 – 15:1 | pass |

The border number is the one that matters: `--input` is the *only* thing
defining an unchecked checkbox (`index.css:240`), and at 1.24:1 the selection
boxes in the Persons list are effectively invisible until you look for them —
visible in the mobile screenshots. Text contrast, by contrast, is in good
shape everywhere.

**Fix:** darken `--input` (a separate, stronger value than the decorative
`--border`) to reach 3:1 — roughly `220 13% 72%` light / `224 14% 42%` dark.
The light-mode status dot needs a darker green/amber, or a label.

### 3.2 Touch targets: buttons were fixed, checkboxes weren't

`index.css:306-347` raises buttons, selects and inputs to 40px under
`pointer: coarse`, and checkboxes to 24px. 24px is below both the 44px the file
itself cites and the 40px floor applied to everything else — and list-row
selection checkboxes are the highest-frequency touch target in the app. 118
sub-32px controls across the mobile sweep are these.

### 3.3 Desktop nav sits off the documented control scale

`Button.jsx:32-45` documents two rungs, 32px and 40px, and notes an audit that
found twelve distinct control heights. The sidebar's own items
(`NavigationDrawer.jsx:307`, `py-1.5 text-[13px]`) land at ~30px, as do the
collapse toggle and tree switcher (`w-7 h-7` = 28px) — the one surface visible
on every screen is on neither rung.

### 3.4 Filter rows mix a bordered card with bare selects

`Persons.jsx:340-372` renders the *Relationships relative to* filter as a
360px bordered, muted-filled card with its own label, help text and Clear
button, sitting in a `flex flex-wrap` row of otherwise bare labelled selects.
It reads as a popover someone left open. (The `col-span-2` classes on it and on
Scope/Group-by are dead in the desktop flex container — they only apply in the
mobile grid.)

### 3.5 Copy and formatting

- `"1 tables"`, `"95 item(s)"` — plural forms not handled (`/reports`,
  `/media`). The i18n layer supports counts; these bypass it.
- `"1th c."` / `"21th c."` — see §1.3.
- Nav label vs page title disagree: the sidebar says **Stats**, the page says
  **Statistics**; both are visible at once on mobile, where the page also
  repeats its own `<h1>` directly under the app bar title.
- `/charts` right rail: *"Select a person to inspect them. Changing the chart
  root is an explicit action in their details."* — implementation prose in a
  user-facing panel.
- `/reports` header: `Person Reports  9 blocks  1 tables` — three bare values
  with no labels or separators.
- `/places` detail truncates the title to **"Baghdad, B…"** while ~600px of
  header space sits empty to its right.
- Section tab strips clip mid-word at the right edge on desktop
  (`Grave & C…`, `Reference Num…`) — the `scroll-fade-inline-end` treatment
  isn't applied to the editor strip.
- `/welcome` on mobile nests three cards deep with three headings that all say
  the same thing (**IMPORT FAMILY TREE** › **Open an existing tree** ›
  **Import family tree**), and pushes the actual step 1 — naming the tree —
  below 1,400px of alternative-path UI.

### 3.6 Minor layout

- Four elements measure 394px on a 390px viewport (`label.flex.items-center
  .gap-2` on `/facts-list`, `/anniversaries`, `/distinctive-persons`,
  `/person-analysis`) — a 4px internal overflow, contained but present.
- `/reference-numbering` uses `min-w-[30rem]` (480px) on a 390px screen; it
  scrolls inside its container, which is the right pattern, but there's no
  scroll affordance.
- Settings tab strip shows 3.5 of 17 panels on a phone with only a soft fade to
  suggest more.
- Save / Reset in Settings are always enabled, including with no changes
  pending.

---

## 4. Suggested order of work

**Now — small, high impact**

1. `shrink-0` on the editor section chips (§1.1) — one word, unbreaks six
   editors on mobile.
2. Add `system` to the Theme select (§1.2).
3. Fix `parseMetricYear` and the ordinal century string (§1.3).
4. Add the four missing route label keys (§1.5).
5. Default `arabicPatrilinealName` off for non-Arabic trees; render it inline
   (§1.4).
6. Raise `--input` to 3:1 (§3.1).

**Next — a day or two each**

7. Promote `MobileFiltersMenu` and adopt it across the list routes (§2.2).
8. Split Home into first-run and loaded states (§2.1).
9. Fit-on-load for charts, heritage tree and the interactive tree (§2.4).
10. Collapse the report/book option panels into grouped checkbox sets, and
    label White / 48 / Pure (§2.5).
11. A real empty-state component — icon, heading, one sentence, primary action
    — applied to the ~8 routes that share the pattern (§2.7).
12. `map.on('error')` → an offline/blocked-tiles state (§2.8).

**Then — structural**

13. One toolbar per canvas view; drop the duplicated controls (§2.3).
14. Trim the editor right rail to record-specific actions; pick one card-header
    idiom (§2.6).
15. Merge `navigationConfig` and `functionCatalog` into one catalogue; retire
    the `/views/*` duplicates (§2.9).
16. Checkbox touch targets to 40px (§3.2); bring the sidebar onto the documented
    control rungs (§3.3).

---

## 5. What was fixed

All seventeen findings are closed. Verified against the **real reference tree**
(`family_tree_arabic.mftpkg` — 836 persons, 282 families, 6,598 records), not
the synthetic fixture the review was written against, by
`scripts/screenshots/_review/verify-fixes.mjs` — one automated check per
finding, 17/17 passing. Full suite: 728 tests, clean typecheck, clean
production build.

### The numbers

| | Before | After |
|---|---|---|
| Editor section chips (phone) | 40px boxes, 41–134px labels | intrinsic width, none squeezed |
| `/places` chrome above first row (phone) | 292px | **196px** |
| `/sources` | 309px | **196px** |
| `/events` | 401px | **196px** |
| Average lifespan | 10 yrs | **64 yrs** |
| Births by century | "1th c." | 19th / 20th / 21st c. |
| Checkbox hit area (touch) | 24×24 | **42×42** (painted box still 24) |
| Landscape `/persons`, first row | y=486 in a 390px viewport | **y=211** |
| Token contrast pairs failing | 5 | **0 of 48** |
| Sidebar ↔ palette disagreement | 21 routes | **0** (palette ⊇ sidebar, pinned by a test) |
| Catalog keys with no call site | 20 | **0** |
| i18n keys missing from a catalog | 95 | **0** |

### Notes on individual fixes

- **1.1** `shrink-0` on the chips. The coarse-pointer block additionally exempts
  `.no-scrollbar` strips, so the `min-width` trap cannot recur on the other
  horizontal scrollers.
- **1.3** `parseMetricYear` delegates to the existing `yearFromListDate`. The
  drilldown filters in `statistics.js` carried a *second* copy of the same bad
  regex and were fixed with it — the headline numbers alone would have left
  clicking a bar still filtering on year 18.
- **1.4** The default is derived per tree: Arabic/RTL locale, or ≥20% of rows
  carrying a patrilineal chain whose names are in Arabic script *once the
  connectives are stripped*. The naive test ("does a chain exist") does not
  work — a chain is built for any tree with recorded parents, including an
  all-Latin one.
- **2.6** Two latent Arabic bugs surfaced here and were fixed with it: section
  header icons were selected by regex-matching the **English** title, so no
  section in an Arabic UI had one; and the collapse-state key slugified with
  `[^a-z0-9]`, so every Arabic section shared the key `untitled` and collapsing
  one collapsed them all.
- **2.9** The invariant is palette ⊇ sidebar, not equality — equality would have
  forced nine more entries into an already 54-item drawer. `/views/*` redirects
  preserve query strings; the manifest's `alias` mechanism would have dropped
  the `?targetId=` six editors send.
- **3.1** Splitting `--input` from `--border` was only half the fix: `border-input`
  had **zero usages**, so every control still drew the 1.24:1 decorative token.
  Form classes, `Button` variants, `Select`, `DatePicker`, `Switch`, the list
  toolbars and the tree switcher now use it. `--border` stays quiet at 1.48:1 —
  WCAG 1.4.11 governs boundaries that identify a control, not card edges, and
  dragging all 861 divider usages to 3:1 would outline every card like a
  wireframe.

## 6. Found while fixing — not in the original review

- **A phone in landscape got the desktop layout.** 844×390 passed the
  width-only `(max-width: 767px)` test, so the desktop shell rendered into
  390px of height: the first of 836 rows sat at y=486 and no row was visible.
  Fixing it needed both halves — `useIsMobile` *and* Tailwind's `md:` screen —
  because a JS-only change would leave every `hidden md:block` route header
  matching on width and painting the desktop header inside the compact shell.
  `src/lib/useIsMobile.test.js` pins them as complements. Credit: this was
  finding 02 of a parallel interface review; the desktop-only review missed it
  by never testing landscape.
- **`useColumnVisibility` persisted the whole column map on first mount**, so
  any later change to a `defaultVisible` — including 1.4's — could never reach
  a user who had already opened the list. It now stores only explicit choices,
  under a versioned key, because the old full-map entries cannot be
  distinguished from deliberate ones.
- **The en/ar parity test was skipping 55 namespaces.** `flattenKeys` treated
  any object containing a message named `"other"` as a plural form set and
  stopped descending — `nav.*` among them. The catalogs turned out to be
  genuinely aligned, so tightening it cost nothing and the guard is now real.
- **Persons filed 32 nameless people under "N"** — the first letter of the
  placeholder "No name recorded", and a different letter in every locale.
- **`/welcome`** put the import path *above* the wizard, three cards deep with
  three headings all meaning "import", two of them hard-coded English on the
  app's onboarding screen.
- **A width-only `sm:inline` label** on the New person / New family buttons
  disagreed with the height-aware `isMobile` that sizes them, so a landscape
  phone rendered a 41px label inside a 40px icon button.

## 7. Deliberately still open

- **Arabic for the 95 new strings is machine-authored** and wants a native
  reviewer. Specific calls flagged during translation: the catalog is itself
  inconsistent about "label" (تسمية on page surfaces, تصنيف in the record
  layer — the new strings follow تسمية); "confederation" (الاتحاد القبلي) had
  no precedent at all; "inspector" is الفاحص in the tree and مفتش الكائن in
  charts.
- **`FamilyEditor.jsx` is almost entirely hard-coded English**, as are the
  field labels on Labels / DNA / Groups / Tribal affiliations. A second full
  editor that Arabic users see untranslated is a bigger job than this pass.
- **Seven duplicate-loader routes** (`/marriage-list` ≡ `/marriages`, …) mount
  two component instances for one screen. Converting them to aliases would
  drop query params for the same reason `/views/*` could not use `alias`.
- **`/events` renders all 879 rows** with no virtualization. Fine at this size;
  worth watching for the trees this app targets.
- **`.record-editor-read` hides `button`s wholesale**, which is why read mode
  can still orphan a label wherever a control is a button (`PersonPicker`,
  `DatePicker`). Two instances were patched; the durable fix is a
  `data-read-action` opt-in.
- **The `<select>` chevron is a hardcoded `#888c94`** data-URI, not a token, so
  it follows neither the theme nor the accent override.
