/**
 * The list-and-record page: Places, Sources, Events, Stories, to-dos…
 *
 * Desktop: header, list on one side, the picked record on the other. Phone: the
 * list is the page; picking a row replaces it with the record and a way back.
 *
 * With `title` it draws the page header too:
 *   title, total      page name and the count before any filter
 *   filters           controls for the Filters menu; `filterCount` of them are
 *                     on, `onResetFilters` clears them
 *   menuItems, menuSections   entries for the "…" menu
 *   exportColumns, exportName   adds CSV / JSON export to that menu
 *   primaryAction     { label, icon, onClick }. On a phone, creating a record
 *                     also opens it.
 * Without `title` the page keeps its own header and this is only the two panes
 * (`toolbar` then sits under the search field).
 *
 *   searchText(item)  what the search field looks at. Pass it: the fallback is
 *                     the raw record, which matches field names and ids too.
 *   notice            one line above the rows: what a list-wide action did
 *   openRequest       change this to open the record pane on a phone (a deep
 *                     link, a record just created)
 *
 * The list pane is windowed (see `useWindowedList`): above ~80 rows only the
 * slice near the viewport is in the DOM, with spacer divs standing in for the
 * skipped runs. Spacers rather than absolute positioning keeps the sticky group
 * headers and the row chrome behaving exactly as they did unwindowed; below the
 * threshold nothing changes at all.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ListChecks } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { Button } from '../ui/Button.jsx';
import { EmptyState } from '../ui/EmptyState.jsx';
import { cn } from '../../lib/utils.js';
import { getCurrentLocalization, matchesSearchText } from '../../lib/i18n.js';
import { sectionRows } from '../../lib/listGrouping.js';
import { FiltersMenu } from '../lists/FiltersMenu.jsx';
import { ListHeader, ListSearch, listSummary } from '../lists/ListHeader.jsx';
import { ListActionsMenu } from '../lists/ListReportWorkbench.jsx';
import { GroupHeader } from '../lists/SortableListTable.jsx';
import { ESTIMATED_ROW_HEIGHT, ESTIMATED_ROW_HEIGHT_COARSE, useWindowedList } from '../lists/useWindowedList.js';

/** The id a caller's row is keyed and picked by. */
const rowId = (item) => item.recordName || item.id;

export function MasterDetailList({
  items,
  activeId,
  onPick,
  renderRow,
  placeholder,
  searchText = null,
  detail,
  detailHeader = null,
  emptyTitle,
  emptyHint,
  emptyIcon,
  emptyAction = null,
  selection = null,
  bulkBar = null,
  toolbar = null,
  groupBy = null,
  title = null,
  total,
  filters = null,
  filterCount = 0,
  onResetFilters = null,
  menuItems = [],
  menuSections = [],
  exportColumns = null,
  exportName,
  primaryAction = null,
  openRequest = null,
  notice = null,
}) {
  const { t } = useTranslation();
  const searchLabel = placeholder ?? t('common.search');
  const [query, setQuery] = useState('');
  const [mobileView, setMobileView] = useState(openRequest ? 'detail' : 'list');
  const [selecting, setSelecting] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set());
  const isMobile = useIsMobile();
  const localization = getCurrentLocalization();

  useEffect(() => {
    if (openRequest) setMobileView('detail');
  }, [openRequest]);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return items;
    if (searchText) return items.filter((item) => matchesSearchText(searchText(item), q));
    const lower = q.toLowerCase();
    return items.filter((item) => JSON.stringify(item).toLowerCase().includes(lower));
  }, [items, query, searchText]);

  const handlePick = (id) => {
    onPick(id);
    if (isMobile) setMobileView('detail');
  };
  const sections = useMemo(
    () => sectionRows(filtered, groupBy?.getGroup, t('lists.unknownGroup')),
    [filtered, groupBy, t]
  );
  const toggleGroup = (key) => setCollapsedGroups((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  const windowSections = useMemo(
    () => sections.map((section) => ({
      key: section.key,
      // A collapsed group keeps its header but contributes no rows.
      rowIds: collapsedGroups.has(section.key) ? [] : section.rows.map(rowId),
    })),
    [sections, collapsedGroups]
  );
  const win = useWindowedList({
    sections: windowSections,
    hasHeaders: Boolean(groupBy),
    activeId,
    estimateRowHeight: isMobile ? ESTIMATED_ROW_HEIGHT_COARSE : ESTIMATED_ROW_HEIGHT,
  });
  const { scrollToTop } = win;

  // Searching swaps the rows out from under the window; holding the old offset
  // would drop the user into the middle of a different result set.
  useEffect(() => {
    scrollToTop();
  }, [query, scrollToTop]);

  const showList = !isMobile || mobileView === 'list';
  const showDetail = !isMobile || mobileView === 'detail';
  // On a desktop list the checkboxes are always there. On a phone they cost a
  // sixth of every row, so they wait until the user asks to select.
  const showChecks = Boolean(selection) && (!isMobile || selecting);
  const stopSelecting = () => {
    selection?.clear?.();
    setSelecting(false);
  };

  const searchActive = Boolean(query.trim());
  const resetAll = searchActive || (filterCount > 0 && onResetFilters)
    ? () => { setQuery(''); onResetFilters?.(); }
    : null;

  const search = <ListSearch value={query} onChange={setQuery} label={searchLabel} />;
  const filtersMenu = filters ? (
    <FiltersMenu showLabel={!isMobile} activeCount={filterCount} onReset={onResetFilters}>{filters}</FiltersMenu>
  ) : null;
  const selectItem = selection && isMobile && !selecting
    ? { key: 'select', label: t('lists.selectMode'), icon: ListChecks, onSelect: () => setSelecting(true) }
    : null;
  const pageItems = [...menuItems, selectItem].filter(Boolean);
  const menu = pageItems.length || menuSections.length || exportColumns ? (
    <ListActionsMenu
      title={title}
      filename={exportName}
      rows={filtered}
      columns={exportColumns || []}
      items={pageItems}
      sections={menuSections}
    />
  ) : null;
  const opening = (action) => (action && !React.isValidElement(action) && action.onClick
    ? {
      ...action,
      onClick: async () => {
        const result = await action.onClick();
        if (result !== false && action.opensRecord !== false) setMobileView('detail');
      },
    }
    : action);
  const wrappedPrimary = opening(primaryAction);
  const wrappedEmpty = opening(emptyAction);
  const showSelectionBar = selection && bulkBar && (selection.count > 0 || (isMobile && selecting));

  // With no records at all there is nothing to search, filter or export: the
  // page is its empty state, with the one action that ends it.
  const blank = Boolean(title) && !items.length && !resetAll;

  return (
    <div className="flex h-full flex-col">
      {title && !(isMobile && !showList) ? (
        <ListHeader
          title={title}
          summary={blank ? null : listSummary(t, filtered.length, total ?? items.length, localization)}
          search={isMobile && !blank ? search : null}
          filters={blank ? null : filtersMenu}
          menu={blank && !menuItems.length && !menuSections.length ? null : menu}
          primaryAction={blank && emptyAction ? null : wrappedPrimary}
        />
      ) : null}
      {blank ? (
        <EmptyState icon={emptyIcon} title={emptyTitle || t('lists.noRows')} description={emptyHint} action={wrappedEmpty} />
      ) : (
      <div className="flex min-h-0 flex-1">
      {showList && (
        <aside
          className={cn(
            'flex flex-col text-card-foreground',
            isMobile ? 'w-full' : 'w-[min(320px,40vw)] flex-shrink-0 border-e border-border bg-card'
          )}
        >
          {title && isMobile ? null : (
            <div className="flex flex-wrap items-center gap-2 p-2.5">
              {search}
              {title ? null : menu}
              {toolbar ? <div className="flex w-full flex-wrap items-center gap-2">{toolbar}</div> : null}
            </div>
          )}
          {/* Only a slice of a long list is in the DOM, so state the count
              instead of leaving a screen reader to infer it. */}
          <div className="sr-only" role="status" aria-live="polite">
            {t('lists.rowsOfTotal', { count: filtered.length, total: items.length })}
          </div>
          {notice ? <p role="status" className="px-4 pb-2 text-xs text-muted-foreground">{notice}</p> : null}
          {showSelectionBar ? (
            <div className="px-2.5 pb-2">
              {React.isValidElement(bulkBar) && isMobile ? React.cloneElement(bulkBar, { onDone: stopSelecting }) : bulkBar}
            </div>
          ) : null}
          <div ref={win.scrollRef} data-list-viewport="master-detail" className="flex-1 overflow-auto">
            {filtered.length === 0 ? (
              resetAll ? (
                <EmptyState
                  icon={emptyIcon}
                  className="min-h-0"
                  title={t('lists.noMatchesTitle')}
                  description={t('lists.noMatchesHint')}
                  action={{ label: t('lists.clearFilters'), onClick: resetAll }}
                />
              ) : (
                <EmptyState icon={emptyIcon} className="min-h-0" title={emptyTitle || t('lists.noRows')} description={emptyHint} action={wrappedEmpty} />
              )
            ) : (
              win.slice.sections.map((sectionSlice) => {
                const section = sections[sectionSlice.index];
                if (!sectionSlice.rendered) {
                  return <div key={section.key} aria-hidden="true" style={{ height: `${sectionSlice.height}px` }} />;
                }
                const collapsed = collapsedGroups.has(section.key);
                return (
                <React.Fragment key={section.key}>
                {groupBy ? (
                  <GroupHeader
                    buttonRef={win.headerRef}
                    section={section}
                    collapsed={collapsed}
                    onToggle={() => toggleGroup(section.key)}
                    localization={localization}
                    className={cn('px-4', !isMobile && 'bg-card')}
                  />
                ) : null}
                {/* `aria-setsize` per item is what keeps the announced count
                    honest once only a slice of the rows is in the DOM. The
                    header stays outside this element so its sticky containing
                    block is still the scroller, exactly as before. */}
                {!collapsed && (
                <div role="list" aria-label={groupBy ? section.label : undefined}>
                {sectionSlice.blocks.map((block, blockIndex) => {
                if (block.type === 'gap') {
                  return <div key={`gap-${blockIndex}`} aria-hidden="true" style={{ height: `${block.height}px` }} />;
                }
                const it = section.rows[block.index];
                if (!it) return null;
                const itemId = rowId(it);
                // Name the row checkbox after the row's own rendered content.
                // renderRow is caller-supplied and each caller derives its
                // display name differently (placeSummary, sourceSummary, …), so
                // pointing at the rendered node is both simpler and more
                // accurate than guessing at field names — and it stays correct
                // when a caller changes what it renders.
                const rowLabelId = `mdl-row-${String(itemId).replace(/[^\w-]/g, '_')}`;
                return (
                  <div
                    key={itemId}
                    role="listitem"
                    aria-setsize={section.rows.length}
                    aria-posinset={block.index + 1}
                  >
                  <div
                    // The windowing ref lives on the focusable element, not the
                    // listitem wrapper: it is what gets measured (the wrapper
                    // adds no box of its own) and what gets focused when
                    // keyboard navigation lands on an unrendered row.
                    ref={win.rowRef(itemId)}
                    onClick={() => (selecting && showChecks ? selection.toggle(itemId) : handlePick(itemId))}
                    onFocus={() => win.onRowFocus(itemId)}
                    onKeyDown={(event) => {
                      // Arrow keys walk the list; with a roving tab index (and
                      // with windowing) Tab cannot reach every row.
                      if (win.onRowKeyDown(itemId, event)) return;
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        if (selecting && showChecks) selection.toggle(itemId);
                        else handlePick(itemId);
                      }
                    }}
                    role="button"
                    tabIndex={win.rowTabIndex(itemId)}
                    aria-current={itemId === activeId ? 'true' : undefined}
                    className={cn(
                      'mx-1.5 cursor-pointer rounded-md px-2.5 py-2',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                      isMobile && 'min-h-11',
                      showChecks && 'flex items-center gap-2.5',
                      itemId === activeId && !isMobile
                        ? 'bg-selected'
                        : showChecks && selection.isSelected(itemId) ? 'bg-selected/50' : 'hover:bg-muted'
                    )}
                  >
                    {showChecks ? (
                      <input
                        type="checkbox"
                        checked={selection.isSelected(itemId)}
                        onClick={(event) => event.stopPropagation()}
                        onChange={(event) => selection.toggle(itemId, { range: event.nativeEvent?.shiftKey })}
                        aria-labelledby={rowLabelId}
                        className="flex-shrink-0"
                      />
                    ) : null}
                    <div id={rowLabelId} className="min-w-0 flex-1">{renderRow(it)}</div>
                  </div>
                  </div>
                );
                })}
                </div>
                )}
                </React.Fragment>
                );
              })
            )}
          </div>
        </aside>
      )}
      {showDetail && (
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {isMobile && (
            <div className="flex-shrink-0 px-2 pt-1">
              <Button variant="ghost" size="md" onClick={() => setMobileView('list')} className="px-2 text-interactive">
                <ArrowLeft size={18} aria-hidden="true" className="rtl:rotate-180" />
                {title || t('common.back')}
              </Button>
            </div>
          )}
          {/* Optional pinned header (e.g. title + save + section nav) that
              stays put while the detail body scrolls underneath it. */}
          {detailHeader && <div className="flex-shrink-0">{detailHeader}</div>}
          <div className="min-h-0 flex-1 overflow-auto">
            {detail || (items.length ? <p className="p-10 text-sm text-muted-foreground">{t('editor.pickRecord')}</p> : null)}
          </div>
        </div>
      )}
      </div>
      )}
    </div>
  );
}

export default MasterDetailList;
