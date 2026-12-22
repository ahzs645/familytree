import React, { useCallback } from 'react';
import { BulkActionBar } from './BulkActionBar.jsx';
import { BulkLabelMenu } from './BulkLabelMenu.jsx';
import { deleteRecordsWithLog } from '../../lib/bulkActions.js';
import { Button } from '../ui/Button.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { downloadRowsAsCsv } from '../../lib/listExport.js';

/**
 * RecordBulkBar — standard bulk-action bar for record-backed lists: assign
 * label + delete selected (with confirm). Pass `onDelete(ids)` to override the
 * deletion itself (e.g. to also remove owned relation records); `onDeleted(ids)`
 * runs after deletion for reload/active-row cleanup. Extra buttons go in
 * `children`.
 */
export function RecordBulkBar({
  selection,
  recordType,
  onDelete,
  onDeleted,
  exportRows,
  exportColumns,
  exportFilename = 'selected-records',
  onDone = null,
  children,
}) {
  const modal = useModal();
  const { t } = useTranslation();

  const handleDelete = useCallback(async () => {
    const ids = selection.selectedIds;
    if (!ids.length) return;
    if (!(await modal.confirm(t('lists.deleteConfirm', { count: ids.length }), {
      title: t('lists.deleteTitle'),
      okLabel: t('lists.deleteOk'),
      destructive: true,
    }))) return;
    if (onDelete) await onDelete(ids);
    else await deleteRecordsWithLog(ids, recordType);
    selection.clear();
    await onDeleted?.(ids);
  }, [modal, onDelete, onDeleted, recordType, selection, t]);

  if (!selection.count && !onDone) return null;
  return (
    <BulkActionBar count={selection.count} onClear={selection.clear} onDone={onDone}>
      {!selection.allSelected ? <Button variant="ghost" onClick={selection.selectAll}>{t('lists.selectAll')}</Button> : null}
      <BulkLabelMenu selectedIds={selection.selectedIds} recordType={recordType} onAssigned={selection.clear} />
      {exportRows && exportColumns?.length ? (
        <Button
          variant="ghost"
          onClick={() => downloadRowsAsCsv(exportFilename, exportRows.filter((row) => selection.isSelected(row.recordName || row.id)), exportColumns)}
        >
          {t('lists.exportSelected')}
        </Button>
      ) : null}
      {children}
      <Button variant="destructiveOutline" onClick={handleDelete}>{t('common.delete')}</Button>
    </BulkActionBar>
  );
}

export default RecordBulkBar;
