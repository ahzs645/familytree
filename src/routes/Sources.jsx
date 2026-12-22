/** Sources: the list, and one source's details, text and what cites it. */
import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { BookMarked, Bookmark, Copy, Lock, Plus } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { generateId } from '../lib/ids.js';
import { saveWithChangeLog } from '../lib/changeLog.js';
import { createWithChangeLog, deleteWithChangeLog } from '../lib/recordWrite.js';
import { refToRecordName, refValue } from '../lib/recordRef.js';
import { sourceSummary } from '../models/index.js';
import {
  LABELS,
  REFERENCE_NUMBER_FIELDS,
} from '../lib/catalogs.js';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PaneCard, PaneField, PaneGrid, RecordPane, paneSwitchClass } from '../components/editors/RecordPane.jsx';
import { LabelsCard, RecordDates, duplicatesHref } from '../components/editors/RecordExtras.jsx';
import { RecordPicker } from '../components/editors/RecordPicker.jsx';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { ColumnField, SortField } from '../components/lists/listFilterFields.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { Switch } from '../components/ui/Switch.jsx';
import { sourceTemplateFieldName, sourceTemplateName } from '../lib/sourceTemplateNames.js';
import { compareStrings } from '../lib/i18n.js';
import { formatEventDate } from '../utils/formatDate.js';
import { MediaRelationsEditor, NotesEditor, SourceCitationsEditor } from '../components/editors/RelatedRecordEditors.jsx';
import { isRecordLocked } from '../lib/recordLock.js';
import { useListSelection } from '../components/lists/useListSelection.js';
import { RecordBulkBar } from '../components/lists/RecordBulkBar.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { useRecords } from '../lib/data/useRecords.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useColumnVisibility } from '../components/lists/useColumnVisibility.js';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { GroupBySelect } from '../components/lists/GroupBySelect.jsx';
import { useGroupProfile } from '../components/lists/useGroupProfile.js';
import { useSortProfile } from '../components/lists/useSortProfile.js';
import { compareListValues, dateSortValue, yearFromListDate } from '../lib/listGrouping.js';
import { DictationButton } from '../components/ui/DictationButton.jsx';

const INFO_FIELDS = ['title', 'author', 'publication', 'abbreviation', 'cached_date', 'place', 'agency', 'sourceReferenceNumber', 'sourceReferenceType'];
const INFO_LABEL_KEYS = {
  title: 'lists.columnLabels.title',
  author: 'lists.columnLabels.author',
  publication: 'lists.columnLabels.publication',
  abbreviation: 'lists.columnLabels.abbreviation',
  cached_date: 'lists.columnLabels.date',
  place: 'eventEditor.place',
  agency: 'sourcesPage.agency',
  sourceReferenceNumber: 'lists.columnLabels.referenceNumber',
  sourceReferenceType: 'sourcesPage.referenceType',
};

const REF_NUMBER_FIELDS = REFERENCE_NUMBER_FIELDS.filter((f) => f.id !== 'familySearchID');

const sourceTitle = (record) => sourceSummary(record)?.title || record.fields?.title?.value || '';
const sourceDate = (record) => record.fields?.cached_date?.value || record.fields?.date?.value || '';
// Imported trees use `template`; older saves wrote `sourceTemplate`.
const sourceTemplateId = (record) => refToRecordName(record.fields?.template?.value) || refToRecordName(record.fields?.sourceTemplate?.value) || '';

function sortSources(a, b) {
  return compareListValues(sourceTitle(a), sourceTitle(b), 'asc', compareStrings);
}

function sourceToValues(record) {
  const info = {};
  for (const id of INFO_FIELDS) info[id] = record.fields?.[id]?.value ?? '';
  const refNumbers = {};
  for (const fd of REF_NUMBER_FIELDS) refNumbers[fd.id] = record.fields?.[fd.id]?.value ?? '';
  return {
    templateId: sourceTemplateId(record),
    repositoryId: refToRecordName(record.fields?.sourceRepository?.value) || '',
    info,
    text: record.fields?.text?.value || '',
    bookmarked: !!record.fields?.isBookmarked?.value,
    isPrivate: !!record.fields?.isPrivate?.value,
    refNumbers,
    // Hydrated asynchronously from LabelRelation / SourceKeyValue rows.
    labels: {},
    templateValues: {},
  };
}

/**
 * Reconcile the side records owned by the editor (SourceKeyValue rows for the
 * template fields, LabelRelation rows for the label switches) against the
 * saved values. Runs alongside the main-record save; every write goes through
 * the change-logged helpers.
 */
async function reconcileSourceSideRecords(sourceId, vals, templateFields) {
  const data = getAppDataClient();

  const existingKeyValues = (await data.records.query('SourceKeyValue', { referenceField: 'source', referenceValue: sourceId, limit: 1000 })).records;
  const existingByKey = new Map(existingKeyValues.map((kv) => [refToRecordName(kv.fields?.templateKey?.value), kv]));
  for (const fieldDef of templateFields) {
    const value = vals.templateValues[fieldDef.keyId] || '';
    const existing = existingByKey.get(fieldDef.keyId);
    if (value && existing) {
      await saveWithChangeLog({ ...existing, fields: { ...existing.fields, value: { value, type: 'STRING' } } });
    } else if (value && !existing) {
      await createWithChangeLog({
        recordName: generateId('skv'),
        recordType: 'SourceKeyValue',
        fields: {
          source: { value: refValue(sourceId, 'Source'), type: 'REFERENCE' },
          templateKey: { value: refValue(fieldDef.keyId, 'SourceTemplateKey'), type: 'REFERENCE' },
          value: { value, type: 'STRING' },
        },
      });
    } else if (!value && existing) {
      await deleteWithChangeLog(existing.recordName, 'SourceKeyValue');
    }
  }

  // Labels reconcile
  const existingLbl = (await data.records.query('LabelRelation', { referenceField: 'targetSource', referenceValue: sourceId, limit: 500 })).records;
  const existingByLabel = new Map(existingLbl.map((rec) => [refToRecordName(rec.fields?.label?.value), rec]));
  for (const def of LABELS) {
    const want = !!vals.labels[def.id];
    const existing = existingByLabel.get(def.id);
    if (want && !existing) {
      await createWithChangeLog({
        recordName: generateId('lbr'),
        recordType: 'LabelRelation',
        fields: {
          label: { value: refValue(def.id, 'Label'), type: 'REFERENCE' },
          targetSource: { value: refValue(sourceId, 'Source'), type: 'REFERENCE' },
        },
      });
    } else if (!want && existing) {
      await deleteWithChangeLog(existing.recordName, 'LabelRelation');
    }
  }
}

export default function Sources() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const querySourceId = searchParams.get('sourceId');
  const [templateFields, setTemplateFields] = useState([]);
  const sideSave = useRef(Promise.resolve());
  const statusRef = useRef(null);

  const applyValues = useCallback((record, vals) => {
    const next = { ...record, fields: { ...record.fields } };

    if (vals.templateId) {
      next.fields.template = { value: refValue(vals.templateId, 'SourceTemplate'), type: 'REFERENCE' };
      delete next.fields.sourceTemplate;
    } else {
      delete next.fields.template;
      delete next.fields.sourceTemplate;
    }
    if (vals.repositoryId) next.fields.sourceRepository = { value: refValue(vals.repositoryId, 'SourceRepository'), type: 'REFERENCE' };
    else delete next.fields.sourceRepository;

    for (const id of INFO_FIELDS) {
      const v = vals.info[id];
      if (v == null || v === '') delete next.fields[id];
      else next.fields[id] = { value: v, type: 'STRING' };
    }
    if (vals.info.title) next.fields.cached_title = { value: vals.info.title, type: 'STRING' };
    if (vals.text) next.fields.text = { value: vals.text, type: 'STRING' };
    else delete next.fields.text;

    next.fields.isBookmarked = { value: !!vals.bookmarked, type: 'BOOLEAN' };
    next.fields.isPrivate = { value: !!vals.isPrivate, type: 'BOOLEAN' };
    for (const f of REF_NUMBER_FIELDS) {
      const v = vals.refNumbers[f.id];
      if (v == null || v === '') delete next.fields[f.id];
      else next.fields[f.id] = { value: v, type: 'STRING' };
    }

    // Side records save on the same chain the hydration effect awaits, so a
    // reload never reads them mid-reconcile.
    sideSave.current = sideSave.current
      .then(() => reconcileSourceSideRecords(record.recordName, vals, templateFields))
      .catch(() => statusRef.current?.(t('editor.detailsNotSaved')));
    return next;
  }, [templateFields, t]);

  const {
    rows: sources, active, activeId, setActiveId, values, setValues, hydrate,
    loading, dirty, saving, status, setStatus, loadSeq, onCreate, onSave, onDelete, onToggleLock,
  } = useRecordEditor({
    recordType: 'Source',
    idPrefix: 'src',
    sortRows: sortSources,
    labelOf: sourceTitle,
    createValues: () => ({ title: t('sourcesPage.newTitle'), cached_title: t('sourcesPage.newTitle') }),
    toValues: sourceToValues,
    applyValues,
  });
  statusRef.current = setStatus;
  const { records: templateRecords } = useRecords('SourceTemplate');
  const templates = useMemo(
    () => templateRecords
      .map((template) => ({
        recordName: template.recordName,
        name: sourceTemplateName(t, template),
      }))
      .sort((a, b) => compareStrings(a.name, b.name)),
    [templateRecords, t],
  );
  const { records: repositoryRecords } = useRecords('SourceRepository');
  const repositories = useMemo(
    () => repositoryRecords
      .map((repo) => ({
        recordName: repo.recordName,
        name: repo.fields?.name?.value || repo.fields?.title?.value || t('repositoriesPage.untitled'),
      }))
      .sort((a, b) => compareStrings(a.name, b.name)),
    [repositoryRecords, t],
  );

  const templateNameById = useMemo(() => new Map(templates.map((template) => [template.recordName, template.name])), [templates]);
  const repositoryNameById = useMemo(() => new Map(repositories.map((repository) => [repository.recordName, repository.name])), [repositories]);
  const templateName = useCallback((record) => templateNameById.get(sourceTemplateId(record)) || '', [templateNameById]);
  const repositoryName = useCallback((record) => repositoryNameById.get(refToRecordName(record.fields?.sourceRepository?.value)) || '', [repositoryNameById]);
  const listColumns = useMemo(() => [
    { key: 'title', label: t('lists.columnLabels.title'), alwaysVisible: true, exportValue: sourceTitle },
    { key: 'author', label: t('lists.columnLabels.author'), defaultVisible: false, exportValue: (record) => record.fields?.author?.value || '' },
    { key: 'date', label: t('lists.columnLabels.date'), exportValue: sourceDate },
    { key: 'template', label: t('lists.columnLabels.template'), defaultVisible: false, exportValue: templateName },
    { key: 'repository', label: t('lists.columnLabels.repository'), defaultVisible: false, exportValue: repositoryName },
    { key: 'publication', label: t('lists.columnLabels.publication'), defaultVisible: false, exportValue: (record) => record.fields?.publication?.value || '' },
    { key: 'abbreviation', label: t('lists.columnLabels.abbreviation'), defaultVisible: false, exportValue: (record) => record.fields?.abbreviation?.value || '' },
    { key: 'referenceNumber', label: t('lists.columnLabels.referenceNumber'), defaultVisible: false, exportValue: (record) => record.fields?.sourceReferenceNumber?.value || '' },
    { key: 'bookmarked', label: t('lists.columnLabels.bookmarked'), defaultVisible: false, exportValue: (record) => !!record.fields?.isBookmarked?.value },
    { key: 'private', label: t('lists.columnLabels.private'), defaultVisible: false, exportValue: (record) => !!record.fields?.isPrivate?.value },
    { key: 'recordId', label: t('lists.columnLabels.recordId'), defaultVisible: false, exportValue: (record) => record.recordName },
  ], [repositoryName, t, templateName]);
  const columnVisibility = useColumnVisibility('sources', listColumns);
  const scoped = useScopedRows(sources, { entityType: 'Source', rowIds: (record) => record.recordName });
  const sourceSortOptions = useMemo(() => {
    const by = (read) => (a, b) => compareListValues(read(a), read(b), 'asc', compareStrings) || sortSources(a, b);
    return [
      { key: 'title', label: t('lists.columnLabels.title'), compare: sortSources },
      { key: 'author', label: t('lists.columnLabels.author'), compare: by((record) => record.fields?.author?.value) },
      { key: 'date', label: t('lists.columnLabels.date'), compare: (a, b) => compareListValues(dateSortValue(sourceDate(a)), dateSortValue(sourceDate(b)), 'asc') || sortSources(a, b) },
      { key: 'template', label: t('lists.columnLabels.template'), compare: by(templateName) },
    ];
  }, [t, templateName]);
  const sortProfile = useSortProfile('sources', sourceSortOptions, 'title');
  const sortedSources = sortProfile.sort(scoped.rows);
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    { key: 'template', label: t('lists.groups.sourceTemplate'), getGroup: (record) => templateName(record) || t('lists.groups.noTemplate') },
    { key: 'author', label: t('lists.groups.author'), getGroup: (record) => record.fields?.author?.value || t('lists.groups.noAuthor') },
    { key: 'year', label: t('lists.groups.year'), getGroup: (record) => {
      const year = yearFromListDate(sourceDate(record));
      return year ? { key: String(year), label: String(year) } : { key: 'unknown', label: t('lists.groups.unknownDate') };
    } },
  ], [t, templateName]);
  const groupProfile = useGroupProfile('sources', groupOptions);

  const sourceIds = useMemo(() => sortedSources.map((record) => record.recordName), [sortedSources]);
  const selection = useListSelection(sourceIds);

  useEffect(() => {
    if (!querySourceId || sources.length === 0) return;
    if (sources.some((source) => source.recordName === querySourceId)) setActiveId(querySourceId);
  }, [querySourceId, sources, setActiveId]);

  // Hydrate the side-record values (labels, template key values) for the
  // active source. Re-runs on every list refresh (loadSeq), which the write
  // paths trigger automatically.
  useEffect(() => {
    if (!activeId) return undefined;
    let cancelled = false;
    (async () => {
      await sideSave.current;
      const data = getAppDataClient();
      const record = await data.records.get(activeId);
      if (!record || cancelled) return;

      const lbl = await data.records.query('LabelRelation', { referenceField: 'targetSource', referenceValue: activeId, limit: 500 });
      const labelled = new Set(lbl.records.map((rec) => refToRecordName(rec.fields?.label?.value)));
      const labels = {};
      for (const def of LABELS) labels[def.id] = labelled.has(def.id);

      const selectedTemplateId = sourceTemplateId(record);
      let fields = [];
      let templateValues = {};
      if (selectedTemplateId) {
        const [relations, keys, keyValues] = await Promise.all([
          data.records.query('SourceTemplateKeyRelation', { referenceField: 'template', referenceValue: selectedTemplateId, limit: 1000 }),
          data.records.query('SourceTemplateKey', { limit: 10000 }),
          data.records.query('SourceKeyValue', { referenceField: 'source', referenceValue: activeId, limit: 1000 }),
        ]);
        const keyById = new Map(keys.records.map((key) => [key.recordName, key]));
        const valueByKey = new Map(keyValues.records.map((value) => [refToRecordName(value.fields?.templateKey?.value), value]));
        fields = relations.records
          .map((rel) => {
            const keyId = refToRecordName(rel.fields?.templateKey?.value);
            const key = keyById.get(keyId);
            const value = valueByKey.get(keyId);
            return {
              relation: rel,
              key,
              keyId,
              valueRecord: value,
              label: sourceTemplateFieldName(t, key) || keyId,
              order: rel.fields?.order?.value ?? 0,
            };
          })
          .filter((item) => item.keyId)
          .sort((a, b) => a.order - b.order);
        templateValues = Object.fromEntries(fields.map((item) => [item.keyId, item.valueRecord?.fields?.value?.value || '']));
      }
      if (cancelled) return;
      setTemplateFields(fields);
      hydrate({ labels, templateValues });
    })();
    return () => { cancelled = true; };
  }, [activeId, hydrate, loadSeq, t]);

  const locked = isRecordLocked(active);
  const set = (patch) => setValues((current) => ({ ...current, ...patch }));
  const setIn = (group, id, value) => setValues((current) => ({ ...current, [group]: { ...current[group], [id]: value } }));

  const shows = columnVisibility.isVisible;
  const renderRow = (record) => (
    <ListRowText
      title={sourceTitle(record) || t('sourcePicker.untitled')}
      meta={listColumns
        .filter((column) => !['title', 'bookmarked', 'private'].includes(column.key) && shows(column.key))
        .map((column) => (column.key === 'date' ? formatEventDate(sourceDate(record)) : column.exportValue(record)))}
      trailing={(
        <>
          {record.fields?.isBookmarked?.value ? <Bookmark size={14} className="shrink-0 text-muted-foreground" aria-label={t('lists.columnLabels.bookmarked')} /> : null}
          {shows('private') && record.fields?.isPrivate?.value ? <Lock size={14} className="shrink-0 text-muted-foreground" aria-label={t('lists.columnLabels.private')} /> : null}
        </>
      )}
    />
  );
  const searchText = useCallback((record) => [
    sourceTitle(record),
    ...['author', 'publication', 'abbreviation', 'cached_date', 'date', 'place', 'agency', 'sourceReferenceNumber', 'text'].map((name) => record.fields?.[name]?.value),
    templateName(record),
    repositoryName(record),
  ].filter(Boolean).join(' '), [repositoryName, templateName]);

  const newSource = { label: t('sourcesPage.newSource'), icon: Plus, onClick: onCreate };
  const duplicates = active ? duplicatesHref('Source', active.recordName) : null;

  const detail = active ? (
    <RecordPane
      title={sourceTitle(active) || t('sourcePicker.untitled')}
      record={active}
      status={status}
      dirty={dirty}
      saving={saving}
      onSave={onSave}
      onDelete={onDelete}
      onToggleLock={onToggleLock}
      menuItems={duplicates ? [
        { label: t('contextActions.action.duplicates'), icon: Copy, onClick: async () => { if (dirty) await onSave(); navigate(duplicates); } },
      ] : []}
    >
      <fieldset disabled={locked} className="contents">
        <PaneCard>
          <PaneGrid>
            {INFO_FIELDS.map((id) => (
              <PaneField key={id} label={t(INFO_LABEL_KEYS[id])} className={id === 'title' ? 'wide:col-span-2' : undefined}>
                <Input dir="auto" value={values.info?.[id] ?? ''} onChange={(e) => setIn('info', id, e.target.value)} />
              </PaneField>
            ))}
            <PaneField label={t('lists.columnLabels.repository')}>
              <RecordPicker
                value={values.repositoryId}
                onChange={(repositoryId) => set({ repositoryId })}
                options={repositories.map((repo) => ({ value: repo.recordName, label: repo.name }))}
                disabled={locked}
                title={t('lists.columnLabels.repository')}
                placeholder={t('sourcesPage.noRepository')}
                clearLabel={t('sourcesPage.noRepository')}
              />
            </PaneField>
            <PaneField label={t('lists.columnLabels.template')} hint={t('sourcesPage.templateHint')}>
              <RecordPicker
                value={values.templateId}
                onChange={(templateId) => set({ templateId })}
                options={templates.map((template) => ({ value: template.recordName, label: template.name }))}
                disabled={locked}
                title={t('lists.columnLabels.template')}
                placeholder={t('sourcesPage.noTemplate')}
                clearLabel={t('sourcesPage.noTemplate')}
              />
            </PaneField>
          </PaneGrid>
        </PaneCard>

        {templateFields.length > 0 && (
          <PaneCard title={t('sourcesPage.templateFields')}>
            <PaneGrid>
              {templateFields.map((fieldDef) => (
                <PaneField key={fieldDef.keyId} label={fieldDef.label}>
                  <Input dir="auto" value={values.templateValues?.[fieldDef.keyId] ?? ''} onChange={(e) => setIn('templateValues', fieldDef.keyId, e.target.value)} />
                </PaneField>
              ))}
            </PaneGrid>
          </PaneCard>
        )}

        <PaneCard title={t('sourcesPage.text')}>
          <Textarea dir="auto" rows={8} aria-label={t('sourcesPage.text')} placeholder={t('sourcesPage.textPlaceholder')} value={values.text || ''} onChange={(e) => set({ text: e.target.value })} />
          <DictationButton className="self-start" value={values.text || ''} onChange={(text) => set({ text })} />
        </PaneCard>

        <PaneCard title={t('sourcesPage.citedBy')}>
          <SourceCitationsEditor ownerRecordName={activeId} ownerRecordType="Source" ownerRole="source" />
        </PaneCard>
        <PaneCard title={t('editor.person.media')}>
          <MediaRelationsEditor ownerRecordName={activeId} ownerRecordType="Source" />
        </PaneCard>
        <PaneCard title={t('editor.person.notes')}>
          <NotesEditor ownerRecordName={activeId} ownerRecordType="Source" />
        </PaneCard>
        <LabelsCard values={values.labels} onChange={(id, checked) => setIn('labels', id, checked)} />
        <PaneCard>
          <Switch className={paneSwitchClass} label={t('editor.person.bookmarked')} checked={!!values.bookmarked} onChange={(bookmarked) => set({ bookmarked })} disabled={locked} />
          <Switch className={paneSwitchClass} label={t('eventEditor.private')} checked={!!values.isPrivate} onChange={(isPrivate) => set({ isPrivate })} disabled={locked} />
        </PaneCard>
        <PaneCard title={t('editor.person.referenceNumbers')}>
          <PaneGrid>
            {REF_NUMBER_FIELDS.map((field) => (
              <PaneField key={field.id} label={t(`editor.person.refField.${field.id}`)}>
                <Input value={values.refNumbers?.[field.id] ?? ''} onChange={(e) => setIn('refNumbers', field.id, e.target.value)} />
              </PaneField>
            ))}
          </PaneGrid>
        </PaneCard>
      </fieldset>
      <RecordDates record={active} />
    </RecordPane>
  ) : null;

  if (loading && !sources.length) return <p className="p-10 text-sm text-muted-foreground">{t('common.loading')}</p>;

  return (
    <MasterDetailList
      title={t('sourcesPage.title')}
      total={sources.length}
      items={sortedSources}
      activeId={activeId}
      onPick={setActiveId}
      openRequest={querySourceId}
      renderRow={renderRow}
      searchText={searchText}
      placeholder={t('sourcePicker.search')}
      filters={(
        <>
          <ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} />
          <SortField value={sortProfile.sortKey} onChange={sortProfile.setSortKey} options={sourceSortOptions.map((option) => ({ value: option.key, label: option.label }))} />
          <GroupBySelect value={groupProfile.groupKey} onChange={groupProfile.setGroupKey} options={groupOptions} />
          <ColumnField columns={listColumns} isVisible={columnVisibility.isVisible} onToggle={columnVisibility.toggle} onReset={columnVisibility.resetToDefaults} label={t('lists.rowDetails')} />
        </>
      )}
      filterCount={scoped.scopeId ? 1 : 0}
      onResetFilters={() => scoped.setScopeId('')}
      exportColumns={listColumns}
      exportName="sources"
      primaryAction={newSource}
      emptyIcon={BookMarked}
      emptyTitle={t('sourcesPage.emptyTitle')}
      emptyHint={t('sourcesPage.emptyHint')}
      emptyAction={newSource}
      detail={detail}
      groupBy={groupProfile.activeGroup?.key === 'none' ? null : groupProfile.activeGroup}
      selection={selection}
      bulkBar={(
        <RecordBulkBar
          selection={selection}
          recordType="Source"
          exportRows={sortedSources}
          exportColumns={listColumns}
          exportFilename="sources-selected"
          onDeleted={(ids) => {
            if (ids.includes(activeId)) setActiveId(null);
          }}
        />
      )}
    />
  );
}
