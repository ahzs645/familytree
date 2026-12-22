# Interface review — mobile and desktop — 2026-08-10

Target: the app on this branch, served by `vite dev` on `127.0.0.1:3000`.

Dataset: a generated GEDCOM 5.5.1 fixture (203 persons, 57 families, 5 sources,
3 repositories, 879 person events) imported through the `?url=` deep link, so
every route had real content. 1,871 records total. Dates are in the canonical
GEDCOM `DD MMM YYYY` form — that turns out to matter, see §6.

Method: Chromium via Playwright at two viewports —

| | width × height | DPR | touch |
|---|---|---|---|
| Desktop | 1440 × 900 | 1 | no |
| Phone | 390 × 844 | 3 | yes |

85 routes crawled at each, plus interaction passes (open a person, nav drawer,
filter sheet, search, reports, landscape), dark mode, Arabic/RTL, and the widths
either side of the 768 px layout switch (767 / 768 / 820 / 1024 / 1280). Every
number below was measured in the browser, not estimated.

**Headline:** no route overflows horizontally at either viewport —
`documentElement.scrollWidth === clientWidth` on all 85 routes, both sizes. The
responsive work already done holds up. What is left is a small number of
specific defects, two of which make a screen unusable.

---

## 1. Interactive tree: the control bar covers the zoom cluster on every phone

`src/components/interactive/ThreeDTreeView.jsx:207`

The top-left control bar reserves room for the zoom cluster with
`max-w-[calc(100%-148px)]`, and the comment above it says the cluster is
"≈110px wide at inset 12px". Measured, it is 146 px wide and sits at
`end-3` (12 px), so it occupies 158 px from the right edge and needs a 170 px
reservation once the 12 px gap is counted. The bar therefore runs 22 px too far:

| viewport | left bar right edge | zoom cluster left edge | overlap |
|---|---|---|---|
| 360 × 780 | 224 px | 202 px | **22 px** |
| 390 × 844 | 254 px | 232 px | **22 px** |
| 430 × 932 | 294 px | 272 px | **22 px** |

The left bar has the higher stacking context (`z-[22]`, and it is painted
later), so the `+` button is partly behind it on every phone width tested. The
overlap is constant because both are anchored to opposite edges.

Fix: `max-w-[calc(100%-170px)]`, or measure the cluster and set the reservation
from it rather than from a constant that has drifted from the real width.

## 2. Landscape phone drops into the desktop layout, and it does not fit

`src/lib/useIsMobile.js` switches on `(max-width: 767px)` alone. A phone in
landscape is 844 × 390, so it gets the desktop shell — a 280 px sidebar and the
full desktop toolbar — inside 390 px of height. Measured on `/persons` at
844 × 390:

- The first person row starts at **y = 496 px** in a **390 px** viewport. Not one
  row is visible. `fullyVisibleRows: 0`, also at 932 × 430 and 780 × 360.
- The sidebar is taller than the viewport, so its footer paints over the nav
  list: `document.elementFromPoint()` on the centre of the **Persons** nav link
  returns the **English** language `<button>`. The link is unclickable.
- The page title collides with the toolbar — "Persons / 203 of 203" wraps to
  three lines underneath the **New person** button.

`/tree` in landscape is the same story from the other direction: the floating
control panel is 258 px tall in a 390 px viewport — **66 % of the screen** — and
sits centred over the canvas it controls (20–29 % in portrait, see §3).

Fix: gate the layout switch on height as well as width, e.g. treat
`(max-width: 767px) or (max-height: 500px)` as the mobile shell. That single
change addresses the row visibility, the sidebar overlap, and the title
collision together.

## 3. The tree's floating panels eat the canvas on phones

`ThreeDTreeView.jsx:274`. The bottom control panel, measured:

| viewport | panel height | share of viewport |
|---|---|---|
| 390 × 844 | 182 px | 22 % |
| 360 × 780 | 228 px | **29 %** |
| 430 × 932 | 182 px | 20 % |
| 844 × 390 | 258 px | **66 %** |

Combined with the 146 px-tall wrapped top bar from §1, roughly 40 % of a 390 px
phone screen is chrome on the one route whose entire purpose is the canvas
underneath it. The panel has no collapsed state on small screens — the `Nav`
button inside it toggles other things, not the panel itself.

## 4. Row checkboxes are 24 × 24 px, and half of them have no accessible name

Measured across the list routes at 390 px: every row-select checkbox is
**24 × 24 CSS px**, against the 44 × 44 iOS / 48 × 48 Android minimum. Inline
row links (**Open person**, **Open family** on `/marriages`, `/anniversaries`,
`/person-analysis`, `/plausibility-list`) measure 14–16 px tall.

The primary action is unaffected — tapping the row itself opens the record, and
that target is full-width — so this is a precision problem for multi-select and
for the secondary links, not a dead end.

Accessibility, and this one is a real gap: `/persons` labels its checkboxes
properly (`aria-label="Select Albert Hollingsworth"`), but `/events` renders
**879 checkboxes with no accessible name at all** — no `aria-label`, no `title`,
no associated `<label>`. Same pattern on `/family-events`, `/world-history`,
`/subtree`. A screen reader gets 879 anonymous checkboxes.

## 5. The Arabic patrilineal chain renders in the English interface, right-aligned

`src/components/interactive/PersonList.jsx:213`

```jsx
{showColumn('arabicPatrilinealName') && p.arabicPatrilinealName && !p.nameIsPatrilineal ? (
  <div className="text-xs text-muted-foreground [direction:rtl] text-start">
```

The direction is hard-coded to RTL and is not gated on the active locale. In
`src/routes/Persons.jsx:42` the column has no `defaultVisible: false`, so it is
on by default. The result in an English tree: every row gets a second line that
jumps to the right edge and reads right-to-left —
`بنت Frederick بن Samuel بن Edward بن Walter` — under a left-aligned Latin name.
The same line in Arabic looks correct and belongs there.

This is the one finding where mobile and desktop behave identically, and where
the fix is a product decision rather than a layout tweak. Either gate the column
on an Arabic locale (or on the tree actually using patronymics), or default it
off, or render it in the document direction when the interface is LTR.

## 6. Statistics reads the day as the year

Two copies of the same helper — `src/lib/genealogyMetrics.js:9`
(`parseMetricYear`) and `src/lib/statistics.js:129` (`metricYear`) — extract the
year with `/-?\d{1,4}/`, the *first* run of one to four digits. For a
GEDCOM-canonical `16 JUL 1798` that matches `16`.

Everything on `/statistics` that depends on a year is consequently wrong, and
visibly so on the page:

| shown | actual data |
|---|---|
| Births by century: **"1th c." — 203** | births span 1798–1997, i.e. three centuries |
| Average lifespan: **9 yrs** (n = 36) | fixture lifespans are 52–92 years; 78 persons have a death date |
| Probably living: **0** | 125 persons have no death date, many born after 1960 |

The app already has a correct parser — `parseEventDate()` in
`src/utils/formatDate.js`, used by `vitalFormat.js` for every date the UI
displays, which is why the same records render `1953 –` correctly in the list
two clicks away. Verified side by side:

```
"16 JUL 1798"    parseEventDate → 1798    /-?\d{1,4}/ → 16
"28 MAY 1798"    parseEventDate → 1798    /-?\d{1,4}/ → 28
"13 JUN 2009"    parseEventDate → 2009    /-?\d{1,4}/ → 13
```

Worth noting how narrow the defect is: the codebase has seven year extractors,
and the other five are all fine on day-first dates —
`duplicates.js:82`, `listData.js:23`, `plausibility.js:16`,
`researchCompleteness.js:286` use `/(\d{4})/`; `familyGraph.js:97` uses
`/\b([12]\d{3}|20\d{2})\b/`; `search.js:448` uses `/-?\d{3,4}/`. Only the
`{1,4}` pair is wrong, and only Statistics and its downstream consumers
(`StatisticsChart.jsx`, `chartData/statisticsBuilder.js`,
`chartData/distributionBuilder.js`, `reports/builders/personReports.js`,
`reports/builders/analysisReports.js`) are affected.

Fix: delete both copies and call `parseEventDate`.

## 7. `"{century}th c."` hardcodes the ordinal suffix

`src/locales/en.json:3754`. Renders "1th c." today; with §6 fixed it would
render "21th c." and "2th c." Needs an ordinal rule (`st`/`nd`/`rd`/`th`), or
`Intl.PluralRules` with `type: 'ordinal'` if this should localize.

## 8. Toolbar stacking pushes content below the fold

`/events` at 390 px puts **five** control rows above the first data row: a scope
select, a `+ Person event` / `+ Family event` pair, search, smart filter + sort
profile, and group by + columns. On `/marriages` the labels sit left while the
controls are pushed right by `ms-auto`, so each row has a different left edge
and a wide empty gutter — the rows read as ragged rather than as a group.

Those `ms-auto` clusters are also the only elements measuring wider than the
viewport: 394 px at 390 px on `/facts`, `/anniversaries`,
`/distinctive-persons`, `/person-analysis`. Four pixels, clipped rather than
scrolled, so nothing is lost — but it is the seam to pull if these get another
control.

Desktop is not immune. On `/persons` at 1440 × 900 the first row starts at
**y = 364 px**, 40 % of the viewport, largely because the "Relationships
relative to" panel is expanded by default and is 110 px tall for a control most
sessions never touch.

## 9. Smaller things

- **Charts on an ancestor-less person.** Opening `/charts` picks the root person
  and the default Ancestor type, which draws 30 empty **"No name recorded"**
  boxes four generations deep. On the phone the right-hand column is clipped at
  the viewport edge. An ancestor chart of someone with no recorded ancestors
  should say so rather than draw the empty lattice.
- **Dark mode checkbox contrast.** Unchecked row checkboxes render as a dark
  fill with a low-contrast border on the dark surface; they are hard to see as
  controls. Everything else in dark mode reads well.
- **RTL is in good shape.** Arabic mirrors the shell, the list, the toolbars and
  the nav drawer correctly at both viewports, with no overflow.
- **Maps have no network-failure state.** The basemap style is fetched from
  `basemaps.cartocdn.com`; that host was unreachable from this sandbox, and the
  seven map-bearing routes logged `AJAXError: Failed to fetch` with nothing said
  in the UI. The *empty-data* states are good ("No coordinates available…"), so
  in this run the page still looked explained — but a user with coordinates and
  a blocked CDN would get a blank rectangle. Environmental here, not reproduced
  against a reachable CDN.
- **No list virtualization.** `/events` puts all 879 rows in the DOM at once
  (203 on `/persons`). Fine at fixture size; worth watching for the 800+ person
  trees this app targets.

---

## What was verified as working

Recorded so it does not get re-reported:

- No horizontal overflow on any of the 85 routes, at either viewport.
- The mobile detail flow works: tapping a person swaps the list for a detail
  pane with **Back to list**, **Open in Tree**, **Open Editor**.
- Sort, filter, smart filter, group by and the reference-person picker are all
  reachable on the phone through the sliders button — moving them off the phone
  toolbar did not strand them.
- The nav drawer, its collapsible groups, the theme toggle and the language
  picker all work at 390 px.
- Dark mode and Arabic/RTL render correctly across the routes sampled.
- No console errors on any route except the map basemap fetch noted above.
- No icon-only button anywhere in the sampled routes is missing an accessible
  name.

## Suggested order

1. §2 landscape layout switch — a phone turned sideways currently shows zero rows.
2. §1 tree toolbar overlap — 22 px, one constant, breaks a control on every phone.
3. §6 Statistics year parsing — the page shows confidently wrong numbers.
4. §5 patronymic direction — decide the product rule, then implement.
5. §4 checkbox labels on `/events` and friends; then the 24 px targets.
6. §7, §8, §9 as cleanup.
