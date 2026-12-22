import React, { useMemo } from 'react';
import { SortableListTable } from './SortableListTable.jsx';
import { useColumnVisibility } from './useColumnVisibility.js';
import { useListReportOptions } from './ListReportWorkbench.jsx';
import { GroupBySelect } from './GroupBySelect.jsx';
import { useGroupProfile } from './useGroupProfile.js';
import { ColumnField } from './listFilterFields.jsx';

const NO_COLUMNS = [];

/**
 * SortableListTable plus the choices it remembers per list: which columns show
 * and how rows are grouped. Both sit in the Filters menu.
 *
 *   sortOnlyColumns  orders worth offering that are not a column to look at
 *                    ("next to come")
 */
export function ConfigurableListTable({
  listId,
  columns,
  sortProfile,
  groupOptions = [],
  defaultGroupKey = 'none',
  columnChooserLabel,
  sortOnlyColumns = NO_COLUMNS,
  ...tableProps
}) {
  const columnVisibility = useColumnVisibility(listId, columns);
  const sortColumns = useMemo(() => [...columns, ...sortOnlyColumns], [columns, sortOnlyColumns]);
  const report = useListReportOptions();
  const groupProfile = useGroupProfile(listId, groupOptions, defaultGroupKey);
  return (
    <SortableListTable
      {...tableProps}
      columns={columnVisibility.visibleColumns}
      sortColumns={sortColumns}
      sortProfile={sortProfile}
      initialSortKey={sortProfile?.sortKey || tableProps.initialSortKey}
      groupBy={groupProfile.activeGroup?.key === 'none' ? null : groupProfile.activeGroup}
      viewControls={(
        <>
          <GroupBySelect value={groupProfile.groupKey} onChange={groupProfile.setGroupKey} options={groupOptions} />
          <ColumnField
            columns={columns}
            isVisible={columnVisibility.isVisible}
            onToggle={columnVisibility.toggle}
            onReset={columnVisibility.resetToDefaults}
            label={columnChooserLabel}
          />
        </>
      )}
      exportName={tableProps.exportName || listId}
      report={report}
    />
  );
}

export default ConfigurableListTable;
