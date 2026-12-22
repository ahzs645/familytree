import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Plus, Tags } from 'lucide-react';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { ColorInput, PaneCard, PaneField, PaneRow, PaneRows, RecordPane } from '../components/editors/RecordPane.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { confirmDelete } from '../lib/confirmDelete.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { useRecords } from '../lib/data/useRecords.js';
import { deepLinkForRecord } from '../lib/deepLinks.js';
import { toCssHexColor } from '../lib/labelColors.js';
import { isRecordLocked } from '../lib/recordLock.js';
import { recordTitle, recordTypeName } from '../lib/recordText.js';
import { deleteWithChangeLog, stringField } from '../lib/recordWrite.js';
import { readLabel, readRef } from '../lib/schema.js';

const NEW_LABEL_COLOR = '#2563eb';
const TARGET_FIELDS = ['target', 'baseObject', 'targetPerson', 'targetFamily', 'targetPlace', 'targetSource'];

const labelName = (record) => readLabel(record).name || record.recordName;
const labelColor = (record) => toCssHexColor(readLabel(record).color) || NEW_LABEL_COLOR;
const targetIdOf = (relation) => TARGET_FIELDS.map((field) => readRef(relation.fields?.[field])).find(Boolean);

function labelToValues(record) {
  return {
    name: readLabel(record).name || '',
    color: labelColor(record),
    description: record.fields?.description?.value || record.fields?.text?.value || '',
  };
}

// Labels mirror name→title and description→text for legacy readers, so the
// plain `fields` model does not fit; apply the mirrored pairs explicitly.
function labelApplyValues(record, values) {
  const next = { ...record, fields: { ...record.fields } };
  const setOrClear = (name, value) => {
    const field = stringField(value);
    if (field) next.fields[name] = field;
    else delete next.fields[name];
  };
  setOrClear('name', values.name);
  setOrClear('title', values.name);
  setOrClear('color', values.color);
  setOrClear('description', values.description);
  setOrClear('text', values.description);
  return next;
}

function Swatch({ color, className = 'h-3 w-3' }) {
  return <span aria-hidden="true" className={`shrink-0 rounded-full ${className}`} style={{ background: color }} />;
}

export default function Labels() {
  const { t } = useTranslation();
  // The first record opens at once on a phone, instead of a list of one.
  const [madeFirst, setMadeFirst] = useState(null);
  const modal = useModal();
  const [searchParams] = useSearchParams();
  const queryLabelId = searchParams.get('labelId');
  const {
    rows: labels, loading, active, activeId, setActiveId, values, setValues,
    dirty, saving, status, onCreate, onSave, onToggleLock,
  } = useRecordEditor({
    recordType: 'Label',
    noun: 'label',
    idPrefix: 'lbl',
    labelOf: labelName,
    createValues: () => ({ name: t('labelsPage.newName'), color: NEW_LABEL_COLOR }),
    toValues: labelToValues,
    applyValues: labelApplyValues,
    savedMessage: t('common.saved'),
  });
  const { records: relations } = useRecords('LabelRelation');
  const [records, setRecords] = useState(() => new Map());

  useEffect(() => {
    let cancelled = false;
    getAppDataClient().records.all().then((all) => {
      if (!cancelled) setRecords(new Map(all.map((record) => [record.recordName, record])));
    });
    return () => { cancelled = true; };
  }, [relations]);

  useEffect(() => {
    if (labels.some((label) => label.recordName === queryLabelId)) setActiveId(queryLabelId);
  }, [queryLabelId, labels, setActiveId]);

  const relationsByLabel = useMemo(() => {
    const byLabel = new Map();
    for (const relation of relations) {
      const id = readRef(relation.fields?.label);
      byLabel.set(id, [...(byLabel.get(id) || []), relation]);
    }
    return byLabel;
  }, [relations]);
  const activeRelations = relationsByLabel.get(activeId) || [];

  const onDelete = useCallback(async () => {
    if (!active || isRecordLocked(active)) return;
    const options = { title: t('labelsPage.deleteTitle'), okLabel: t('common.delete'), destructive: true };
    const confirmed = activeRelations.length
      ? await modal.confirm(t('labelsPage.deleteWithAssignmentsConfirm', { count: activeRelations.length }), options)
      : await confirmDelete(modal, t('labelsPage.deleteConfirm'), options);
    if (!confirmed) return;
    for (const relation of activeRelations) await deleteWithChangeLog(relation.recordName, 'LabelRelation');
    await deleteWithChangeLog(active.recordName, 'Label');
  }, [active, activeRelations, modal, t]);

  const createFirst = () => { setMadeFirst('first'); return onCreate(); };

  if (!loading && labels.length === 0) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title={t('nav.labels')} />
        <EmptyState
          icon={Tags}
          title={t('labelsPage.empty.title')}
          description={t('labelsPage.empty.body')}
          action={{ label: t('labelsPage.empty.createAction'), onClick: createFirst, icon: Plus }}
        />
      </div>
    );
  }

  const set = (field) => (value) => setValues((current) => ({ ...current, [field]: value }));
  const locked = isRecordLocked(active);
  const usage = (label) => {
    const count = (relationsByLabel.get(label.recordName) || []).length;
    return count ? t('labelsPage.assignmentCount', { count }) : t('labelsPage.unused');
  };

  return (
    <MasterDetailList
      title={t('nav.labels')}
      items={labels}
      activeId={activeId}
      onPick={setActiveId}
      openRequest={queryLabelId || madeFirst}
      searchText={(label) => `${labelName(label)} ${label.fields?.description?.value || ''}`}
      placeholder={t('labelsPage.searchPlaceholder')}
      primaryAction={{ label: t('labelsPage.newName'), icon: Plus, onClick: onCreate }}
      renderRow={(label) => (
        <div className="flex items-center gap-3">
          <Swatch color={labelColor(label)} />
          <div className="min-w-0 flex-1">
            <ListRowText title={labelName(label)} meta={usage(label)} />
          </div>
        </div>
      )}
      detail={active ? (
        <RecordPane
          title={labelName(active)}
          leading={<Swatch color={toCssHexColor(values.color) || NEW_LABEL_COLOR} className="h-5 w-5" />}
          status={status}
          dirty={dirty}
          saving={saving}
          record={active}
          onSave={onSave}
          onToggleLock={onToggleLock}
          onDelete={onDelete}
        >
          <PaneCard>
            <div className="flex items-end gap-4">
              <PaneField label={t('reports.terms.name')} className="flex-1">
                <Input dir="auto" value={values.name || ''} disabled={locked} onChange={(event) => set('name')(event.target.value)} />
              </PaneField>
              <PaneField label={t('charts.objectInspector.color')}>
                <ColorInput value={toCssHexColor(values.color) || NEW_LABEL_COLOR} disabled={locked} onChange={set('color')} />
              </PaneField>
            </div>
            <PaneField label={t('reports.terms.description')}>
              <Textarea dir="auto" rows={3} value={values.description || ''} disabled={locked} onChange={(event) => set('description')(event.target.value)} />
            </PaneField>
          </PaneCard>
          <PaneCard title={t('labelsPage.assignedRecords')}>
            <PaneRows
              key={activeId}
              items={activeRelations}
              empty={t('labelsPage.noAssignments')}
              renderItem={(relation) => {
                const id = targetIdOf(relation);
                const target = records.get(id);
                return (
                  <PaneRow
                    key={relation.recordName}
                    to={target ? deepLinkForRecord(target.recordType, id, target) : null}
                    title={recordTitle(target, { people: records, t }) || t('recordPane.unnamed')}
                    meta={recordTypeName(t, target?.recordType || relation.fields?.targetType?.value)}
                  />
                );
              }}
            />
          </PaneCard>
        </RecordPane>
      ) : null}
    />
  );
}
