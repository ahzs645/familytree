/**
 * Left-pane sectioned person list for the Interactive Tree.
 * Groups persons alphabetically by last-name initial. Supports search filtering.
 *
 * The list is windowed (see `useWindowedList`): only the rows near the viewport
 * are in the DOM, with spacer divs standing in for the runs that are skipped.
 * Spacers rather than absolute positioning is what keeps the sticky group
 * headers, the section boxes and the row borders behaving exactly as before.
 */
import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { BdiText, LtrText } from '../BdiText.jsx';
import { compareStrings, getCurrentLocalization, graphemes, normalizeSearchText, searchTextForms, searchTokenVariants } from '../../lib/i18n.js';
import { personSearchHaystack } from '../../lib/personLineage.js';
import { hasRealName, localizeNoName, shortPersonId } from '../../lib/personDisplayName.js';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { lifeSpanLabel } from '../../models/index.js';
import { Gender } from '../../models/constants.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Input } from '../ui/Input.jsx';
import { cn } from '../../lib/utils.js';
import { ESTIMATED_ROW_HEIGHT, ESTIMATED_ROW_HEIGHT_COARSE, useWindowedList } from '../lists/useWindowedList.js';

// Sentinel group key — not a letter, so it can never collide with an initial.
const UNNAMED_GROUP = '\u0000unnamed';

function initialFor(person, localization) {
  const firstGrapheme = graphemes(person.lastName || person.fullName || '#')[0] || '#';
  // Honorific stripping must stay off here: it exists to drop title tokens from
  // a full name, and a bare "ا" or "د" is one of those tokens, so it returned
  // "" for every alef- and dal-initial name. The fallback then used the raw
  // character, splitting أ / إ / آ / ا into four sections of the same letter.
  const normalized = normalizeSearchText(firstGrapheme, localization, { stripHonorifics: false });
  return (normalized || firstGrapheme).toLocaleUpperCase(localization.locale);
}

export function PersonList({ persons, activeId, onPick, selection = null, onToggleSelect = null, visibleColumns = null, renderBadge = null, searchRowActions = null, groupBy = null }) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const showColumn = (key) => !visibleColumns || visibleColumns.has(key);
  const [query, setQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set());
  const deferredQuery = useDeferredValue(query);
  const localization = getCurrentLocalization();
  const localizationKey = `${localization.locale}|${localization.direction}|${localization.numberingSystem}|${localization.calendar}`;
  const queryText = deferredQuery.trim();

  const indexedPersons = useMemo(() => persons.map((person, index) => {
    const normalizedFields = {
      fullName: normalizeSearchText(person?.fullName || '', localization),
      firstName: normalizeSearchText(person?.firstName || '', localization),
      lastName: normalizeSearchText(person?.lastName || '', localization),
      lineageSearchText: normalizeSearchText(person?.lineageSearchText || '', localization),
      haystack: normalizeSearchText(personSearchHaystack(person), localization),
      haystackForms: searchTextForms(personSearchHaystack(person), localization),
    };
    return { person, index, normalizedFields };
  }), [persons, localizationKey]);

  const normalizedQuery = useMemo(() => normalizeSearchText(queryText, localization), [queryText, localizationKey]);
  const queryWords = useMemo(
    () => normalizedQuery.split(/[^\p{L}\p{N}@_-]+/u).filter(Boolean),
    [normalizedQuery]
  );
  const queryVariantGroups = useMemo(
    () => queryWords.map((word) => searchTokenVariants(word, localization)),
    [queryWords, localizationKey]
  );

  const sections = useMemo(() => {
    const filtered = queryWords.length
      ? indexedPersons
        .filter(({ normalizedFields }) => indexedPersonMatches(normalizedFields, normalizedQuery, queryVariantGroups))
        .map(({ person, index, normalizedFields }) => ({
          person,
          index,
          score: scoreIndexedPersonSearch(normalizedFields, queryWords),
        }))
        .sort((a, b) => {
          const scoreDiff = b.score - a.score;
          if (scoreDiff) return scoreDiff;
          const genderDiff = (a.person.gender === Gender.Male ? 0 : 1) - (b.person.gender === Gender.Male ? 0 : 1);
          return genderDiff || compareStrings(a.person.fullName, b.person.fullName, localization) || a.index - b.index;
        })
        .map(({ person }) => person)
      : persons;
    const groups = new Map();
    for (const p of filtered) {
      // Persons with no recorded name display a placeholder ("No name
      // recorded"), and keying off that string filed them all under N, wedged
      // between real surnames. Give them their own bucket instead.
      const raw = groupBy?.key === 'none'
        ? { key: 'all', label: '' }
        : groupBy?.getGroup
        ? groupBy.getGroup(p)
        : (hasRealName(p) ? initialFor(p, localization) : UNNAMED_GROUP);
      const descriptor = typeof raw === 'object' && raw
        ? { key: String(raw.key || 'unknown'), label: String(raw.label || t('lists.unknownGroup')) }
        : { key: String(raw || UNNAMED_GROUP), label: String(raw || t('lists.unknownGroup')) };
      if (!groups.has(descriptor.key)) groups.set(descriptor.key, { label: descriptor.label, rows: [] });
      groups.get(descriptor.key).rows.push(p);
    }
    const entries = [...groups.entries()].map(([key, group]) => [key, group.label, group.rows]);
    if (groupBy) return entries;
    return entries
      .map(([key, label, group]) => [key, label, queryWords.length ? group : group.sort((a, b) => compareStrings(a.fullName, b.fullName, localization))])
      .sort(([a], [b]) => {
        if (a === UNNAMED_GROUP) return b === UNNAMED_GROUP ? 0 : 1;
        if (b === UNNAMED_GROUP) return -1;
        return compareStrings(a, b, localization);
      });
  }, [persons, indexedPersons, normalizedQuery, queryWords, queryVariantGroups, localizationKey, groupBy, t]);

  const toggleGroup = (key) => setCollapsedGroups((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  const hasHeaders = groupBy?.key !== 'none';
  // Counts what the filter matched, not what the window rendered and not what
  // is expanded — that is the number a screen reader needs.
  const matchCount = useMemo(
    () => sections.reduce((sum, [, , group]) => sum + group.length, 0),
    [sections]
  );
  // A collapsed group contributes its header but no rows, which is exactly how
  // the windowing layout wants it described.
  const windowSections = useMemo(
    () => sections.map(([key, , group]) => ({
      key,
      rowIds: collapsedGroups.has(key) ? [] : group.map((p) => p.recordName),
    })),
    [sections, collapsedGroups]
  );
  const win = useWindowedList({
    sections: windowSections,
    hasHeaders,
    activeId,
    estimateRowHeight: isMobile ? ESTIMATED_ROW_HEIGHT_COARSE : ESTIMATED_ROW_HEIGHT,
  });
  const { scrollToTop } = win;

  // The filter changes the rows under the window; keeping the old offset would
  // land the user in the middle of a different result set.
  useEffect(() => {
    scrollToTop();
  }, [queryText, scrollToTop]);

  return (
    <div className="flex h-full flex-col border-e border-border bg-card">
      {/* `searchRowActions` shares this row rather than taking one of its own —
          on a phone the page's actions used to sit on a separate line above. */}
      <div className="flex items-center gap-2 border-b border-border p-2.5">
        <Input
          dir="auto"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('persons.searchPlaceholder')}
          className="h-10 min-w-0 flex-1"
        />
        {searchRowActions}
      </div>
      {/* Only a slice of the rows is in the DOM, so the count a screen reader
          would infer from the tree is wrong. State it instead — and because it
          is a live region it also announces the result count as the user
          types. */}
      <div className="sr-only" role="status" aria-live="polite">
        {t('lists.rowsOfTotal', { count: matchCount, total: persons.length })}
      </div>
      <div ref={win.scrollRef} data-list-viewport="persons" className="flex-1 overflow-auto">
        {win.slice.sections.map((sectionSlice) => {
          const [key, label, group] = sections[sectionSlice.index];
          if (!sectionSlice.rendered) {
            return <div key={key} aria-hidden="true" style={{ height: `${sectionSlice.height}px` }} />;
          }
          const collapsed = collapsedGroups.has(key);
          const groupLabel = key === UNNAMED_GROUP ? t('persons.unnamedGroup') : label;
          return (
          <div key={key}>
            {hasHeaders ? <button
              type="button"
              ref={win.headerRef}
              onClick={() => toggleGroup(key)}
              aria-expanded={!collapsed}
              className="sticky top-0 z-[5] flex w-full items-center gap-2 border-b border-border bg-muted px-3 py-1.5 text-start text-xs font-semibold tracking-wide text-muted-foreground"
            >
              <span aria-hidden="true">{collapsed ? '▸' : '▾'}</span>
              <span className="min-w-0 flex-1 truncate">{groupLabel}</span>
              <span>{group.length}</span>
            </button> : null}
            {!collapsed && (
            /* `aria-setsize` on each item is the part that windowing makes
               load-bearing: without it assistive tech counts the handful of
               rendered children and announces "item 3 of 12" inside an 836-row
               list. */
            <div role="list" aria-label={hasHeaders ? groupLabel : undefined}>
            {sectionSlice.blocks.map((block, blockIndex) => {
              if (block.type === 'gap') {
                return <div key={`gap-${blockIndex}`} aria-hidden="true" style={{ height: `${block.height}px` }} />;
              }
              const p = group[block.index];
              if (!p) return null;
              const isSelected = selection?.has(p.recordName);
              const isActive = p.recordName === activeId;
              return (
                <div
                  key={p.recordName}
                  role="listitem"
                  aria-setsize={group.length}
                  aria-posinset={block.index + 1}
                >
                <div
                  // The windowing ref lives on the focusable element, not the
                  // listitem wrapper: it is both what gets measured (the
                  // wrapper adds no box of its own) and what gets focused when
                  // keyboard navigation lands on an unrendered row.
                  ref={win.rowRef(p.recordName)}
                  // A row is the only way into a person on mobile, so it has to
                  // be a real control: focusable, Enter/Space activated, and
                  // announced as a button rather than as anonymous text.
                  role="button"
                  // Roving tab index: 836 tab stops was never usable, and with
                  // windowing Tab cannot reach an unrendered row at all. Arrow
                  // keys move between rows instead (see onKeyDown).
                  tabIndex={win.rowTabIndex(p.recordName)}
                  aria-current={isActive ? 'true' : undefined}
                  onFocus={() => win.onRowFocus(p.recordName)}
                  onKeyDown={(event) => {
                    if (win.onRowKeyDown(p.recordName, event)) return;
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    onPick(p.recordName);
                  }}
                  onClick={(event) => {
                    if (onToggleSelect && (event.metaKey || event.ctrlKey || event.shiftKey)) {
                      onToggleSelect(p.recordName, { range: event.shiftKey });
                      return;
                    }
                    onPick(p.recordName);
                  }}
                  className={cn(
                    'cursor-pointer border-b border-border border-s-[3px] px-3 py-2',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                    isActive
                      ? 'border-s-primary bg-secondary'
                      : isSelected
                        ? 'border-s-primary/50 bg-primary/[0.08]'
                        : 'border-s-transparent bg-transparent hover:bg-muted',
                    isMobile && 'min-h-11',
                    onToggleSelect ? 'flex items-center gap-2' : 'block'
                  )}
                >
                  {onToggleSelect ? (
                    <input
                      type="checkbox"
                      checked={!!isSelected}
                      onClick={(event) => event.stopPropagation()}
                      onChange={(event) => onToggleSelect(p.recordName, { range: event.nativeEvent?.shiftKey })}
                      aria-label={`${t('common.select')} ${p.fullName}`}
                      className="h-[18px] w-[18px] shrink-0"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    {showColumn('fullName') ? (
                      <div className="flex min-w-0 items-center gap-1.5 text-sm text-foreground">
                        <span className="min-w-0 overflow-hidden text-ellipsis"><BdiText>{localizeNoName(p.fullName)}</BdiText></span>
                        {renderBadge ? renderBadge(p) : null}
                      </div>
                    ) : null}
                    {showColumn('lifespan') && (p.birthDate || p.deathDate) ? (
                      <div className="text-xs text-muted-foreground">
                        <LtrText>{lifeSpanLabel(p)}</LtrText>
                      </div>
                    ) : null}
                    {showColumn('gender') && p.genderLabel ? <div className="text-xs text-muted-foreground">{p.genderLabel}</div> : null}
                    {showColumn('birthDate') && p.birthDate ? <div className="text-xs text-muted-foreground"><LtrText>{p.birthDate}</LtrText></div> : null}
                    {showColumn('deathDate') && p.deathDate ? <div className="text-xs text-muted-foreground"><LtrText>{p.deathDate}</LtrText></div> : null}
                    {showColumn('cemetery') && p.cemetery ? <div className="text-xs text-muted-foreground">{p.cemetery}</div> : null}
                    {showColumn('recordId') ? <div className="text-2xs text-muted-foreground">{p.recordName}</div> : null}
                    {showColumn('private') && p.private ? <div className="text-2xs font-semibold text-interactive">{t('lists.columnLabels.private')}</div> : null}
                    {/* Disambiguate otherwise-identical nameless rows: when there is
                        no real name, no dates, and no patrilineal tail to show,
                        surface the record id so 800+ rows aren't indistinguishable. */}
                    {!hasRealName(p) && !(p.birthDate || p.deathDate) && !p.arabicPatrilinealName ? (
                      <div className="text-xs text-muted-foreground">
                        {shortPersonId(p.recordName)}
                      </div>
                    ) : null}
                    {/* Reads as a continuation of the name above it: no forced
                        direction, so the line starts where every other line in
                        the row starts — left in an LTR list, right in an RTL
                        one. <BdiText> is a `<bdi dir="auto">`, which keeps the
                        mixed Arabic/Latin run from reordering its neighbours
                        while still shaping itself correctly. */}
                    {showColumn('arabicPatrilinealName') && !p.nameIsPatrilineal && (p.arabicPatrilinealTail || p.arabicPatrilinealName) ? (
                      <div className="text-xs text-muted-foreground">
                        <BdiText>{p.arabicPatrilinealTail || p.arabicPatrilinealName}</BdiText>
                      </div>
                    ) : null}
                    {showColumn('outsideFamily') && p.outsideFamily ? (
                      <div className="text-2xs font-semibold text-interactive">{t('persons.outsideFamily')}</div>
                    ) : null}
                    {showColumn('bookmarked') && p.bookmarked ? (
                      <div className="text-2xs font-semibold text-interactive">★ {t('persons.bookmarked')}</div>
                    ) : null}
                    {showColumn('startPerson') && p.startPerson ? (
                      <div className="text-2xs font-semibold text-interactive">✓ {t('persons.startPerson')}</div>
                    ) : null}
                  </div>
                </div>
                </div>
              );
            })}
            </div>
            )}
          </div>
          );
        })}
        {sections.length === 0 && (
          <div className="p-5 text-sm text-muted-foreground">{t('common.noMatches')}</div>
        )}
      </div>
    </div>
  );
}

export default PersonList;

function scoreIndexedPersonSearch(fields, words) {
  let score = 0;
  const weightedFields = [
    { value: fields.fullName, weight: 450 },
    { value: fields.firstName, weight: 500 },
    { value: fields.lineageSearchText, weight: 220 },
    { value: fields.lastName, weight: 120 },
  ];

  for (const word of words) {
    let best = 0;
    for (const field of weightedFields) {
      if (!field.value) continue;
      if (field.value === word) best = Math.max(best, field.weight + 120);
      else if (field.value.startsWith(word)) best = Math.max(best, field.weight + 60);
      else if (field.value.includes(word)) best = Math.max(best, field.weight);
    }
    score += best;
  }

  const queryNorm = words.join(' ');
  if (fields.lineageSearchText.startsWith(queryNorm)) score += 800;
  else if (fields.lineageSearchText.includes(queryNorm)) score += 500;
  return score;
}

function indexedPersonMatches(fields, normalizedQuery, queryVariantGroups) {
  if (!normalizedQuery) return true;
  if (fields.haystackForms.some((form) => form.includes(normalizedQuery))) return true;
  return queryVariantGroups.every((variants) => (
    variants.some((variant) => fields.haystackForms.some((form) => form.includes(variant)))
  ));
}
