/**
 * useRecordEditor — the shared controller for master-detail record editors
 * (Labels, Sources, Events, DNA results, Stories, …).
 *
 * Every one of those screens used to reimplement the same reload/create/
 * save/delete/dirty/lock/status scaffolding with small unintentional
 * differences (some lost record locking, some lost dirty tracking). This
 * hook is the single implementation; routes provide the record shape and
 * render the fields.
 *
 * Contract:
 *   const editor = useRecordEditor({
 *     recordType: 'DNATestResult',
 *     idPrefix: 'dna',               // new-record id prefix
 *     fields: ['testName', …],       // STRING fields mirrored into values
 *     refFields: { person: 'Person' }, // REFERENCE fields (name → recordType)
 *     labelOf: (record) => string,   // list label; default sort key
 *     sortRows,                      // optional (a, b) comparator override
 *     createValues: () => ({ … }),   // plain values for a new record
 *     toValues,                      // optional (record) => values override
 *     applyValues,                   // optional (record, values) => next override
 *   });
 *
 * Returns { rows, active, activeId, setActiveId, values, setValues, dirty,
 * saving, status, setStatus, loadSeq, reload, onCreate, onSave, onDelete,
 * onToggleLock }.
 */
import { confirmDelete } from '../../lib/confirmDelete.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readRef } from '../../lib/schema.js';
import { saveWithChangeLog } from '../../lib/changeLog.js';
import { applyValuesToRecord, createRecordEnvelope, createWithChangeLog, deleteWithChangeLog } from '../../lib/recordWrite.js';
import { useRecords } from '../../lib/data/useRecords.js';
import { isRecordLocked } from '../../lib/recordLock.js';
import { useDirtyBaseline } from '../../lib/editorState.js';
import { useSaveShortcut } from '../../lib/useSaveShortcut.js';
import { useRecordLock } from '../../lib/useRecordLock.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { compareStrings } from '../../lib/i18n.js';
import { useModal } from '../../contexts/ModalContext.jsx';

export function useRecordEditor({
  recordType,
  idPrefix = 'rec',
  fields = [],
  refFields = {},
  labelOf = (record) => record?.recordName || '',
  sortRows,
  createValues,
  toValues,
  applyValues,
  selectFirst = true,
  savedMessage,
}) {
  const modal = useModal();
  const { t } = useTranslation();
  const { records, loading, reload: invalidate } = useRecords(recordType);
  const [rows, setRows] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [values, setValues] = useState({});
  // What the record says, to tell what was edited from what was loaded.
  const [loaded, setLoaded] = useState({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const [loadSeq, setLoadSeq] = useState(0);
  const statusTimer = useRef(null);

  const compare = useMemo(
    () => sortRows || ((a, b) => compareStrings(labelOf(a), labelOf(b))),
    [sortRows, labelOf],
  );

  useEffect(() => {
    if (loading) return;
    const sorted = [...records].sort(compare);
    setRows(sorted);
    setActiveId((current) => {
      if (current && sorted.some((row) => row.recordName === current)) return current;
      return selectFirst && sorted.length > 0 ? sorted[0].recordName : null;
    });
    setLoadSeq((n) => n + 1);
  }, [records, loading, compare, selectFirst]);

  useEffect(() => () => clearTimeout(statusTimer.current), []);

  const flashStatus = useCallback((message) => {
    setStatus(message);
    clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => setStatus(null), 1500);
  }, []);

  const active = rows.find((row) => row.recordName === activeId) || null;

  const defaultToValues = useCallback((record) => ({
    ...Object.fromEntries(fields.map((name) => [name, record.fields?.[name]?.value || ''])),
    ...Object.fromEntries(Object.keys(refFields).map((name) => [name, readRef(record.fields?.[name]) || ''])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [fields.join('|'), Object.keys(refFields).join('|')]);

  useEffect(() => {
    if (!active) return;
    const next = (toValues || defaultToValues)(active);
    setValues(next);
    setLoaded(next);
  }, [activeId, rows, toValues, defaultToValues]); // eslint-disable-line react-hooks/exhaustive-deps

  // Values that live in other records and arrive later (labels, template
  // fields). However late, they are loaded data and not an edit.
  const hydrate = useCallback((patch) => {
    setValues((current) => ({ ...current, ...patch }));
    setLoaded((current) => ({ ...current, ...patch }));
  }, []);

  const reload = useCallback(() => invalidate(), [invalidate]);

  const onCreate = useCallback(async () => {
    const record = createRecordEnvelope(recordType, idPrefix, createValues ? createValues() : {});
    await createWithChangeLog(record);
    setActiveId(record.recordName);
  }, [recordType, idPrefix, createValues]);

  const onSave = useCallback(async () => {
    if (!active) return;
    if (isRecordLocked(active)) {
      setStatus(t('editor.unlockBeforeSaving'));
      return;
    }
    setSaving(true);
    try {
      const next = applyValues
        ? applyValues(active, values)
        : applyValuesToRecord(active, values, { fields, refFields });
      await saveWithChangeLog(next);
      flashStatus(savedMessage || t('common.saved'));
    } finally {
      setSaving(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, values, applyValues, flashStatus, savedMessage, t]);

  const onDelete = useCallback(async () => {
    if (!active) return;
    if (isRecordLocked(active)) {
      setStatus(t('editor.unlockBeforeDeleting'));
      return;
    }
    const ok = await confirmDelete(modal, t('editor.deleteNamedConfirm', { name: labelOf(active) }), {
      title: t('simpleCrud.deleteTitle'),
      okLabel: t('common.delete'),
      destructive: true,
    });
    if (!ok) return;
    // No setActiveId here: the rows-sync effect drops the deleted id and
    // reselects the first remaining row once the cache refreshes.
    await deleteWithChangeLog(active.recordName, recordType);
  }, [active, labelOf, recordType, modal, t]);

  const onToggleLock = useRecordLock({
    record: active,
    setRecord: (next) => setRows((current) => current.map((row) => (row.recordName === next.recordName ? next : row))),
    setSaving,
    reload,
  });

  const editableSnapshot = useMemo(() => Object.fromEntries(
    Object.entries(values).filter(([name, value]) => JSON.stringify(value) !== JSON.stringify(loaded[name])),
  ), [loaded, values]);
  const dirty = useDirtyBaseline(editableSnapshot, {
    recordKey: active?.recordName,
    reloadKey: loadSeq,
    enabled: !!active && !saving,
  });
  useSaveShortcut(onSave, { enabled: !!active && !saving && !isRecordLocked(active) && dirty });

  return {
    rows,
    loading,
    active,
    activeId,
    setActiveId,
    values,
    setValues,
    hydrate,
    dirty,
    saving,
    status,
    setStatus,
    flashStatus,
    loadSeq,
    reload,
    onCreate,
    onSave,
    onDelete,
    onToggleLock,
  };
}

export default useRecordEditor;
