import React, { useRef, useState } from 'react';
import { Sheet } from './ui/Sheet.jsx';
import { Button } from './ui/Button.jsx';
import { DatePicker } from './ui/DatePicker.jsx';
import { Input, Textarea } from './ui/Input.jsx';
import { Select } from './ui/Select.jsx';
import { PaneField, PaneGrid } from './editors/RecordPane.jsx';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { createRecordEnvelope, createWithChangeLog } from '../lib/recordWrite.js';
import { writeRef } from '../lib/schema.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';

const TYPES = ['Research', 'Verify', 'Source', 'Media', 'Cleanup'];
const PRIORITIES = ['Low', 'Normal', 'High'];
const STATUSES = ['Open', 'InProgress', 'Blocked', 'Done'];

/** Prefilled, editable ToDo form opened from a Research Assistant question. */
export function ResearchToDoSheet({ question, title, text, onClose, onCreated }) {
  const { t } = useTranslation();
  const [values, setValues] = useState({
    title: title || '',
    type: question?.category === 'sources' ? 'Source' : 'Research',
    priority: 'Normal',
    status: 'Open',
    dueDate: '',
    text: text || '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef(null);
  useSheetBehavior(dialogRef, onClose);

  const set = (key, value) => setValues((current) => ({ ...current, [key]: value }));
  const create = async () => {
    if (!values.title.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const todo = createRecordEnvelope('ToDo', 'todo', {
        title: values.title.trim(),
        type: values.type,
        status: values.status,
        priority: values.priority,
        dueDate: values.dueDate,
        description: values.text.trim(),
        text: values.text.trim(),
      });
      const relation = createRecordEnvelope('ToDoRelation', 'tdr');
      relation.fields.todo = writeRef(todo.recordName, 'ToDo');
      relation.fields.target = writeRef(question.personId, 'Person');
      relation.fields.targetType = { value: 'Person', type: 'STRING' };
      await createWithChangeLog(todo);
      await createWithChangeLog(relation);
      onCreated?.(todo);
      onClose?.();
    } catch {
      setError(t('research.todoError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('research.todoForm.title')}
      subtitle={t('research.todoForm.subtitle')}
      ariaLabel={t('research.todoForm.title')}
      maxWidth="max-w-lg"
      scroll="card"
      footer={(
        <>
          <Button size="md" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
          <Button variant="primary" size="md" onClick={create} disabled={busy || !values.title.trim()}>{busy ? t('research.creating') : t('research.createTodo')}</Button>
        </>
      )}
      bodyClassName="flex flex-col gap-4 p-4"
    >
      <PaneField label={t('todosPage.field.title')}>
        <Input dir="auto" data-autofocus value={values.title} onChange={(event) => set('title', event.target.value)} />
      </PaneField>
      <PaneGrid>
        <PaneField label={t('todosPage.field.type')}>
          <Select value={values.type} onChange={(value) => set('type', value)} options={TYPES.map((value) => ({ value, label: t(`todosPage.todoType.${value}`) }))} />
        </PaneField>
        <PaneField label={t('todosPage.field.priority')}>
          <Select value={values.priority} onChange={(value) => set('priority', value)} options={PRIORITIES.map((value) => ({ value, label: t(`todosPage.priority.${value}`) }))} />
        </PaneField>
        <PaneField label={t('todosPage.field.status')}>
          <Select value={values.status} onChange={(value) => set('status', value)} options={STATUSES.map((value) => ({ value, label: t(`todosPage.status.${value}`) }))} />
        </PaneField>
        <PaneField label={t('todosPage.field.dueDate')}>
          <DatePicker value={values.dueDate} onChange={(value) => set('dueDate', value)} ariaLabel={t('todosPage.field.dueDate')} />
        </PaneField>
      </PaneGrid>
      <PaneField label={t('research.todoForm.text')}>
        <Textarea dir="auto" rows={4} value={values.text} onChange={(event) => set('text', event.target.value)} />
      </PaneField>
      {error ? <p role="alert" className="text-sm text-destructive-text">{error}</p> : null}
    </Sheet>
  );
}

export default ResearchToDoSheet;
