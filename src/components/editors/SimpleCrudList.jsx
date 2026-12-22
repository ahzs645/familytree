/**
 * Generic master/detail editor for any record type with a flat field set.
 * Caller supplies recordType, displayLabel, and a list of editable fields.
 * Save runs through saveWithChangeLog so edits land in the change log.
 */
import { confirmDelete } from '../../lib/confirmDelete.js';
import { Plus } from 'lucide-react';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useRecords } from '../../lib/data/useRecords.js';
import { saveWithChangeLog } from '../../lib/changeLog.js';
import { createWithChangeLog, deleteWithChangeLog } from '../../lib/recordWrite.js';
import { MasterDetailList } from './MasterDetailList.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { compareStrings } from '../../lib/i18n.js';
import { readRef, refValue } from '../../lib/schema.js';
import { generateId } from '../../lib/ids.js';
import { Input, Textarea } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';
import { ListRowText } from '../lists/ListHeader.jsx';
import { PaneCard, PaneField, RecordPane } from './RecordPane.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';

function uuid(prefix) {
  return generateId(prefix);
}

export function SimpleCrudList({
  recordType,
  uuidPrefix = 'rec',
  title = null,
  fields,
  displayLabel = (r) => r.fields?.[fields[0].id]?.value || r.recordName,
  searchPlaceholder = null,
  emptyText = null,
  extraDefaults = {},
  onSaveRecord,
  onDeleteRecord,
  renderDetailExtra,
}) {
  const modal = useModal();
  const { t } = useTranslation();
  const { records: rawRecords } = useRecords(recordType);
  const [activeId, setActiveId] = useState(null);
  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  const records = useMemo(() => {
    const list = [...rawRecords];
    list.sort((a, b) => compareStrings(String(displayLabel(a)), String(displayLabel(b))));
    return list;
  }, [rawRecords, displayLabel]);

  useEffect(() => {
    if (!activeId && records.length > 0) setActiveId(records[0].recordName);
  }, [activeId, records]);

  useEffect(() => {
    if (!activeId) return;
    const r = records.find((x) => x.recordName === activeId);
    if (!r) return;
    const v = {};
    for (const f of fields) v[f.id] = fieldValue(r, f);
    setValues(v);
  }, [activeId, records, fields]);

  const onCreate = useCallback(async () => {
    const rec = {
      recordName: uuid(uuidPrefix),
      recordType,
      fields: { ...extraDefaults },
    };
    await createWithChangeLog(rec);
    setActiveId(rec.recordName);
  }, [recordType, uuidPrefix, extraDefaults]);

  const onDelete = useCallback(async () => {
    if (!activeId) return;
    const record = records.find((item) => item.recordName === activeId);
    if (!record) return;
    if (onDeleteRecord) {
      const deleted = await onDeleteRecord(record);
      if (deleted !== false) setActiveId(null);
      return;
    }
    if (!(await confirmDelete(modal, t('simpleCrud.deleteConfirm'), { title: t('simpleCrud.deleteTitle'), okLabel: t('simpleCrud.delete'), destructive: true }))) return;
    await deleteWithChangeLog(activeId, recordType);
    setActiveId(null);
  }, [activeId, recordType, modal, onDeleteRecord, records, t]);

  const onSave = useCallback(async () => {
    const r = records.find((x) => x.recordName === activeId);
    if (!r) return;
    setSaving(true);
    const next = { ...r, fields: { ...r.fields } };
    for (const f of fields) {
      const v = values[f.id];
      if (v == null || v === '') delete next.fields[f.id];
      else if (f.referenceType) next.fields[f.id] = { value: refValue(v, f.referenceType), type: 'REFERENCE' };
      else next.fields[f.id] = { value: f.type === 'number' ? +v : v, type: f.type === 'number' ? 'NUMBER' : 'STRING' };
    }
    try {
      const saved = onSaveRecord ? await onSaveRecord(r, next) : await saveWithChangeLog(next);
      if (saved === false) return;
      setStatus(t('simpleCrud.saved'));
      setTimeout(() => setStatus(null), 1500);
    } catch {
      setStatus(t('simpleCrud.saveFailed'));
    } finally {
      setSaving(false);
    }
  }, [activeId, records, fields, values, onSaveRecord, t]);

  const active = records.find((r) => r.recordName === activeId);
  const setValue = (id, value) => setValues((current) => ({ ...current, [id]: value }));
  // Unsaved when a field differs from what the record holds, however it got there.
  const dirty = Boolean(active) && fields.some((f) => String(values[f.id] ?? '') !== String(fieldValue(active, f)));

  const detail = active ? (
    <RecordPane title={displayLabel(active)} status={status} dirty={dirty} saving={saving} onSave={onSave} onDelete={onDelete}>
      {renderDetailExtra?.({ record: active, values })}
      <PaneCard>
        {fields.map((f) => (
          <PaneField key={f.id} label={f.label} hint={f.hint}>
            {f.kind === 'textarea' ? (
              <Textarea rows={f.rows || 4} dir="auto" value={values[f.id] ?? ''} onChange={(e) => setValue(f.id, e.target.value)} />
            ) : f.kind === 'select' ? (
              <Select value={values[f.id] ?? ''} onChange={(value) => setValue(f.id, value)} options={f.options} ariaLabel={f.label} />
            ) : (
              <Input type={f.type === 'number' ? 'number' : 'text'} dir="auto" value={values[f.id] ?? ''} onChange={(e) => setValue(f.id, e.target.value)} />
            )}
          </PaneField>
        ))}
      </PaneCard>
    </RecordPane>
  ) : null;

  return (
    <MasterDetailList
      title={title}
      items={records}
      activeId={activeId}
      onPick={setActiveId}
      renderRow={(r) => <ListRowText title={displayLabel(r)} />}
      searchText={(r) => fields.map((f) => fieldValue(r, f)).concat(displayLabel(r)).join(' ')}
      placeholder={searchPlaceholder || t('simpleCrud.search')}
      primaryAction={{ label: t('simpleCrud.new'), icon: Plus, onClick: onCreate }}
      emptyTitle={emptyText || t('simpleCrud.empty')}
      detail={detail}
    />
  );
}

function fieldValue(record, field) {
  const stored = record?.fields?.[field.id];
  return (field.referenceType ? readRef(stored) : stored?.value) ?? '';
}

export default SimpleCrudList;
