import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ListChecks } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { compareStrings, formatInteger, getCurrentLocalization, matchesSearchText } from '../../lib/i18n.js';
import { compareListValues, sectionRows } from '../../lib/listGrouping.js';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { cn } from '../../lib/utils.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Button } from '../ui/Button.jsx';
import { EmptyState } from '../ui/EmptyState.jsx';
import { PageHeader } from '../ui/PageHeader.jsx';
import { BulkActionBar } from './BulkActionBar.jsx';
import { FiltersMenu } from './FiltersMenu.jsx';
import { ListHeader, ListRowText, ListSearch, listSummary } from './ListHeader.jsx';
import { exportCellValue, ListActionsMenu, ListReportPreview } from './ListReportWorkbench.jsx';
import { SortField } from './listFilterFields.jsx';
import { useListSelection } from './useListSelection.js';

function sortValueOf(row, column) {
  if (column.sortValue) return column.sortValue(row);
  if (column.key) return row[column.key];
  return '';
}

function searchText(row, columns, rowSearchValue) {
  if (rowSearchValue) return String(rowSearchValue(row) || '');
  return columns
    .filter((column) => column.search !== false)
    .map((column) => {
      if (column.searchValue) return column.searchValue(row);
      // The number a date sorts by is not something anyone types.
      return [column.key ? row[column.key] : '', exportCellValue(row, column)].filter((part) => typeof part !== 'object').join(' ');
    })
    .join(' ');
}

function cellContent(row, column, t) {
  if (column.render) return column.render(row);
  const value = column.key ? row[column.key] : sortValueOf(row, column);
  if (typeof value === 'boolean') return value ? t('common.yes') : '';
  return String(value ?? '');
}

/**
 * Title and count for a page that renders its own content between the header
 * and the table. A page that is only a table passes `title` to the table.
 */
export function ListPageHeader({ title, count = 0, total, actions, children }) {
  const { t } = useTranslation();
  return (
    <PageHeader title={title} summary={listSummary(t, count, total)} actions={actions}>
      {children}
    </PageHeader>
  );
}

/**
 * A list page's table: search, filters, sorting, grouping, selection, export.
 *
 * With `title` it draws the whole page top, so a route is only its data.
 *
 *   filters       controls for the Filters menu, above sort/group/columns
 *   filterCount   how many of them are on; `onResetFilters` clears them
 *   primaryAction { label, icon, onClick }
 *   menuItems     extra entries for the "…" menu
 *   rowTitle(row), rowSummary(row)  the two lines of a row on a phone. The
 *                 default is the first column and then the others that have a
 *                 value.
 *   rowHref(row)  where a row leads; on a phone the whole row is that link
 */
export function SortableListTable({
  title,
  total,
  rows,
  columns,
  sortColumns = columns,
  rowKey = (row) => row.id,
  initialSortKey,
  initialSortDirection = 'asc',
  sortProfile = null,
  searchPlaceholder,
  rowSearchValue,
  emptyTitle,
  emptyHint,
  emptyIcon,
  emptyAction,
  filters = null,
  toolbar = null,
  viewControls = null,
  filterCount = 0,
  onResetFilters = null,
  primaryAction = null,
  menuItems = [],
  exportName,
  report = null,
  reportTitle,
  onRowClick,
  rowHref,
  rowTitle,
  rowSummary,
  selectable = false,
  renderBulkActions,
  groupBy = null,
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState(initialSortKey || columns.find((column) => column.sortable !== false)?.key || '');
  const [sortDirection, setSortDirection] = useState(initialSortDirection);
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set());
  const [selecting, setSelecting] = useState(false);
  const localization = getCurrentLocalization();
  const localizationKey = `${localization.locale}|${localization.direction}|${localization.numberingSystem}|${localization.calendar}`;

  useEffect(() => {
    if (initialSortKey) setSortKey(initialSortKey);
  }, [initialSortKey]);

  const visibleRows = useMemo(() => {
    const matched = query.trim()
      ? rows.filter((row) => matchesSearchText(searchText(row, sortColumns, rowSearchValue), query, localization))
      : rows;
    const sortColumn = sortColumns.find((column) => column.key === sortKey);
    if (!sortColumn || sortColumn.sortable === false) return [...matched];
    return matched
      .map((row) => [sortValueOf(row, sortColumn), row])
      .sort(([a], [b]) => compareListValues(a, b, sortDirection, compareStrings))
      .map(([, row]) => row);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sortColumns, query, rowSearchValue, sortKey, sortDirection, localizationKey]);

  const changeSortKey = (key) => {
    setSortKey(key);
    sortProfile?.setSortKey?.(key);
  };
  const toggleSort = (column) => {
    if (sortKey === column.key) {
      setSortDirection((direction) => (direction === 'asc' ? 'desc' : 'asc'));
      return;
    }
    changeSortKey(column.key);
    setSortDirection('asc');
  };

  const sections = useMemo(
    () => sectionRows(visibleRows, groupBy?.getGroup, t('lists.unknownGroup')),
    [visibleRows, groupBy, t]
  );
  const toggleGroup = (key) => setCollapsedGroups((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  const visibleIds = useMemo(
    () => (selectable ? visibleRows.map((row) => rowKey(row)) : []),
    // rowKey is an inline default in most callers; the rows decide the ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectable, visibleRows]
  );
  const selection = useListSelection(visibleIds);
  // A column of checkboxes is worth its width on a desktop table. On a phone it
  // is a fifth of the row, so it appears only once the user asks to select.
  const showChecks = selectable && (!isMobile || selecting);
  const stopSelecting = () => {
    selection.clear();
    setSelecting(false);
  };

  const sortOptions = sortProfile?.sortOptions?.length
    ? sortProfile.sortOptions.map((option) => ({ value: option.key, label: option.labelText || t(`sortProfiles.${option.key}`, { defaultValue: option.label }) }))
    : sortColumns.filter((column) => column.sortable !== false).map((column) => ({ value: column.key, label: column.label }));

  const searchActive = Boolean(query.trim());
  const resetAll = searchActive || filterCount > 0
    ? () => { setQuery(''); onResetFilters?.(); }
    : null;
  const previewing = Boolean(report?.options?.previewMode);

  const search = <ListSearch value={query} onChange={setQuery} label={searchPlaceholder} />;
  const filtersMenu = (
    <FiltersMenu showLabel={!isMobile} activeCount={filterCount} onReset={onResetFilters}>
      {filters}
      {toolbar}
      <SortField
        value={sortKey}
        onChange={changeSortKey}
        options={sortOptions}
        direction={sortDirection}
        onDirectionChange={setSortDirection}
      />
      {viewControls}
    </FiltersMenu>
  );
  const menu = (
    <ListActionsMenu
      title={reportTitle || title || t('lists.report')}
      filename={exportName}
      rows={visibleRows}
      columns={sortColumns}
      report={report}
      items={[
        ...menuItems,
        selectable && isMobile && !selecting && { key: 'select', label: t('lists.selectMode'), icon: ListChecks, onSelect: () => setSelecting(true) },
      ]}
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {title ? (
        <ListHeader
          title={title}
          summary={listSummary(t, visibleRows.length, total ?? rows.length, localization)}
          search={search}
          filters={filtersMenu}
          menu={menu}
          primaryAction={primaryAction}
        />
      ) : (
        <div className="flex shrink-0 items-center gap-2 px-4 py-2 md:px-6">
          <div className="flex min-w-0 max-w-sm flex-1">{search}</div>
          <span className="ms-auto hidden text-sm text-muted-foreground tabular-nums sm:inline">
            {visibleRows.length === rows.length ? null : listSummary(t, visibleRows.length, rows.length, localization)}
          </span>
          {filtersMenu}
          {menu}
        </div>
      )}
      {selectable && (selection.count > 0 || (isMobile && selecting)) ? (
        <div className="shrink-0 px-4 pb-2 md:px-6">
          <BulkActionBar count={selection.count} onClear={selection.clear} onDone={isMobile ? stopSelecting : null}>
            {!selection.allSelected ? <Button variant="ghost" onClick={selection.selectAll}>{t('lists.selectAll')}</Button> : null}
            {renderBulkActions ? renderBulkActions(selection.selectedIds, selection.clear) : null}
          </BulkActionBar>
        </div>
      ) : null}
      {previewing ? (
        <div className="shrink-0 px-4 pb-1 md:px-6">
          <Button onClick={() => report.update('previewMode', false)}>{t('lists.backToRows')}</Button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto">
        {previewing ? (
          <ListReportPreview title={reportTitle || title || t('lists.report')} rows={visibleRows} columns={sortColumns} options={report.options} />
        ) : visibleRows.length === 0 ? (
          resetAll ? (
            <EmptyState icon={emptyIcon} title={t('lists.noMatchesTitle')} description={t('lists.noMatchesHint')} action={{ label: t('lists.clearFilters'), onClick: resetAll }} />
          ) : (
            <EmptyState icon={emptyIcon} title={emptyTitle || t('lists.noRows')} description={emptyHint} action={emptyAction} />
          )
        ) : isMobile ? (
          <div className="px-1.5 pb-4">
            {sections.map((section) => (
              <React.Fragment key={section.key}>
                {groupBy ? (
                  <GroupHeader section={section} collapsed={collapsedGroups.has(section.key)} onToggle={() => toggleGroup(section.key)} localization={localization} className="px-2.5" />
                ) : null}
                {collapsedGroups.has(section.key) ? null : (
                  <ul>
                    {section.rows.map((row) => (
                      <PhoneRow
                        key={rowKey(row)}
                        row={row}
                        columns={columns}
                        title={rowTitle?.(row)}
                        summary={rowSummary?.(row)}
                        href={rowHref?.(row)}
                        onClick={onRowClick ? () => onRowClick(row) : undefined}
                        selecting={showChecks}
                        selected={selection.isSelected(rowKey(row))}
                        onToggle={() => selection.toggle(rowKey(row))}
                      />
                    ))}
                  </ul>
                )}
              </React.Fragment>
            ))}
          </div>
        ) : (
          <div className="px-3 pb-6 md:px-4">
            <table className="w-full border-collapse text-sm" style={{ minWidth: `${columns.length * 130}px` }}>
              <thead className="sticky top-0 z-10 bg-background">
                <tr>
                  {showChecks ? (
                    <th scope="col" className="w-8 px-2 py-2 text-start">
                      <input
                        type="checkbox"
                        checked={Boolean(selection.allSelected)}
                        onChange={() => (selection.allSelected ? selection.clear() : selection.selectAll())}
                        aria-label={t('lists.selectAll')}
                      />
                    </th>
                  ) : null}
                  {columns.map((column) => {
                    const active = sortKey === column.key;
                    const Arrow = sortDirection === 'asc' ? ArrowUp : ArrowDown;
                    return (
                      <th
                        key={column.key}
                        scope="col"
                        aria-sort={active ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}
                        className={cn('px-2 py-2 text-start text-xs font-medium text-muted-foreground', column.className)}
                      >
                        {column.sortable === false ? (
                          column.label
                        ) : (
                          <button type="button" onClick={() => toggleSort(column)} className="inline-flex items-center gap-1 hover:text-foreground">
                            {column.label}
                            {active ? <Arrow size={13} aria-hidden="true" className="text-interactive" /> : null}
                          </button>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {sections.map((section) => (
                  <React.Fragment key={section.key}>
                    {groupBy ? (
                      <tr>
                        <th colSpan={columns.length + (showChecks ? 1 : 0)} className="p-0 text-start">
                          <GroupHeader section={section} collapsed={collapsedGroups.has(section.key)} onToggle={() => toggleGroup(section.key)} localization={localization} className="px-2" />
                        </th>
                      </tr>
                    ) : null}
                    {collapsedGroups.has(section.key) ? null : section.rows.map((row) => {
                      const key = rowKey(row);
                      const href = rowHref?.(row);
                      const selected = showChecks && selection.isSelected(key);
                      const activate = onRowClick ? () => onRowClick(row) : href ? () => navigate(href) : null;
                      return (
                        <tr
                          key={key}
                          // A shortcut for the mouse only: the same place is a
                          // link in one of the cells, which is what the
                          // keyboard and screen readers use.
                          onClick={activate ? (event) => {
                            if (event.target.closest('a, button, input, label')) return;
                            activate();
                          } : undefined}
                          className={cn(
                            '[&>td:first-child]:rounded-s-md [&>td:last-child]:rounded-e-md',
                            activate && 'cursor-pointer',
                            selected ? 'bg-selected' : 'hover:bg-muted',
                          )}
                        >
                          {showChecks ? (
                            <td className="w-8 px-2 py-2 align-top">
                              <input
                                type="checkbox"
                                checked={selection.isSelected(key)}
                                onChange={(event) => selection.toggle(key, { range: event.nativeEvent?.shiftKey })}
                                aria-label={t('lists.selectNamed', { name: rowLabel(row, columns, rowTitle) })}
                              />
                            </td>
                          ) : null}
                          {columns.map((column) => (
                            <td key={column.key} className={cn('px-2 py-2 align-top text-foreground', column.cellClassName)}>
                              {cellContent(row, column, t)}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function GroupHeader({ section, collapsed, onToggle, localization, className, buttonRef }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      className={cn('sticky top-0 z-[5] flex w-full items-center gap-2 bg-background pb-1 pt-3 text-start text-xs font-semibold text-muted-foreground', className)}
    >
      <ChevronDown size={14} aria-hidden="true" className={cn('shrink-0 transition-transform', collapsed && '-rotate-90 rtl:rotate-90')} />
      <span className="min-w-0 flex-1 truncate">{section.label}</span>
      <span className="font-normal tabular-nums">{formatInteger(section.rows.length, localization)}</span>
    </button>
  );
}

function rowLabel(row, columns, rowTitle) {
  const title = rowTitle?.(row);
  return typeof title === 'string' ? title : exportCellValue(row, columns[0]);
}

/** What a row says about itself after its name: every other column with a value. */
function defaultSummary(row, columns) {
  return columns.slice(1).filter((column) => column.sortable !== false).map((column) => {
    const raw = column.exportValue ? column.exportValue(row) : row[column.key];
    if (raw == null || raw === '' || raw === false || raw === 0) return '';
    return exportCellValue(row, column);
  });
}

function PhoneRow({ row, columns, title, summary, href, onClick, selecting, selected, onToggle }) {
  const { t } = useTranslation();
  const ownTitle = title ?? (href ? exportCellValue(row, columns[0]) : cellContent(row, columns[0], t));
  // A legacy caller without rowHref puts its links in columns; keep the ones
  // that are actions rather than values, or the row leads nowhere.
  const trailing = href || onClick || selecting
    ? null
    : columns.slice(1).filter((column) => column.sortable === false).map((column) => <React.Fragment key={column.key}>{cellContent(row, column, t)}</React.Fragment>);
  const text = <ListRowText title={ownTitle} meta={summary ?? defaultSummary(row, columns)} trailing={trailing} />;
  const className = 'flex min-h-11 w-full items-center gap-3 rounded-md px-2.5 py-2 text-start active:bg-muted';
  if (selecting) {
    return (
      <li>
        <label className={cn(className, 'cursor-pointer', selected && 'bg-selected')}>
          <input type="checkbox" checked={selected} onChange={onToggle} className="shrink-0" />
          <div className="min-w-0 flex-1">{text}</div>
        </label>
      </li>
    );
  }
  if (href) return <li><Link to={href} className={className}><div className="min-w-0 flex-1">{text}</div></Link></li>;
  if (onClick) return <li><button type="button" onClick={onClick} className={className}><div className="min-w-0 flex-1">{text}</div></button></li>;
  return <li className={className}><div className="min-w-0 flex-1">{text}</div></li>;
}

export default SortableListTable;
