/** To-dos: what is still to be looked up, checked or tidied, and for whom. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ListChecks, Plus, Trash2, WandSparkles } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PaneCard, PaneField, PaneGrid, RecordPane } from '../components/editors/RecordPane.jsx';
import { RelatedEntries } from '../components/editors/RelatedEntries.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { GroupBySelect } from '../components/lists/GroupBySelect.jsx';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { RecordBulkBar } from '../components/lists/RecordBulkBar.jsx';
import { ColumnField, SortField } from '../components/lists/listFilterFields.jsx';
import { useColumnVisibility } from '../components/lists/useColumnVisibility.js';
import { useGroupProfile } from '../components/lists/useGroupProfile.js';
import { useListSelection } from '../components/lists/useListSelection.js';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { useSortProfile } from '../components/lists/useSortProfile.js';
import { ToDoWizardSheet } from '../components/ToDoWizardSheet.jsx';
import { DatePicker } from '../components/ui/DatePicker.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { logRecordDeleted } from '../lib/changeLog.js';
import { confirmDelete } from '../lib/confirmDelete.js';
import { TODO_PRIORITY_BUILTINS, TODO_STATUS_BUILTINS, listCustomTypes, mergeWithBuiltins, saveCustomType } from '../lib/customTypes.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { useRecords } from '../lib/data/useRecords.js';
import { compareStrings } from '../lib/i18n.js';
import { generateId } from '../lib/ids.js';
import { compareListValues, dateSortValue, todoScheduleBucket } from '../lib/listGrouping.js';
import { isRecordLocked } from '../lib/recordLock.js';
import { applyValuesToRecord, createWithChangeLog, deleteWithChangeLog, stringField } from '../lib/recordWrite.js';
import { readRef, writeRef } from '../lib/schema.js';
import { formatEventDate } from '../utils/formatDate.js';

const TARGET_TYPES = ['Person', 'Family', 'Source', 'Place', 'PersonEvent', 'FamilyEvent', 'MediaPicture', 'MediaPDF', 'MediaURL'];
const TODO_FIELDS = ['title', 'type', 'status', 'priority', 'dueDate'];
const TODO_TYPE_BUILTINS = [
  { id: 'Research', label: 'Research' },
  { id: 'Verify', label: 'Verify' },
  { id: 'Source', label: 'Source' },
  { id: 'Media', label: 'Media' },
  { id: 'Cleanup', label: 'Cleanup' },
];
const COMPLETED_STATUSES = new Set(['done', 'completed', 'complete', 'closed']);

/** The three lists a to-do picks from; people can add their own entries to each. */
const CATALOGS = {
  type: { category: 'todo', builtins: TODO_TYPE_BUILTINS, labels: 'todosPage.todoType', prompt: 'addTypePrompt', title: 'addTypeTitle' },
  status: { category: 'todoStatus', builtins: TODO_STATUS_BUILTINS, labels: 'todosPage.status', prompt: 'addStatusPrompt', title: 'addStatusTitle' },
  priority: { category: 'todoPriority', builtins: TODO_PRIORITY_BUILTINS, labels: 'todosPage.priority', prompt: 'addPriorityPrompt', title: 'addPriorityTitle' },
};
const ADD_ENTRY = ' add';
const DEFAULTS = { type: 'Research', status: 'Open', priority: 'Normal' };

const todoTitle = (record) => record?.fields?.title?.value || record?.fields?.name?.value || '';
const todoText = (record) => record.fields?.description?.value || record.fields?.text?.value || '';
// Types were always stored by label, statuses and priorities by id.
const entryValue = (name, entry) => (name === 'type' ? entry.label : entry.id || entry.label);

function toTodoValues(record) {
  return {
    title: record.fields?.title?.value || '',
    type: record.fields?.type?.value || 'Research',
    status: record.fields?.status?.value || 'Open',
    priority: record.fields?.priority?.value || 'Normal',
    dueDate: record.fields?.dueDate?.value || '',
    description: record.fields?.description?.value || record.fields?.text?.value || '',
  };
}

function applyTodoValues(record, values) {
  const next = applyValuesToRecord(record, values, { fields: TODO_FIELDS });
  const description = stringField(values.description);
  if (description) {
    next.fields.description = description;
    next.fields.text = { ...description };
  } else {
    delete next.fields.description;
    delete next.fields.text;
  }
  return next;
}

export default function ToDos() {
  const modal = useModal();
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const queryTodoId = searchParams.get('todoId');
  const {
    rows: todos, loading, active, activeId, setActiveId, values, setValues,
    dirty, saving, status, setStatus, flashStatus, onCreate, onSave: saveTodo, onToggleLock,
  } = useRecordEditor({
    recordType: 'ToDo',
    idPrefix: 'todo',
    fields: TODO_FIELDS,
    labelOf: todoTitle,
    createValues: () => ({ title: t('todosPage.newTitle'), ...DEFAULTS }),
    toValues: toTodoValues,
    applyValues: applyTodoValues,
    savedMessage: t('todosPage.saved'),
  });
  const { records: relations } = useRecords('ToDoRelation');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [catalogs, setCatalogs] = useState(() => Object.fromEntries(Object.entries(CATALOGS).map(([name, catalog]) => [name, catalog.builtins])));

  const recordsByType = {
    Person: useRecords('Person').records,
    Family: useRecords('Family').records,
    Source: useRecords('Source').records,
    Place: useRecords('Place').records,
    PersonEvent: useRecords('PersonEvent').records,
    FamilyEvent: useRecords('FamilyEvent').records,
    MediaPicture: useRecords('MediaPicture').records,
    MediaPDF: useRecords('MediaPDF').records,
    MediaURL: useRecords('MediaURL').records,
  };
  const entryLabel = useCallback((name, value) => {
    const entry = catalogs[name].find((item) => [item.id, item.label].includes(value));
    return value ? t(`${CATALOGS[name].labels}.${entry?.id || value}`, { defaultValue: entry?.label || value }) : '';
  }, [catalogs, t]);

  const listColumns = useMemo(() => [
    { key: 'title', label: t('todosPage.field.title'), alwaysVisible: true, exportValue: todoTitle },
    { key: 'status', label: t('todosPage.field.status'), exportValue: (record) => entryLabel('status', record.fields?.status?.value || DEFAULTS.status) },
    { key: 'priority', label: t('todosPage.field.priority'), exportValue: (record) => entryLabel('priority', record.fields?.priority?.value || DEFAULTS.priority) },
    { key: 'dueDate', label: t('todosPage.field.dueDate'), exportValue: (record) => record.fields?.dueDate?.value || '' },
    { key: 'type', label: t('todosPage.field.type'), defaultVisible: false, exportValue: (record) => entryLabel('type', record.fields?.type?.value) },
    { key: 'description', label: t('todosPage.field.description'), defaultVisible: false, exportValue: todoText },
    { key: 'recordId', label: t('lists.columnLabels.recordId'), defaultVisible: false, exportValue: (record) => record.recordName },
  ], [entryLabel, t]);
  const columnVisibility = useColumnVisibility('todos', listColumns);
  const scoped = useScopedRows(todos, { entityType: 'ToDo', rowIds: (record) => record.recordName });
  const todoSortOptions = useMemo(() => {
    const byTitle = (a, b) => compareListValues(todoTitle(a), todoTitle(b), 'asc', compareStrings);
    // In the order the lists are kept, so High comes after Normal, not before Low.
    const byEntry = (name, direction) => (a, b) => {
      const rank = (record) => {
        const value = record.fields?.[name]?.value;
        const index = catalogs[name].findIndex((entry) => [entry.id, entry.label].includes(value));
        return index < 0 ? null : index;
      };
      return compareListValues(rank(a), rank(b), direction, (x, y) => x - y) || byTitle(a, b);
    };
    return [
      { key: 'title', label: t('todosPage.field.title'), compare: byTitle },
      { key: 'dueDate', label: t('todosPage.field.dueDate'), compare: (a, b) => compareListValues(dateSortValue(a.fields?.dueDate?.value), dateSortValue(b.fields?.dueDate?.value), 'asc') || byTitle(a, b) },
      { key: 'status', label: t('todosPage.field.status'), compare: byEntry('status', 'asc') },
      { key: 'priority', label: t('todosPage.field.priority'), compare: byEntry('priority', 'desc') },
      { key: 'type', label: t('todosPage.field.type'), compare: byEntry('type', 'asc') },
    ];
  }, [catalogs, t]);
  const sortProfile = useSortProfile('todos', todoSortOptions, 'title');
  const sortedTodos = sortProfile.sort(scoped.rows);
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    ...['type', 'priority', 'status'].map((name) => ({
      key: name,
      label: t(`todosPage.field.${name}`),
      getGroup: (record) => {
        const value = record.fields?.[name]?.value;
        return value ? { key: value, label: entryLabel(name, value) } : t('lists.unknownGroup');
      },
    })),
    { key: 'schedule', label: t('lists.groups.schedule'), getGroup: (record) => {
      const key = todoScheduleBucket(record.fields?.dueDate?.value, record.fields?.status?.value);
      return { key, label: t(`lists.groups.${key}`) };
    } },
  ], [entryLabel, t]);
  const groupProfile = useGroupProfile('todos', groupOptions);

  const todoIds = useMemo(() => sortedTodos.map((todo) => todo.recordName), [sortedTodos]);
  const selection = useListSelection(todoIds);

  const bulkDeleteTodos = async (ids) => {
    const idSet = new Set(ids);
    const ownedRelations = relations.filter((relation) => idSet.has(readRef(relation.fields?.todo)));
    await getAppDataClient().records.transaction({
      deleteRecordNames: [...ids, ...ownedRelations.map((relation) => relation.recordName)],
    });
    for (const id of ids) await logRecordDeleted(id, 'ToDo');
    for (const relation of ownedRelations) await logRecordDeleted(relation.recordName, 'ToDoRelation');
  };

  useEffect(() => {
    if (!queryTodoId || todos.length === 0) return;
    if (todos.some((todo) => todo.recordName === queryTodoId)) setActiveId(queryTodoId);
  }, [queryTodoId, todos, setActiveId]);
  const loadCatalog = useCallback(async (name) => {
    const { category, builtins } = CATALOGS[name];
    const entries = mergeWithBuiltins(builtins, await listCustomTypes(category));
    setCatalogs((current) => ({ ...current, [name]: entries }));
  }, []);
  useEffect(() => { for (const name of Object.keys(CATALOGS)) loadCatalog(name); }, [loadCatalog]);

  const activeRelations = useMemo(() => relations.filter((r) => readRef(r.fields?.todo) === activeId), [relations, activeId]);

  const onSave = useCallback(async () => {
    const savable = !!active && !isRecordLocked(active);
    await saveTodo();
    if (savable) flashStatus(t('todosPage.saved'));
  }, [active, saveTodo, flashStatus, t]);

  const onDeleteCompleted = async () => {
    const completed = todos.filter((todo) => COMPLETED_STATUSES.has(String(todo.fields?.status?.value || '').toLowerCase()));
    if (completed.length === 0) {
      flashStatus(t('todosPage.noCompleted'));
      return;
    }
    if (!(await modal.confirm(t('todosPage.deleteCompletedConfirm', { count: completed.length }), {
      title: t('todosPage.deleteCompletedTitle'),
      okLabel: t('todosPage.deleteCompletedOk'),
      destructive: true,
    }))) return;
    const completedIds = new Set(completed.map((todo) => todo.recordName));
    const completedRelations = relations.filter((relation) => completedIds.has(readRef(relation.fields?.todo)));
    await getAppDataClient().records.transaction({
      deleteRecordNames: [...completedIds, ...completedRelations.map((relation) => relation.recordName)],
    });
    for (const todo of completed) await logRecordDeleted(todo.recordName, 'ToDo');
    for (const relation of completedRelations) await logRecordDeleted(relation.recordName, 'ToDoRelation');
    flashStatus(t('todosPage.deletedCompleted', { count: completed.length }));
  };

  const onDelete = async () => {
    if (!active) return;
    if (isRecordLocked(active)) {
      setStatus(t('editor.unlockBeforeDeleting'));
      return;
    }
    if (!(await confirmDelete(modal, t('todosPage.deleteConfirm'), { title: t('todosPage.deleteTitle'), okLabel: t('todosPage.deleteOk'), destructive: true }))) return;
    await getAppDataClient().records.transaction({
      deleteRecordNames: [active.recordName, ...activeRelations.map((r) => r.recordName)],
    });
    await logRecordDeleted(active.recordName, 'ToDo');
    for (const relation of activeRelations) await logRecordDeleted(relation.recordName, 'ToDoRelation');
  };

  const chooseEntry = async (name, value) => {
    if (value !== ADD_ENTRY) {
      setValues((current) => ({ ...current, [name]: value }));
      return;
    }
    const { category, prompt, title } = CATALOGS[name];
    const label = (await modal.prompt(t(`todosPage.${prompt}`), '', { title: t(`todosPage.${title}`) }))?.trim();
    if (!label) return;
    const saved = await saveCustomType(category, { label });
    await loadCatalog(name);
    setValues((current) => ({ ...current, [name]: entryValue(name, saved) }));
  };

  const addRelation = async (target) => {
    if (!activeId || !target) return;
    await createWithChangeLog({
      recordName: generateId('tdr'),
      recordType: 'ToDoRelation',
      fields: {
        todo: writeRef(activeId, 'ToDo'),
        target: writeRef(target.recordName, target.recordType),
        targetType: { value: target.recordType, type: 'STRING' },
      },
    });
  };

  const removeRelation = async (relation) => {
    await deleteWithChangeLog(relation.recordName, 'ToDoRelation');
  };

  const shows = columnVisibility.isVisible;
  const renderRow = (record) => (
    <ListRowText
      title={todoTitle(record) || t('todosPage.untitled')}
      meta={listColumns
        .filter((column) => column.key !== 'title' && shows(column.key))
        .map((column) => (column.key === 'dueDate' && record.fields?.dueDate?.value
          ? t('todosPage.dueOn', { date: formatEventDate(record.fields.dueDate.value) })
          : column.exportValue(record)))}
    />
  );
  const searchText = useCallback((record) => [
    todoTitle(record), todoText(record), ...['type', 'status', 'priority'].map((name) => entryLabel(name, record.fields?.[name]?.value)),
  ].join(' '), [entryLabel]);

  const locked = isRecordLocked(active);
  const set = (patch) => setValues({ ...values, ...patch });
  const entrySelect = (name) => {
    const options = catalogs[name].map((entry) => ({ value: entryValue(name, entry), label: entryLabel(name, entryValue(name, entry)) }));
    const value = values[name] || DEFAULTS[name];
    if (!options.some((option) => option.value === value)) options.push({ value, label: entryLabel(name, value) });
    return (
      <PaneField label={t(`todosPage.field.${name}`)}>
        <Select value={value} onChange={(next) => chooseEntry(name, next)} disabled={locked} options={[...options, { value: ADD_ENTRY, label: t('todosPage.addEntry') }]} />
      </PaneField>
    );
  };
  const newTodo = { label: t('todosPage.newTodo'), icon: Plus, onClick: onCreate };

  const detail = active ? (
    <RecordPane
      title={todoTitle(active) || t('todosPage.untitled')}
      record={active}
      status={status}
      dirty={dirty}
      saving={saving}
      onSave={onSave}
      onDelete={onDelete}
      onToggleLock={onToggleLock}
    >
      <fieldset disabled={locked} className="contents">
        <PaneCard>
          <PaneField label={t('todosPage.field.title')}><Input dir="auto" value={values.title || ''} onChange={(event) => set({ title: event.target.value })} /></PaneField>
          <PaneGrid>
            {entrySelect('status')}
            <PaneField label={t('todosPage.field.dueDate')}><DatePicker value={values.dueDate || ''} onChange={(dueDate) => set({ dueDate })} disabled={locked} /></PaneField>
            {entrySelect('priority')}
            {entrySelect('type')}
          </PaneGrid>
          <PaneField label={t('todosPage.field.description')}><Textarea dir="auto" rows={6} value={values.description || ''} onChange={(event) => set({ description: event.target.value })} /></PaneField>
        </PaneCard>
        <PaneCard title={t('todosPage.about')}>
          <RelatedEntries relations={activeRelations} types={TARGET_TYPES} recordsByType={recordsByType} onAdd={addRelation} onRemove={removeRelation} disabled={locked} />
        </PaneCard>
      </fieldset>
    </RecordPane>
  ) : null;

  if (loading && !todos.length) return <p className="p-10 text-sm text-muted-foreground">{t('common.loading')}</p>;

  return (
    <>
      <ToDoWizardSheet open={wizardOpen} onClose={() => setWizardOpen(false)} />
      <MasterDetailList
        title={t('todosPage.title')}
        items={sortedTodos}
        total={todos.length}
        activeId={activeId}
        onPick={setActiveId}
        openRequest={queryTodoId}
        renderRow={renderRow}
        searchText={searchText}
        placeholder={t('todosPage.searchPlaceholder')}
        notice={active ? null : status}
        filters={(
          <>
            <ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} />
            <SortField value={sortProfile.sortKey} onChange={sortProfile.setSortKey} options={todoSortOptions.map((option) => ({ value: option.key, label: option.label }))} />
            <GroupBySelect value={groupProfile.groupKey} onChange={groupProfile.setGroupKey} options={groupOptions} />
            <ColumnField columns={listColumns} isVisible={columnVisibility.isVisible} onToggle={columnVisibility.toggle} onReset={columnVisibility.resetToDefaults} label={t('lists.rowDetails')} />
          </>
        )}
        filterCount={scoped.scopeId ? 1 : 0}
        onResetFilters={() => scoped.setScopeId('')}
        menuItems={[
          { key: 'wizard', label: t('todosPage.suggest'), icon: WandSparkles, onSelect: () => setWizardOpen(true) },
          todos.length ? { key: 'delete-completed', label: t('todosPage.deleteCompleted'), icon: Trash2, onSelect: onDeleteCompleted, destructive: true } : null,
        ].filter(Boolean)}
        exportColumns={listColumns}
        exportName="todos"
        primaryAction={newTodo}
        emptyIcon={ListChecks}
        emptyTitle={t('todosPage.empty.title')}
        emptyHint={t('todosPage.empty.body')}
        emptyAction={newTodo}
        detail={detail}
        groupBy={groupProfile.activeGroup?.key === 'none' ? null : groupProfile.activeGroup}
        selection={selection}
        bulkBar={(
          <RecordBulkBar
            selection={selection}
            recordType="ToDo"
            onDelete={bulkDeleteTodos}
            exportRows={sortedTodos}
            exportColumns={listColumns}
            exportFilename="todos-selected"
          />
        )}
      />
    </>
  );
}
