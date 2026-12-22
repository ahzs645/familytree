/**
 * Suggest to-dos: pick what is missing, whose relatives to look at, tick the
 * people, and one to-do is added for each. What can be missing comes from the
 * research suggestions.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { generateResearchSuggestions } from '../lib/researchSuggestions.js';
import { Button } from './ui/Button.jsx';
import { DatePicker } from './ui/DatePicker.jsx';
import { Input, Textarea } from './ui/Input.jsx';
import { Select } from './ui/Select.jsx';
import { Sheet } from './ui/Sheet.jsx';
import { PaneField } from './editors/RecordPane.jsx';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { compareStrings, formatInteger, matchesSearchText } from '../lib/i18n.js';
import { hasRealName, localizeNoName } from '../lib/personDisplayName.js';
import { writeRef } from '../lib/schema.js';
import { generateId } from '../lib/ids.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { createWithChangeLog } from '../lib/recordWrite.js';
import { RelativesSelectionSheet } from './editors/RelativesSelectionSheet.jsx';

// Research suggestions are { key, i18nKey } objects (legacy paths may still pass
// raw strings). Resolve a stable category id from either shape.
const suggestionKey = (s) => (typeof s === 'string' ? s : s.key);

// Generators, in display order. `id` matches a researchSuggestions category
// (so the label comes from researchSuggestions.<id>) and `type` is the ToDo
// type the generated ToDos are tagged with.
const CREATORS = [
  { id: 'findBirthRecord', type: 'Research' },
  { id: 'findDeathRecord', type: 'Research' },
  { id: 'findMarriageRecord', type: 'Research' },
  { id: 'identifyParents', type: 'Research' },
  { id: 'identifySpousesChildren', type: 'Research' },
  { id: 'findSourceCitation', type: 'Source' },
  { id: 'addPortraitPhoto', type: 'Media' },
  { id: 'confirmFullName', type: 'Verify' },
];

export function ToDoWizardSheet({ open, ...props }) {
  return open ? <ToDoWizard {...props} /> : null;
}

function ToDoWizard({ onClose, onCreated }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const [loading, setLoading] = useState(true);
  // matchesByCreator: { [creatorId]: [{ recordName, fullName }] }
  const [matchesByCreator, setMatchesByCreator] = useState({});
  const [people, setPeople] = useState([]); // union of persons with any gap, for the picker
  const [currentCreator, setCurrentCreator] = useState(CREATORS[0].id);
  const [scopeAll, setScopeAll] = useState(true);
  const [scopePerson, setScopePerson] = useState('');
  // A custom scope is the reusable relative set returned by the selection
  // sheet. null means all people; an empty set means nothing is in scope.
  const [scopeIds, setScopeIds] = useState(null);
  const [scopeSheetOpen, setScopeSheetOpen] = useState(false);
  const [selected, setSelected] = useState(new Set()); // recordNames within current scope
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  // Pre-assign: priority + optional due date stamped on every ToDo this batch
  // creates (mirrors MFT's wizard, which lets you set these before generating).
  const [priority, setPriority] = useState('Normal');
  const [dueDate, setDueDate] = useState('');
  const [todoType, setTodoType] = useState('Research');
  const [todoStatus, setTodoStatus] = useState('Open');
  const [todoText, setTodoText] = useState('');

  const [loadFailed, setLoadFailed] = useState(false);
  useSheetBehavior(dialogRef, onClose);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMessage(null);
    (async () => {
      const suggestions = await generateResearchSuggestions();
      const grouped = {};
      const personById = new Map();
      const named = suggestions
        .map((item) => ({ ...item, fullName: localizeNoName(item.fullName) }))
        .sort((a, b) => Number(hasRealName(b)) - Number(hasRealName(a)) || compareStrings(a.fullName, b.fullName));
      for (const item of named) {
        personById.set(item.recordName, item.fullName);
        for (const suggestion of item.suggestions) {
          const id = suggestionKey(suggestion);
          (grouped[id] ||= []).push({ recordName: item.recordName, fullName: item.fullName });
        }
      }
      if (cancelled) return;
      setMatchesByCreator(grouped);
      setPeople([...personById].map(([recordName, fullName]) => ({ recordName, fullName })));
      const firstWithMatches = CREATORS.find((c) => (grouped[c.id] || []).length > 0);
      setCurrentCreator(firstWithMatches?.id || CREATORS[0].id);
      setScopeAll(true);
      setScopePerson('');
      setFilter('');
      setPriority('Normal');
      setDueDate('');
      setTodoType(firstWithMatches?.type || 'Research');
      setTodoStatus('Open');
      setTodoText('');
      setLoading(false);
    })().catch(() => {
      if (cancelled) return;
      setLoading(false);
      setLoadFailed(true);
    });
    return () => { cancelled = true; };
  }, []);

  // Matches for the current generator, narrowed to the chosen scope.
  const scopedMatches = useMemo(() => {
    const all = matchesByCreator[currentCreator] || [];
    if (scopeAll) return all;
    if (!scopeIds) return [];
    return all.filter((m) => scopeIds.has(m.recordName));
  }, [matchesByCreator, currentCreator, scopeAll, scopeIds]);

  // Default selection = everything in scope. Reset when scope/generator changes.
  useEffect(() => {
    setSelected(new Set(scopedMatches.map((m) => m.recordName)));
  }, [scopedMatches]);

  const filtered = useMemo(() => {
    if (!filter) return scopedMatches;
    return scopedMatches.filter((m) => matchesSearchText(m.fullName, filter));
  }, [scopedMatches, filter]);

  // Per-generator count within the active scope, for the left-hand list badges.
  const countFor = (creatorId) => {
    const all = matchesByCreator[creatorId] || [];
    if (scopeAll) return all.length;
    if (!scopeIds) return 0;
    return all.filter((m) => scopeIds.has(m.recordName)).length;
  };

  const creatorLabel = (id) => t(`researchSuggestions.${id}`);
  const selectedCount = selected.size;

  const totalMatches = useMemo(
    () => Object.values(matchesByCreator).reduce((sum, list) => sum + list.length, 0),
    [matchesByCreator],
  );

  const toggle = (recordName) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(recordName)) next.delete(recordName);
      else next.add(recordName);
      return next;
    });
  };

  const allVisibleSelected = filtered.length > 0 && filtered.every((m) => selected.has(m.recordName));
  const toggleAllVisible = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const m of filtered) {
        if (allVisibleSelected) next.delete(m.recordName);
        else next.add(m.recordName);
      }
      return next;
    });
  };

  const onCreate = async () => {
    const creator = CREATORS.find((c) => c.id === currentCreator);
    const chosen = scopedMatches.filter((m) => selected.has(m.recordName));
    if (chosen.length === 0) {
      setMessage(t('todosPage.wizard.pickOne'));
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const title = creatorLabel(creator.id);
      const createdTodos = [];
      const createdRelations = [];
      for (const match of chosen) {
        const todo = {
          recordName: generateId('todo'),
          recordType: 'ToDo',
          fields: {
            title: { value: title, type: 'STRING' },
            type: { value: todoType, type: 'STRING' },
            status: { value: todoStatus, type: 'STRING' },
            priority: { value: priority, type: 'STRING' },
            ...(dueDate ? { dueDate: { value: dueDate, type: 'STRING' } } : {}),
            description: { value: todoText.trim() || t('todosPage.wizard.defaultText', { name: match.fullName }), type: 'STRING' },
          },
        };
        createdTodos.push(todo);
        createdRelations.push({
          recordName: generateId('todo-rel'),
          recordType: 'ToDoRelation',
          fields: {
            todo: writeRef(todo.recordName, 'ToDo'),
            target: writeRef(match.recordName, 'Person'),
            targetType: { value: 'Person', type: 'STRING' },
          },
        });
      }
      for (const todo of createdTodos) await createWithChangeLog(todo);
      for (const relation of createdRelations) await createWithChangeLog(relation);
      // Drop the persons we just acted on so counts update and they leave the list.
      const usedIds = new Set(chosen.map((m) => m.recordName));
      setMatchesByCreator((prev) => ({
        ...prev,
        [creator.id]: (prev[creator.id] || []).filter((m) => !usedIds.has(m.recordName)),
      }));
      setMessage(t('todosPage.wizard.created', { count: createdTodos.length }));
      onCreated?.(createdTodos.length);
    } catch {
      setMessage(t('todosPage.wizard.error'));
    } finally {
      setBusy(false);
    }
  };

  const scopeName = people.find((person) => person.recordName === scopePerson)?.fullName || '';
  const options = (values, prefix) => values.map((value) => ({ value, label: t(`${prefix}.${value}`) }));

  return (
    <>
      <Sheet
        dialogRef={dialogRef}
        title={t('todosPage.wizard.title')}
        ariaLabel={t('todosPage.wizard.title')}
        maxWidth="max-w-xl"
        offset="pt-[5vh]"
        scroll="card"
        maxHeight="max-h-[90vh]"
        bodyClassName="flex flex-col gap-4 p-4"
        footer={(
          <>
            {message ? <p role="status" className="me-auto text-xs text-muted-foreground">{message}</p> : null}
            <Button size="md" onClick={onClose} disabled={busy}>{t('common.close')}</Button>
            <Button variant="primary" size="md" onClick={onCreate} disabled={busy || loading || selectedCount === 0}>
              {busy ? t('todosPage.wizard.creating') : t('todosPage.wizard.create', { count: selectedCount })}
            </Button>
          </>
        )}
      >
        {loading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t('todosPage.wizard.analyzing')}</p>
        ) : totalMatches === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">{t(loadFailed ? 'todosPage.wizard.loadError' : 'todosPage.wizard.emptyAll')}</p>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <PaneField label={t('todosPage.wizard.kind')} hint={t(`todosPage.wizard.explanation.${currentCreator}`)}>
                <Select
                  value={currentCreator}
                  onChange={setCurrentCreator}
                  options={CREATORS.map(({ id }) => ({ value: id, label: t('todosPage.wizard.kindCount', { name: creatorLabel(id), count: formatInteger(countFor(id)) }) }))}
                />
              </PaneField>
              <div className="min-w-0">
                <PaneField label={t('todosPage.wizard.scope')}>
                  <Select
                    value={scopeAll ? 'all' : 'person'}
                    onChange={(value) => (value === 'all' ? setScopeAll(true) : setScopeSheetOpen(true))}
                    options={[
                      { value: 'all', label: t('todosPage.wizard.scopeAll') },
                      { value: 'person', label: scopeAll || !scopeName ? t('todosPage.wizard.scopePerson') : t('todosPage.wizard.scopeOf', { name: scopeName }) },
                    ]}
                  />
                </PaneField>
                {scopeAll ? null : <Button variant="ghost" size="md" className="mt-1 px-2 text-interactive" onClick={() => setScopeSheetOpen(true)}>{t('relativeSelection.changeSet')}</Button>}
              </div>
            </div>
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                {t('todosPage.wizard.options')}
                <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                <PaneField label={t('todosPage.field.type')}>
                  <Select value={todoType} onChange={setTodoType} options={options(['Research', 'Verify', 'Source', 'Media', 'Cleanup'], 'todosPage.todoType')} />
                </PaneField>
                <PaneField label={t('todosPage.field.status')}>
                  <Select value={todoStatus} onChange={setTodoStatus} options={options(['Open', 'InProgress', 'Blocked', 'Done'], 'todosPage.status')} />
                </PaneField>
                <PaneField label={t('todosPage.field.priority')}>
                  <Select value={priority} onChange={setPriority} options={options(['Low', 'Normal', 'High'], 'todosPage.priority')} />
                </PaneField>
                <PaneField label={t('todosPage.field.dueDate')}>
                  <DatePicker value={dueDate} onChange={setDueDate} ariaLabel={t('todosPage.field.dueDate')} />
                </PaneField>
                <PaneField label={t('todosPage.wizard.text')} className="sm:col-span-2">
                  <Textarea dir="auto" rows={2} value={todoText} onChange={(e) => setTodoText(e.target.value)} placeholder={t('todosPage.wizard.textPlaceholder')} />
                </PaneField>
              </div>
            </details>
            <div>
              <div className="flex items-center gap-2">
                <Input type="search" dir="auto" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t('todosPage.wizard.filterPlaceholder')} aria-label={t('todosPage.wizard.filterPlaceholder')} />
                <Button size="md" className="shrink-0" onClick={toggleAllVisible} disabled={!filtered.length}>{allVisibleSelected ? t('lists.selectNone') : t('lists.selectAll')}</Button>
              </div>
              <div className="mt-2 max-h-[40vh] overflow-y-auto">
                {filtered.length === 0 ? (
                  <p className="p-5 text-center text-sm text-muted-foreground">{t('todosPage.wizard.noMatches')}</p>
                ) : filtered.map((m) => (
                  <label key={m.recordName} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-accent">
                    <input type="checkbox" checked={selected.has(m.recordName)} onChange={() => toggle(m.recordName)} />
                    <span className="block min-w-0 flex-1 truncate text-sm"><bdi>{m.fullName}</bdi></span>
                  </label>
                ))}
              </div>
            </div>
          </>
        )}
      </Sheet>
    <RelativesSelectionSheet
      open={scopeSheetOpen}
      onClose={() => setScopeSheetOpen(false)}
      persons={people}
      initialPersonId={scopePerson}
      initialRelationSet="ancestorsAndDescendants"
      onApply={(ids, selection) => {
        setScopeAll(false);
        setScopePerson(selection.personId);
        setScopeIds(ids);
      }}
    />
    </>
  );
}

export default ToDoWizardSheet;
