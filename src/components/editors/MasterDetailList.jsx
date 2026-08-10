/**
 * Generic two-pane master/detail layout used by Places, Sources, Media, Events.
 * Left pane: search + list rows. Right pane: children (detail view).
 * On mobile (<768px) collapses to single pane; selecting an item pushes detail.
 *
 * The left pane is windowed (see `useWindowedList`): above ~80 rows only the
 * slice near the viewport is in the DOM, with spacer divs standing in for the
 * skipped runs. Spacers rather than absolute positioning keeps the sticky group
 * headers and the row chrome behaving exactly as they did unwindowed; below the
 * threshold nothing changes at all, which is what keeps the small callers
 * (/labels, /todos, /person-groups…) risk-free.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { Input } from '../ui/Input.jsx';
import { Button } from '../ui/Button.jsx';
import { cn } from '../../lib/utils.js';
import { sectionRows } from '../../lib/listGrouping.js';
import { ESTIMATED_ROW_HEIGHT, ESTIMATED_ROW_HEIGHT_COARSE, useWindowedList } from '../lists/useWindowedList.js';

/** The id a caller's row is keyed and picked by. */
const rowId = (item) => item.recordName || item.id;

export function MasterDetailList({ items, activeId, onPick, renderRow, placeholder, detail, detailHeader = null, emptyTitle, emptyHint, selection = null, bulkBar = null, toolbar = null, groupBy = null }) {
  const { t } = useTranslation();
  const searchLabel = placeholder ?? t('common.search');
  const [query, setQuery] = useState('');
  const [mobileView, setMobileView] = useState('list');
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set());
  const isMobile = useIsMobile();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) => {
      const s = JSON.stringify(it).toLowerCase();
      return s.includes(q);
    });
  }, [items, query]);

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

  return (
    <div className="flex h-full">
      {showList && (
        <aside
          className={cn(
            'bg-card text-card-foreground flex flex-col',
            isMobile ? 'w-full' : 'w-[300px] border-e border-border flex-shrink-0'
          )}
        >
          <div className="p-2.5 border-b border-border">
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchLabel}
              aria-label={searchLabel}
            />
            <div className="text-muted-foreground text-xs mt-1.5">
              {t('lists.rowsOfTotal', { count: filtered.length, total: items.length })}
            </div>
            {toolbar ? <div className="mt-2 flex flex-wrap items-center gap-2">{toolbar}</div> : null}
          </div>
          {bulkBar ? <div className="px-2.5 py-2 border-b border-border">{bulkBar}</div> : null}
          <div ref={win.scrollRef} data-list-viewport="master-detail" className="flex-1 overflow-auto">
            {filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center px-6 py-12">
                <div className="text-sm font-semibold text-foreground">
                  {emptyTitle || t('lists.noRows')}
                </div>
                {emptyHint && (
                  <div className="text-xs text-muted-foreground mt-1">
                    {emptyHint}
                  </div>
                )}
              </div>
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
                  <button
                    type="button"
                    ref={win.headerRef}
                    onClick={() => toggleGroup(section.key)}
                    aria-expanded={!collapsed}
                    className="sticky top-0 z-[5] flex w-full items-center gap-2 border-b border-border bg-muted px-3 py-1.5 text-start text-xs font-semibold text-muted-foreground"
                  >
                    <span aria-hidden="true">{collapsed ? '▸' : '▾'}</span>
                    <span className="min-w-0 flex-1 truncate">{section.label}</span>
                    <span>{section.rows.length}</span>
                  </button>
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
                    onClick={() => handlePick(itemId)}
                    onFocus={() => win.onRowFocus(itemId)}
                    onKeyDown={(event) => {
                      // Arrow keys walk the list; with a roving tab index (and
                      // with windowing) Tab cannot reach every row.
                      if (win.onRowKeyDown(itemId, event)) return;
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        handlePick(itemId);
                      }
                    }}
                    role="button"
                    tabIndex={win.rowTabIndex(itemId)}
                    aria-current={itemId === activeId ? 'true' : undefined}
                    className={cn(
                      'px-3.5 py-2 cursor-pointer border-b border-border border-s-[3px]',
                      isMobile && 'min-h-[44px]',
                      selection && 'flex items-start gap-2',
                      itemId === activeId
                        ? 'bg-secondary border-s-primary'
                        : cn('border-s-transparent', selection?.isSelected(itemId) && 'bg-primary/5')
                    )}
                  >
                    {selection ? (
                      <input
                        type="checkbox"
                        checked={selection.isSelected(itemId)}
                        onClick={(event) => event.stopPropagation()}
                        onChange={(event) => selection.toggle(itemId, { range: event.nativeEvent?.shiftKey })}
                        aria-labelledby={rowLabelId}
                        className="mt-0.5 flex-shrink-0"
                      />
                    ) : null}
                    <div id={rowLabelId} className={selection ? 'min-w-0 flex-1' : undefined}>{renderRow(it)}</div>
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
        <div className="flex-1 overflow-hidden flex flex-col">
          {isMobile && (
            <div className="px-3 py-2 border-b border-border bg-card flex-shrink-0">
              <Button
                variant="ghost"
                size="md"
                onClick={() => setMobileView('list')}
                className="text-interactive font-semibold min-h-[40px] px-1"
              >
                {t('common.back')}
              </Button>
            </div>
          )}
          {/* Optional pinned header (e.g. title + save + section nav) that
              stays put while the detail body scrolls underneath it. */}
          {detailHeader && <div className="flex-shrink-0">{detailHeader}</div>}
          <div className="flex-1 overflow-auto">{detail}</div>
        </div>
      )}
    </div>
  );
}

export default MasterDetailList;
