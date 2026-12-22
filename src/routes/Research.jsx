/** Research: questions about what the tree does not know yet, one at a time. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CircleCheck, ListPlus, NotebookPen, RotateCcw, SkipForward, Undo2, UserRound } from 'lucide-react';
import { useNavigate } from 'react-router';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PlacePickerSheet } from '../components/editors/PlacePickerSheet.jsx';
import { PaneCard, PaneField, PaneRow, PaneRows, RecordPane } from '../components/editors/RecordPane.jsx';
import { RecordPicker } from '../components/editors/RecordPicker.jsx';
import { SourcePickerSheet } from '../components/editors/SourcePickerSheet.jsx';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { ColumnField, FilterField, FilterSelect } from '../components/lists/listFilterFields.jsx';
import { ResearchToDoSheet } from '../components/ResearchToDoSheet.jsx';
import { Button } from '../components/ui/Button.jsx';
import { DatePicker } from '../components/ui/DatePicker.jsx';
import { Textarea } from '../components/ui/Input.jsx';
import { Sheet } from '../components/ui/Sheet.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { eventTypeLabel } from '../lib/catalogs.js';
import { listCustomFilters, runCustomFilter } from '../lib/customScopes.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { useRecords } from '../lib/data/useRecords.js';
import { compareStrings, formatDateTime } from '../lib/i18n.js';
import { generateId } from '../lib/ids.js';
import { localizeNoName } from '../lib/personDisplayName.js';
import { recordTitle } from '../lib/recordText.js';
import {
  buildResearchQuestions,
  DEFAULT_RESEARCH_OPTIONS,
  normalizeResearchOptions,
  RESEARCH_CATEGORIES,
  saveResearchEventAnswer,
} from '../lib/researchQuestions.js';
import { readConclusionType, readField, readRef } from '../lib/schema.js';
import { personSummary, placeSummary, sourceSummary } from '../models/index.js';
import { formatEventDate } from '../utils/formatDate.js';

const STATE_KEY = 'researchAssistantState';
const OPTIONS_KEY = 'researchAssistantOptions';
const JOURNAL_KEY = 'researchJournal';

function normalizeState(value) {
  return {
    done: { ...(value?.done || {}) },
    ignored: { ...(value?.ignored || {}) },
    ignoredEntities: { ...(value?.ignoredEntities || {}) },
    notes: { ...(value?.notes || {}) },
  };
}

function questionText(question, t) {
  return t(`research.questions.${question.kind}`, {
    name: localizeNoName(question.personName),
    partner: question.partnerName || t('research.unknownPartner'),
  });
}

export default function Research() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const personRows = useRecords('Person');
  const familyRows = useRecords('Family');
  const childRows = useRecords('ChildRelation');
  const personEventRows = useRecords('PersonEvent');
  const familyEventRows = useRecords('FamilyEvent');
  const sourceRelationRows = useRecords('SourceRelation');
  const sourceRows = useRecords('Source');
  const placeRows = useRecords('Place');
  const groupRows = useRecords('PersonGroup');
  const groupRelationRows = useRecords('PersonGroupRelation');

  const [state, setState] = useState(() => normalizeState(null));
  const [options, setOptions] = useState(DEFAULT_RESEARCH_OPTIONS);
  const [smartFilters, setSmartFilters] = useState([]);
  const [scopeIds, setScopeIds] = useState(null);
  const [ready, setReady] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [selectedId, setSelectedId] = useState('');
  const [logOpen, setLogOpen] = useState(false);
  const [answerDate, setAnswerDate] = useState('');
  const [answerNote, setAnswerNote] = useState('');
  const [placePickerOpen, setPlacePickerOpen] = useState(false);
  const [sourcePickerOpen, setSourcePickerOpen] = useState(false);
  const [todoQuestion, setTodoQuestion] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [journal, setJournal] = useState([]);

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(''), 2500);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [savedState, savedOptions, filters, savedJournal] = await Promise.all([
        getAppDataClient().meta.get(STATE_KEY),
        getAppDataClient().meta.get(OPTIONS_KEY),
        listCustomFilters('Person'),
        getAppDataClient().meta.get(JOURNAL_KEY),
      ]);
      if (cancelled) return;
      setState(normalizeState(savedState));
      setOptions(normalizeResearchOptions(savedOptions));
      setSmartFilters(filters);
      setJournal(Array.isArray(savedJournal) ? savedJournal : []);
      setReady(true);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (options.targetPersonId || options.scopeMode === 'all') {
      setScopeIds(null);
      return;
    }
    if (options.scopeMode === 'personGroup') {
      setScopeIds(new Set(groupRelationRows.records
        .filter((relation) => readRef(relation.fields?.personGroup) === options.personGroupId)
        .map((relation) => readRef(relation.fields?.person))
        .filter(Boolean)));
      return;
    }
    const smartFilter = smartFilters.find((item) => item.id === options.smartFilterId);
    if (!smartFilter) {
      setScopeIds(new Set());
      return;
    }
    let cancelled = false;
    setScopeIds(new Set());
    runCustomFilter(smartFilter).then((result) => {
      if (!cancelled) setScopeIds(new Set(result.records.map((record) => record.recordName)));
    });
    return () => { cancelled = true; };
  }, [groupRelationRows.records, options.personGroupId, options.scopeMode, options.smartFilterId, options.targetPersonId, smartFilters]);

  const personOptions = useMemo(() => personRows.records
    .map((record) => ({ value: record.recordName, label: recordTitle(record, { t }) }))
    .sort((a, b) => compareStrings(a.label, b.label)), [personRows.records, t]);
  const personById = useMemo(() => new Map(personRows.records.map((record) => [record.recordName, record])), [personRows.records]);
  const familyById = useMemo(() => new Map(familyRows.records.map((record) => [record.recordName, record])), [familyRows.records]);
  const placeById = useMemo(() => new Map(placeRows.records.map((record) => [record.recordName, placeSummary(record)])), [placeRows.records]);
  const sourceById = useMemo(() => new Map(sourceRows.records.map((record) => [record.recordName, sourceSummary(record)])), [sourceRows.records]);

  const generated = useMemo(() => buildResearchQuestions({
    persons: personRows.records,
    families: familyRows.records,
    childRelations: childRows.records,
    personEvents: personEventRows.records,
    familyEvents: familyEventRows.records,
    sourceRelations: sourceRelationRows.records,
    places: placeRows.records,
  }, options, scopeIds), [childRows.records, familyEventRows.records, familyRows.records, options, personEventRows.records, personRows.records, placeRows.records, scopeIds, sourceRelationRows.records]);

  // In category order, so that grouping the list keeps the categories together.
  const openQuestions = useMemo(() => generated
    .filter((question) => (
      !state.done[question.id]
      && !state.ignored[question.id]
      && !state.ignoredEntities[question.personId]
      && (categoryFilter === 'all' || question.category === categoryFilter)
    ))
    .map((question) => ({ ...question, recordName: question.id }))
    .sort((a, b) => RESEARCH_CATEGORIES.indexOf(a.category) - RESEARCH_CATEGORIES.indexOf(b.category)), [categoryFilter, generated, state]);
  useEffect(() => {
    if (!openQuestions.some((question) => question.id === selectedId)) setSelectedId(openQuestions[0]?.id || '');
  }, [openQuestions, selectedId]);

  const selected = openQuestions.find((question) => question.id === selectedId) || null;
  useEffect(() => {
    setAnswerDate('');
    setAnswerNote('');
  }, [selectedId]);

  const loading = !ready || [personRows, familyRows, childRows, personEventRows, familyEventRows, sourceRelationRows, sourceRows, placeRows].some((row) => row.loading);
  const persistState = async (next) => {
    const normalized = normalizeState(typeof next === 'function' ? next(state) : next);
    setState(normalized);
    await getAppDataClient().meta.set(STATE_KEY, normalized);
  };
  const updateOptions = async (patch) => {
    const next = normalizeResearchOptions({ ...options, ...patch });
    setOptions(next);
    await getAppDataClient().meta.set(OPTIONS_KEY, next);
  };
  const mark = (question, field, note = '') => persistState((current) => ({
    ...current,
    [field]: { ...current[field], [question.id]: true },
    notes: note ? { ...current.notes, [question.id]: note } : current.notes,
  }));
  const completeWithMessage = async (question, text) => {
    await mark(question, 'done', text);
    setMessage(t('research.answerSaved'));
  };
  const saveDate = async () => {
    if (!selected || !answerDate || busy) return;
    setBusy(true);
    try {
      await saveResearchEventAnswer(selected, { date: answerDate });
      await completeWithMessage(selected, answerDate);
    } catch {
      setMessage(t('research.answerError'));
    } finally {
      setBusy(false);
    }
  };
  const choosePlace = async (place) => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await saveResearchEventAnswer(selected, { placeId: place.recordName });
      await completeWithMessage(selected, placeSummary(place)?.displayName || '');
    } catch {
      setMessage(t('research.answerError'));
    } finally {
      setBusy(false);
    }
  };
  const addJournalEntry = async (text) => {
    const next = [{ id: generateId('rj'), createdAt: new Date().toISOString(), text }, ...journal];
    setJournal(next);
    await getAppDataClient().meta.set(JOURNAL_KEY, next);
  };

  const selectedPerson = selected ? personById.get(selected.personId) : null;
  const context = useMemo(() => selected ? buildContext(selected, {
    persons: personRows.records,
    families: familyRows.records,
    childRelations: childRows.records,
    personEvents: personEventRows.records,
    familyEvents: familyEventRows.records,
    sourceRelations: sourceRelationRows.records,
    personById,
    familyById,
    placeById,
    sourceById,
  }) : null, [childRows.records, familyById, familyEventRows.records, familyRows.records, personById, personEventRows.records, personRows.records, placeById, selected, sourceById, sourceRelationRows.records]);

  const searchText = useCallback((question) => `${localizeNoName(question.personName)} ${questionText(question, t)}`, [t]);
  const groupBy = useMemo(() => ({
    key: 'category',
    getGroup: (question) => ({ key: question.category, label: t(`research.categories.${question.category}`) }),
  }), [t]);

  if (loading) return <p className="p-10 text-sm text-muted-foreground">{t('research.analyzing')}</p>;

  const life = [personSummary(selectedPerson)?.birthDate, personSummary(selectedPerson)?.deathDate].filter(Boolean).join(' – ');
  const openNewRelative = (relation) => navigate(`/person/new?relation=${relation}&anchor=${encodeURIComponent(selected.personId)}`, { state: { intent: 'create' } });
  const skipPerson = () => persistState((current) => ({ ...current, ignoredEntities: { ...current.ignoredEntities, [selected.personId]: true } }));
  const skippedCount = Object.keys(state.ignored).length + Object.keys(state.ignoredEntities).length;

  const detail = selected ? (
    <RecordPane
      key={selected.id}
      title={t(`research.questionNames.${selected.kind}`)}
      meta={localizeNoName(selected.personName)}
      status={message}
      menuItems={[
        { label: t('research.createTodo'), icon: ListPlus, onClick: () => setTodoQuestion(selected) },
        { label: t('research.openPerson'), icon: UserRound, onClick: () => navigate(`/person/${selected.personId}`) },
        { label: t('research.ignoreAll'), icon: SkipForward, onClick: skipPerson },
      ]}
    >
      <PaneCard>
        <p className="text-base">{questionText(selected, t)}</p>
        {selected.kind.endsWith('Date') ? (
          <div className="flex flex-wrap items-end gap-2">
            <PaneField label={t('research.enterDate')} className="flex-1 basis-56">
              <DatePicker value={answerDate} onChange={setAnswerDate} />
            </PaneField>
            <Button variant="primary" size="md" onClick={saveDate} disabled={!answerDate || busy}>{t('research.saveAnswer')}</Button>
          </div>
        ) : null}
        {selected.kind.endsWith('Place') ? (
          <Button variant="primary" size="md" className="self-start" onClick={() => setPlacePickerOpen(true)} disabled={busy}>{t('research.selectExistingPlace')}</Button>
        ) : null}
        {selected.kind === 'personSource' ? (
          <Button variant="primary" size="md" className="self-start" onClick={() => setSourcePickerOpen(true)}>{t('research.selectExistingSource')}</Button>
        ) : null}
        {selected.kind === 'parents' ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="md" onClick={() => openNewRelative('father')}>{t('research.addFather')}</Button>
            <Button size="md" onClick={() => openNewRelative('mother')}>{t('research.addMother')}</Button>
          </div>
        ) : null}
        {selected.kind === 'partner' ? (
          <Button variant="primary" size="md" className="self-start" onClick={() => openNewRelative('partner')}>{t('research.addPartner')}</Button>
        ) : null}
        <PaneField label={t('research.answerNote')}>
          <Textarea dir="auto" rows={3} value={answerNote} onChange={(event) => setAnswerNote(event.target.value)} placeholder={t('research.answerNotePlaceholder')} />
        </PaneField>
        <div className="flex flex-wrap gap-2">
          <Button size="md" onClick={() => completeWithMessage(selected, answerNote.trim() || t('research.dontKnow'))}>{t('research.dontKnow')}</Button>
          <Button size="md" onClick={() => completeWithMessage(selected, answerNote.trim() || t('research.none'))}>{t('research.none')}</Button>
          <Button size="md" variant="ghost" onClick={() => mark(selected, 'ignored', answerNote.trim())}>{t('research.ignore')}</Button>
        </div>
      </PaneCard>

      <PaneCard title={t('research.context')} hint={life || t('research.noLifeDates')}>
        <ContextList title={t('research.contextEvents')} empty={t('research.noContextEvents')} items={context.events} renderItem={(event) => (
          <PaneRow
            key={event.recordName}
            title={eventTypeLabel(readConclusionType(event), '') || t('research.event')}
            meta={[formatEventDate(readField(event, ['date', 'cached_date'], '')), context.placeLabel(event)].filter(Boolean)}
          />
        )} />
        <ContextList title={t('research.contextRelatives')} empty={t('research.noContextRelatives')} items={context.relatives} renderItem={(relative) => (
          <PaneRow key={relative.recordName} to={`/person/${relative.personId}`} title={relative.name} meta={[t(`research.relativeTypes.${relative.type}`)]} />
        )} />
        <ContextList title={t('research.contextSources')} empty={t('research.noContextSources')} items={context.sources} renderItem={(source) => (
          <PaneRow key={source.recordName} to={`/sources?sourceId=${encodeURIComponent(source.recordName)}`} title={source.title || t('sourcePicker.untitled')} />
        )} />
      </PaneCard>
    </RecordPane>
  ) : null;

  const scoped = options.scopeMode !== 'all' && !options.targetPersonId;
  const resetFilters = () => {
    setCategoryFilter('all');
    updateOptions({ targetPersonId: '', scopeMode: 'all' });
  };

  return (
    <>
      <MasterDetailList
        title={t('research.title')}
        items={openQuestions}
        total={openQuestions.length}
        activeId={selectedId}
        onPick={setSelectedId}
        renderRow={(question) => (
          <ListRowText title={localizeNoName(question.personName)} meta={[t(`research.questionNames.${question.kind}`)]} />
        )}
        searchText={searchText}
        placeholder={t('research.search')}
        groupBy={groupBy}
        filters={(
          <>
            <FilterSelect
              label={t('research.categoryFilter')}
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={[
                { value: 'all', label: t('research.allCategories') },
                ...RESEARCH_CATEGORIES.map((category) => ({ value: category, label: t(`research.categories.${category}`) })),
              ]}
            />
            <FilterField label={t('research.targetPerson')}>
              <RecordPicker
                value={options.targetPersonId}
                onChange={(targetPersonId) => updateOptions({ targetPersonId })}
                options={personOptions}
                ariaLabel={t('research.targetPerson')}
                title={t('research.targetPerson')}
                placeholder={t('research.wholeTree')}
                clearLabel={t('research.wholeTree')}
              />
            </FilterField>
            {options.targetPersonId ? null : (
              <FilterSelect
                label={t('research.generationScope')}
                value={options.scopeMode}
                onChange={(scopeMode) => updateOptions({ scopeMode })}
                options={['all', 'smartFilter', 'personGroup'].map((value) => ({ value, label: t(`research.scopes.${value}`) }))}
              />
            )}
            {scoped && options.scopeMode === 'smartFilter' ? (
              <FilterSelect
                label={t('research.scopes.smartFilter')}
                value={options.smartFilterId}
                onChange={(smartFilterId) => updateOptions({ smartFilterId })}
                options={[{ value: '', label: t('research.selectSmartFilter') }, ...smartFilters.map((item) => ({ value: item.id, label: item.name }))]}
              />
            ) : null}
            {scoped && options.scopeMode === 'personGroup' ? (
              <FilterSelect
                label={t('research.scopes.personGroup')}
                value={options.personGroupId}
                onChange={(personGroupId) => updateOptions({ personGroupId })}
                options={[{ value: '', label: t('research.selectPersonGroup') }, ...groupRows.records.map((group) => ({ value: group.recordName, label: recordTitle(group, { t }) || t('record.type.PersonGroup') }))]}
              />
            ) : null}
            <ColumnField
              label={t('research.generateCategories')}
              columns={RESEARCH_CATEGORIES.map((category) => ({ key: category, label: t(`research.categories.${category}`) }))}
              isVisible={(category) => Boolean(options.categories[category])}
              onToggle={(category) => updateOptions({ categories: { ...options.categories, [category]: !options.categories[category] } })}
              onReset={() => updateOptions({ categories: DEFAULT_RESEARCH_OPTIONS.categories })}
            />
          </>
        )}
        filterCount={[categoryFilter !== 'all', options.targetPersonId, scoped].filter(Boolean).length}
        onResetFilters={resetFilters}
        menuItems={[
          { key: 'log', label: t('research.openLog'), icon: NotebookPen, onSelect: () => setLogOpen(true) },
          { key: 'restore', label: t('research.restoreIgnored'), icon: Undo2, disabled: !skippedCount, onSelect: () => persistState((current) => ({ ...current, ignored: {}, ignoredEntities: {} })) },
          { key: 'reset', label: t('research.resetQuestions'), icon: RotateCcw, onSelect: () => persistState(normalizeState(null)) },
        ]}
        emptyIcon={CircleCheck}
        emptyTitle={t('research.emptyTitle')}
        emptyHint={t(skippedCount ? 'research.emptySkippedHint' : 'research.emptyHint')}
        detail={detail}
      />
      {logOpen ? <ResearchLogSheet entries={journal} onAdd={addJournalEntry} onClose={() => setLogOpen(false)} /> : null}
      {placePickerOpen && <PlacePickerSheet onClose={() => setPlacePickerOpen(false)} onSelect={choosePlace} />}
      {sourcePickerOpen && selected && <SourcePickerSheet target={{ recordName: selected.personId, recordType: 'Person', label: localizeNoName(selected.personName) }} onClose={() => setSourcePickerOpen(false)} onLinked={() => completeWithMessage(selected, t('research.sourceAttached'))} />}
      {todoQuestion && <ResearchToDoSheet question={todoQuestion} title={t(`research.questionNames.${todoQuestion.kind}`)} text={questionText(todoQuestion, t)} onClose={() => setTodoQuestion(null)} onCreated={() => { mark(todoQuestion, 'done', t('research.todoCreated')); setMessage(t('research.todoCreated')); }} />}
    </>
  );
}

function ContextList({ title, empty, items, renderItem }) {
  return (
    <div>
      <h4 className="mb-2 text-sm font-medium">{title}</h4>
      <PaneRows items={items} empty={empty} renderItem={renderItem} />
    </div>
  );
}

/** Free notes on what was looked up, kept for the whole tree. */
function ResearchLogSheet({ entries, onAdd, onClose }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  useEffect(() => {
    const onKeyDown = (event) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  const add = async () => {
    await onAdd(draft.trim());
    setDraft('');
  };
  return (
    <Sheet
      title={t('research.log')}
      subtitle={t('research.logHint')}
      ariaLabel={t('research.log')}
      scroll="card"
      footer={<Button size="md" onClick={onClose}>{t('common.close')}</Button>}
    >
      <Textarea autoFocus dir="auto" rows={3} aria-label={t('research.log')} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={t('research.logPlaceholder')} />
      <Button variant="primary" size="md" onClick={add} disabled={!draft.trim()}>{t('research.addLogEntry')}</Button>
      {entries.length ? (
        <ul className="flex flex-col gap-3 pt-2">
          {entries.map((entry) => (
            <li key={entry.id}>
              <p className="text-xs text-muted-foreground">{formatDateTime(entry.createdAt)}</p>
              <p dir="auto" className="whitespace-pre-wrap text-sm">{entry.text}</p>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">{t('research.noLogEntries')}</p>}
    </Sheet>
  );
}

function buildContext(question, data) {
  const personFamilies = data.families.filter((family) => [readRef(family.fields?.man), readRef(family.fields?.woman)].includes(question.personId));
  const familyIds = new Set(personFamilies.map((family) => family.recordName));
  const events = [
    ...data.personEvents.filter((event) => readRef(event.fields?.person) === question.personId),
    ...data.familyEvents.filter((event) => familyIds.has(readRef(event.fields?.family))),
  ];
  const relatives = [];
  const seen = new Set();
  const addRelative = (id, type) => {
    if (!id || id === question.personId || seen.has(`${id}:${type}`)) return;
    seen.add(`${id}:${type}`);
    relatives.push({ recordName: `${id}:${type}`, personId: id, name: localizeNoName(personSummary(data.personById.get(id))?.fullName || ''), type });
  };
  for (const relation of data.childRelations.filter((row) => readRef(row.fields?.child) === question.personId)) {
    const family = data.familyById.get(readRef(relation.fields?.family));
    addRelative(readRef(family?.fields?.man), 'parent');
    addRelative(readRef(family?.fields?.woman), 'parent');
  }
  for (const family of personFamilies) {
    addRelative([readRef(family.fields?.man), readRef(family.fields?.woman)].find((id) => id && id !== question.personId), 'partner');
    for (const relation of data.childRelations.filter((row) => readRef(row.fields?.family) === family.recordName)) addRelative(readRef(relation.fields?.child), 'child');
  }
  const relevantTargetIds = new Set([question.personId, ...events.map((event) => event.recordName)]);
  const sourceMatches = data.sourceRelations
    .filter((relation) => relevantTargetIds.has(readRef(relation.fields?.target)))
    .map((relation) => data.sourceById.get(readRef(relation.fields?.source)))
    .filter(Boolean);
  const sources = [...new Map(sourceMatches.map((source) => [source.recordName, source])).values()];
  return {
    events,
    relatives,
    sources,
    placeLabel: (event) => {
      const place = data.placeById.get(readRef(event.fields?.place || event.fields?.assignedPlace));
      return place?.displayName || place?.name || '';
    },
  };
}
