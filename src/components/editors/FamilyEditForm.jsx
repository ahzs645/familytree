/**
 * The family edit form, opened from the profile at /family/:id: the couple,
 * their children in order and how each belongs to them, events and the rest.
 */
import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { getAppDataClient } from '../../lib/data/AppDataClient.js';
import { useRecords } from '../../lib/data/useRecords.js';
import { saveWithChangeLog } from '../../lib/changeLog.js';
import { createWithChangeLog, deleteWithChangeLog } from '../../lib/recordWrite.js';
import { refToRecordName, refValue } from '../../lib/recordRef.js';
import { readConclusionType, readRef } from '../../lib/schema.js';
import { listAllPersons } from '../../lib/treeQuery.js';
import { personSummary, lifeSpanLabel } from '../../models/index.js';
import { PersonPicker } from '../charts/PersonPicker.jsx';
import { Section } from './Section.jsx';
import { EditSwitch } from './EditSwitch.jsx';
import { TypePicker } from './TypePicker.jsx';
import { AssociateRelationsEditor, MediaRelationsEditor, SourceCitationsEditor } from './RelatedRecordEditors.jsx';
import {
  FAMILY_EVENT_TYPES,
  INFLUENTIAL_PERSON_TYPES_FAMILY,
  CHILD_RELATION_TYPES,
  LABELS,
  REFERENCE_NUMBER_FIELDS,
  formatTimestamp,
  labelForCatalogType,
} from '../../lib/catalogs.js';
import { resolveLabelDefinitions } from '../../lib/labels.js';
import { listCustomTypes, mergeWithBuiltins } from '../../lib/customTypes.js';
import { isRecordLocked } from '../../lib/recordLock.js';
import { confirmUnsavedChanges, useDirtyBaseline } from '../../lib/editorState.js';
import { useSaveShortcut } from '../../lib/useSaveShortcut.js';
import { EditorSectionNavProvider, EditorSectionNavBar } from './EditorSectionNav.jsx';
import { DatePicker } from '../ui/DatePicker.jsx';
import { BdiText, LtrText } from '../BdiText.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { generateId } from '../../lib/ids.js';
import { formClasses } from '../ui/formClasses.js';
// Shared with the person editor: the caption wraps the control (a bare
// <label> with no `for` names nothing), and an empty field shows a muted
// em-dash in read mode instead of a caption above blank space.
import { Field } from '../personEditor/uiPrimitives.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { EditFormHeader } from './EditFormHeader.jsx';
import { EditorModeBoundary } from './EditorMode.jsx';

function uuid(p) {
  return generateId(p);
}


const inputClass = formClasses.input;

// Anchors + hints for deep links from the interactive tree's context menu
// ("Select Existing Person as Father/Mother/Child" → /family/:id?addRelative=…).
const MAN_ANCHOR = 'family-man';
const WOMAN_ANCHOR = 'family-woman';
const CHILDREN_ANCHOR = 'family-children';

// `hint` is a [key, English default] pair rather than a rendered sentence: the
// table is module-level, so it is built before any component — and therefore
// before `t` — exists. Same shape as PersonEditor's DEEP_LINK_HINTS.
const ADD_RELATIVE_TARGET = {
  existingFather: { anchor: MAN_ANCHOR, hint: ['editor.family.linkHint.father', 'Pick the existing person to set as the father below.'] },
  existingMother: { anchor: WOMAN_ANCHOR, hint: ['editor.family.linkHint.mother', 'Pick the existing person to set as the mother below.'] },
  existingPartner: { anchor: MAN_ANCHOR, hint: ['editor.family.linkHint.partner', 'Pick the existing person to set as a partner below.'] },
  existingChild: { anchor: CHILDREN_ANCHOR, hint: ['editor.family.linkHint.child', 'Pick the existing person to add as a child below.'] },
};

function writeChildRelType(fields, key, value) {
  if (value) fields[key] = { value, type: 'STRING' };
  else delete fields[key];
}

export default function FamilyEditForm({ id, mode, finishRef }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const addRelativeParam = searchParams.get('addRelative');
  const deepLinkTarget = ADD_RELATIVE_TARGET[addRelativeParam] || null;
  const scrollTarget = deepLinkTarget?.anchor || (searchParams.get('edit') && `family-${searchParams.get('edit')}`);

  const [family, setFamily] = useState(null);
  const [persons, setPersons] = useState([]);
  const [manId, setManId] = useState(null);
  const [womanId, setWomanId] = useState(null);
  const [marriageDate, setMarriageDate] = useState('');
  const [children, setChildren] = useState([]);
  const [events, setEvents] = useState([]);
  const [notes, setNotes] = useState([]);
  const [labels, setLabels] = useState({});
  const [related, setRelated] = useState({ media: [], sources: [], todos: [], stories: [] });
  const [refNumbers, setRefNumbers] = useState({});
  const [bookmarked, setBookmarked] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [isMarried, setIsMarried] = useState(false);

  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [loadSeq, setLoadSeq] = useState(0);
  const [familyEventTypes, setFamilyEventTypes] = useState(FAMILY_EVENT_TYPES);
  const { records: labelRecords } = useRecords('Label');
  const labelDefs = useMemo(() => resolveLabelDefinitions(labelRecords), [labelRecords]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const custom = await listCustomTypes('event');
      if (!cancelled) setFamilyEventTypes(mergeWithBuiltins(FAMILY_EVENT_TYPES, custom));
    })();
    return () => { cancelled = true; };
  }, []);

  const reload = useCallback(async () => {
    const data = getAppDataClient();
    const f = await data.records.get(id);
    if (!f) { setNotFound(true); return; }
    setFamily(f);
    setManId(refToRecordName(f.fields?.man?.value));
    setWomanId(refToRecordName(f.fields?.woman?.value));
    setMarriageDate(f.fields?.cached_marriageDate?.value || '');
    setBookmarked(!!f.fields?.isBookmarked?.value);
    setIsPrivate(!!f.fields?.isPrivate?.value);
    setIsMarried(!!f.fields?.isMarried?.value);

    const refs = {};
    for (const fd of REFERENCE_NUMBER_FIELDS) refs[fd.id] = f.fields?.[fd.id]?.value ?? '';
    setRefNumbers(refs);

    const [cr, ev, note, lbl] = await Promise.all([
      data.records.query('ChildRelation', { referenceField: 'family', referenceValue: id, limit: 500 }),
      data.records.query('FamilyEvent', { referenceField: 'family', referenceValue: id, limit: 500 }),
      data.records.query('Note', { referenceField: 'family', referenceValue: id, limit: 500 }),
      data.records.query('LabelRelation', { referenceField: 'targetFamily', referenceValue: id, limit: 500 }),
    ]);

    const hydrated = [];
    for (const rel of cr.records) {
      const childRef = refToRecordName(rel.fields?.child?.value);
      if (!childRef) continue;
      const c = await data.records.get(childRef);
      hydrated.push({
        childRelationName: rel.recordName,
        childRecordName: childRef,
        summary: personSummary(c),
        order: rel.fields?.order?.value ?? 0,
        fatherRelationType: rel.fields?.fatherRelationType?.value || '',
        motherRelationType: rel.fields?.motherRelationType?.value || '',
      });
    }
    hydrated.sort((a, b) => a.order - b.order);
    setChildren(hydrated);
    setEvents(ev.records);
    setNotes(note.records.map((n) => ({ recordName: n.recordName, text: n.fields?.text?.value || '' })));

    const labelMap = new Map(lbl.records.map((r) => [refToRecordName(r.fields?.label?.value), r.recordName]));
    const lblState = {};
    for (const def of LABELS) lblState[def.id] = labelMap.has(def.id);
    setLabels(lblState);

    const [mediaRels, sourceRels, todoRels, storyRels] = await Promise.all([
      data.records.query('MediaRelation', { referenceField: 'target', referenceValue: id, limit: 500 }),
      data.records.query('SourceRelation', { referenceField: 'target', referenceValue: id, limit: 500 }),
      data.records.query('ToDoRelation', { referenceField: 'target', referenceValue: id, limit: 500 }),
      data.records.query('StoryRelation', { referenceField: 'target', referenceValue: id, limit: 500 }),
    ]);
    async function hydrate(rels, fieldName, fallbackType) {
      const out = [];
      for (const rel of rels.records) {
        const targetId = readRef(rel.fields?.[fieldName]);
        const target = targetId ? await data.records.get(targetId) : null;
        out.push({ rel, target, type: target?.recordType || fallbackType });
      }
      return out;
    }
    setRelated({
      media: await hydrate(mediaRels, 'media', 'Media'),
      sources: await hydrate(sourceRels, 'source', 'Source'),
      todos: await hydrate(todoRels, 'todo', 'ToDo'),
      stories: await hydrate(storyRels, 'story', 'Story'),
    });

    if (persons.length === 0) setPersons(await listAllPersons({ includePrivate: true }));
    // Signal a finished hydration so the dirty baseline captures the full record.
    setLoadSeq((n) => n + 1);
  }, [id, persons.length]);

  useEffect(() => { reload(); }, [reload]);

  // Scroll to the Man/Woman/Children section when the tree deep-links a
  // "Select Existing Person as …" intent, once the record has hydrated.
  const deepLinkApplied = useRef(false);
  useEffect(() => {
    if (deepLinkApplied.current || !loadSeq || !scrollTarget) return undefined;
    deepLinkApplied.current = true;
    const timer = setTimeout(() => {
      document.getElementById(scrollTarget)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => clearTimeout(timer);
  }, [loadSeq, scrollTarget]);

  const moveChild = (i, dir) => {
    setChildren((arr) => {
      const j = i + dir;
      if (j < 0 || j >= arr.length) return arr;
      const next = [...arr];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };
  const removeChild = (i) => setChildren((arr) => arr.filter((_, j) => j !== i));
  const addChild = (recordName) => {
    if (!recordName || children.some((c) => c.childRecordName === recordName)) return;
    const sum = persons.find((p) => p.recordName === recordName);
    if (!sum) return;
    setChildren((arr) => [...arr, { childRelationName: null, childRecordName: recordName, summary: sum, order: arr.length, fatherRelationType: '', motherRelationType: '' }]);
  };

  const onSave = useCallback(async () => {
    if (!family) return;
    if (isRecordLocked(family)) {
      setStatus(t('editor.family.unlockBeforeSave', { defaultValue: 'Unlock this family before saving.' }));
      return;
    }
    setSaving(true);
    const data = getAppDataClient();

    // Family record
    const nextFields = { ...family.fields };
    if (manId) nextFields.man = { value: refValue(manId, 'Person'), type: 'REFERENCE' };
    else delete nextFields.man;
    if (womanId) nextFields.woman = { value: refValue(womanId, 'Person'), type: 'REFERENCE' };
    else delete nextFields.woman;
    if (marriageDate) nextFields.cached_marriageDate = { value: marriageDate, type: 'STRING' };
    else delete nextFields.cached_marriageDate;
    nextFields.isBookmarked = { value: !!bookmarked, type: 'BOOLEAN' };
    nextFields.isPrivate = { value: !!isPrivate, type: 'BOOLEAN' };
    nextFields.isMarried = { value: !!isMarried, type: 'BOOLEAN' };
    for (const f of REFERENCE_NUMBER_FIELDS) {
      const v = refNumbers[f.id];
      if (v == null || v === '') delete nextFields[f.id];
      else nextFields[f.id] = { value: v, type: 'STRING' };
    }
    await saveWithChangeLog({ ...family, fields: nextFields });

    // Children reconcile
    const existingRels = (await data.records.query('ChildRelation', { referenceField: 'family', referenceValue: id, limit: 500 })).records;
    const existingByChild = new Map(existingRels.map((r) => [refToRecordName(r.fields?.child?.value), r]));
    const keep = new Set();
    for (let i = 0; i < children.length; i++) {
      const c = children[i];
      const existing = existingByChild.get(c.childRecordName);
      if (existing) {
        keep.add(existing.recordName);
        const orderChanged = (existing.fields?.order?.value ?? 0) !== i;
        const fatherChanged = (existing.fields?.fatherRelationType?.value || '') !== (c.fatherRelationType || '');
        const motherChanged = (existing.fields?.motherRelationType?.value || '') !== (c.motherRelationType || '');
        if (orderChanged || fatherChanged || motherChanged) {
          const fields = { ...existing.fields, order: { value: i, type: 'NUMBER' } };
          writeChildRelType(fields, 'fatherRelationType', c.fatherRelationType);
          writeChildRelType(fields, 'motherRelationType', c.motherRelationType);
          await saveWithChangeLog({ ...existing, fields });
        }
      } else {
        const fields = {
          family: { value: refValue(id, 'Family'), type: 'REFERENCE' },
          child: { value: refValue(c.childRecordName, 'Person'), type: 'REFERENCE' },
          order: { value: i, type: 'NUMBER' },
        };
        writeChildRelType(fields, 'fatherRelationType', c.fatherRelationType);
        writeChildRelType(fields, 'motherRelationType', c.motherRelationType);
        const rec = { recordName: uuid('cr'), recordType: 'ChildRelation', fields };
        await createWithChangeLog(rec);
        keep.add(rec.recordName);
      }
    }
    for (const rel of existingRels) {
      if (!keep.has(rel.recordName)) {
        await deleteWithChangeLog(rel.recordName, 'ChildRelation');
      }
    }

    // Notes reconcile
    const existingNotes = (await data.records.query('Note', { referenceField: 'family', referenceValue: id, limit: 500 })).records;
    const keepN = new Set();
    for (const n of notes) {
      if (!n.text) continue;
      if (n.recordName) {
        keepN.add(n.recordName);
        const prev = existingNotes.find((r) => r.recordName === n.recordName);
        if (prev) {
          await saveWithChangeLog({ ...prev, fields: { ...prev.fields, text: { value: n.text, type: 'STRING' } } });
        }
      } else {
        const rec = {
          recordName: uuid('note'),
          recordType: 'Note',
          fields: {
            family: { value: refValue(id, 'Family'), type: 'REFERENCE' },
            text: { value: n.text, type: 'STRING' },
          },
        };
        await createWithChangeLog(rec);
        keepN.add(rec.recordName);
      }
    }
    for (const prev of existingNotes) {
      if (!keepN.has(prev.recordName)) {
        await deleteWithChangeLog(prev.recordName, 'Note');
      }
    }

    // Labels reconcile
    const existingLbl = (await data.records.query('LabelRelation', { referenceField: 'targetFamily', referenceValue: id, limit: 500 })).records;
    const existingByLabel = new Map(existingLbl.map((r) => [refToRecordName(r.fields?.label?.value), r]));
    for (const def of LABELS) {
      const want = !!labels[def.id];
      const existing = existingByLabel.get(def.id);
      if (want && !existing) {
        const rec = {
          recordName: uuid('lbr'),
          recordType: 'LabelRelation',
          fields: {
            label: { value: refValue(def.id, 'Label'), type: 'REFERENCE' },
            targetFamily: { value: refValue(id, 'Family'), type: 'REFERENCE' },
          },
        };
        await createWithChangeLog(rec);
      } else if (!want && existing) {
        await deleteWithChangeLog(existing.recordName, 'LabelRelation');
      }
    }

    await reload();
    setSaving(false);
    setStatus(t('common.saved', { defaultValue: 'Saved' }));
    setTimeout(() => setStatus(null), 1500);
  }, [family, manId, womanId, marriageDate, children, notes, labels, refNumbers, bookmarked, isPrivate, isMarried, id, reload, t]);

  const editableSnapshot = useMemo(() => ({
    familyFields: family?.fields || {},
    manId,
    womanId,
    marriageDate,
    children,
    notes,
    labels,
    refNumbers,
    bookmarked,
    isPrivate,
    isMarried,
  }), [family, manId, womanId, marriageDate, children, notes, labels, refNumbers, bookmarked, isPrivate, isMarried]);
  const dirty = useDirtyBaseline(editableSnapshot, {
    recordKey: family?.recordName,
    reloadKey: loadSeq,
    enabled: !!family && !saving,
  });
  const modal = useModal();
  const guardedNavigate = useCallback(async (to, options) => {
    if (await confirmUnsavedChanges(dirty, modal)) navigate(to, options);
  }, [dirty, modal, navigate]);

  finishRef.current = async () => {
    if (dirty) await onSave();
    return true;
  };
  useSaveShortcut(onSave, { enabled: !saving && dirty });

  if (notFound) return <div className="p-10 text-muted-foreground">{t('editor.family.notFound', { defaultValue: 'Family not found.' })}</div>;
  if (!family) return <div className="p-10 text-muted-foreground">{t('common.loading', { defaultValue: 'Loading…' })}</div>;

  const man = persons.find((p) => p.recordName === manId);
  const woman = persons.find((p) => p.recordName === womanId);
  const title = [man, woman].filter(Boolean).map((person) => person.fullName).join(' & ') || t('families.family');

  return (
    <EditorSectionNavProvider>
    <div className="flex flex-col h-full">
      <EditFormHeader title={title} status={status} dirty={dirty} mode={mode} />
      <EditorSectionNavBar />

      <div className="flex-1 overflow-auto bg-background">
        <div className="mx-auto max-w-5xl p-4 md:p-6">
          <EditorModeBoundary editing>

          {deepLinkTarget && (
            <div className="mb-4 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-foreground" dir="auto">
              {t(deepLinkTarget.hint[0], { defaultValue: deepLinkTarget.hint[1] })}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Section sectionKey="man" title={t('editor.family.man', { defaultValue: 'Man' })} domId={MAN_ANCHOR}>
              <Field label={t('interactiveTree.relation.Partner')}>
                <PersonPicker persons={persons} value={manId} onChange={setManId} />
              </Field>
            </Section>
            <Section sectionKey="woman" title={t('editor.family.woman', { defaultValue: 'Woman' })} domId={WOMAN_ANCHOR}>
              <Field label={t('interactiveTree.relation.Partner')}>
                <PersonPicker persons={persons} value={womanId} onChange={setWomanId} />
              </Field>
            </Section>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-5">
            <div className="min-w-0">
              <Section sectionKey="children" title={t('editor.family.childrenCount', { count: children.length, defaultValue: 'Children · {count}' })} domId={CHILDREN_ANCHOR}
                controls={
                  <div className="w-56 max-w-full">
                    <PersonPicker persons={persons} value={null} onChange={addChild} />
                  </div>
                }
              >
                {children.length === 0 ? (
                  <Empty
                    title={t('persons.noChildren', { defaultValue: 'No children recorded' })}
                    hint={t('editor.family.noChildrenHint', { defaultValue: 'Use the picker above to add a child.' })}
                  />
                ) : (
                  <div className="space-y-1.5">
                    {children.map((c, i) => (
                      <div key={c.childRecordName} className="p-2 bg-secondary/30 rounded-md">
                        <div className="grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-2 md:grid-cols-[2rem_minmax(0,1fr)_auto]">
                          <span className="text-xs text-muted-foreground w-6">{i + 1}.</span>
                          <span className="text-sm min-w-0 flex items-baseline gap-2">
                            <span className="min-w-0 truncate">
                              <BdiText>{c.summary?.fullName || c.childRecordName}</BdiText>
                            </span>
                            {lifeSpanLabel(c.summary) && <LtrText as="span" className="shrink-0 text-muted-foreground text-xs">{lifeSpanLabel(c.summary)}</LtrText>}
                          </span>
                          <div className="flex gap-1 max-md:col-start-2 md:justify-end">
                            <button disabled={i === 0} onClick={() => moveChild(i, -1)} className="h-9 w-9 rounded-md bg-secondary text-sm hover:bg-accent disabled:opacity-30 max-md:h-11 max-md:w-11">↑</button>
                            <button disabled={i === children.length - 1} onClick={() => moveChild(i, 1)} className="h-9 w-9 rounded-md bg-secondary text-sm hover:bg-accent disabled:opacity-30 max-md:h-11 max-md:w-11">↓</button>
                            <button onClick={() => guardedNavigate(`/person/${c.childRecordName}`)} className="h-9 rounded-md px-2 text-sm text-interactive hover:bg-accent max-md:h-11">{t('common.edit', { defaultValue: 'Edit' })}</button>
                            <button onClick={() => removeChild(i)} aria-label={t("common.remove")} title={t('editor.family.stageChildRemoval', { defaultValue: 'Stage child removal until Save changes' })} className="h-9 w-9 rounded-md text-destructive-text hover:bg-destructive/10 max-md:h-11 max-md:w-11">×</button>
                          </div>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 ps-8 text-2xs text-muted-foreground">
                          {/* The map parameter is `type`, not `t` — the shorter
                              name would shadow the translator inside the JSX. */}
                          <label className="flex items-center gap-1">{t('editor.family.toFather', { defaultValue: 'to father' })}
                            <select value={c.fatherRelationType || ''} aria-label={t('editor.family.relationToFather', { defaultValue: 'Relationship to father' })}
                              onChange={(e) => setChildren((arr) => arr.map((x, j) => j === i ? { ...x, fatherRelationType: e.target.value } : x))}
                              className="bg-background border border-border rounded px-1.5 py-0.5 text-xs">
                              <option value="">{t('editor.family.childRelation.Biological', { defaultValue: 'Biological' })}</option>
                              {CHILD_RELATION_TYPES.map((type) => <option key={type.id} value={type.id}>{t(`editor.family.childRelation.${type.id}`, { defaultValue: type.label })}</option>)}
                            </select>
                          </label>
                          <label className="flex items-center gap-1">{t('editor.family.toMother', { defaultValue: 'to mother' })}
                            <select value={c.motherRelationType || ''} aria-label={t('editor.family.relationToMother', { defaultValue: 'Relationship to mother' })}
                              onChange={(e) => setChildren((arr) => arr.map((x, j) => j === i ? { ...x, motherRelationType: e.target.value } : x))}
                              className="bg-background border border-border rounded px-1.5 py-0.5 text-xs">
                              <option value="">{t('editor.family.childRelation.Biological', { defaultValue: 'Biological' })}</option>
                              {CHILD_RELATION_TYPES.map((type) => <option key={type.id} value={type.id}>{t(`editor.family.childRelation.${type.id}`, { defaultValue: type.label })}</option>)}
                            </select>
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Section>

              <Section sectionKey="familyEvents" domId="family-familyEvents" title={t('eventEditor.familyEvents', { defaultValue: 'Family Events' })}
                controls={<TypePicker placeholder={t('editor.person.addEvent', { defaultValue: 'Add Event' })} options={familyEventTypes}
                  onPick={async (pickedType) => {
                    if (isRecordLocked(family)) return;
                    const rec = {
                      recordName: uuid('fe'),
                      recordType: 'FamilyEvent',
                      fields: {
                        family: { value: refValue(id, 'Family'), type: 'REFERENCE' },
                        conclusionType: { value: refValue(pickedType, 'ConclusionFamilyEventType'), type: 'REFERENCE' },
                      },
                    };
                    await createWithChangeLog(rec);
                    await reload();
                  }} />}
              >
                <Field label={t('families.marriageDate', { defaultValue: 'Marriage date' })} value={marriageDate}>
                  <DatePicker
                    value={marriageDate}
                    onChange={setMarriageDate}
                    disabled={isRecordLocked(family)}
                    placeholder={t('common.datePlaceholder', { defaultValue: 'YYYY, YYYY-MM, or YYYY-MM-DD' })}
                  />
                </Field>
                <div className="mt-2">
                  <EditSwitch label={t('editor.family.married', { defaultValue: 'Married (no further information)' })} checked={isMarried} onChange={setIsMarried} />
                  {/* One sentence, one message — the GEDCOM tag rode in its own
                      <code> sibling, which an RTL reading order pulls away from
                      the clause it belongs to. Same treatment as the person
                      editor's "1 DEAT Y" hint. */}
                  <p className="text-2xs text-muted-foreground mt-1" dir="auto">
                    {t('editor.family.marriedHint', { defaultValue: 'Records that the couple married even without a date — exports as 1 MARR Y.' })}
                  </p>
                </div>
                {events.length === 0 ? (
                  <div className="mt-3">
                    <Empty
                      title={t('editor.family.noEvents', { defaultValue: 'No family events' })}
                      hint={t('editor.useMenuAbove', { defaultValue: 'Use the menu above to add one.' })}
                    />
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    {events.map((e) => {
                      const rawType = e.fields?.conclusionType?.value || e.fields?.eventType?.value || '';
                      const label = labelForCatalogType(familyEventTypes, rawType, readConclusionType(e) || t('eventEditor.eventFallback', { defaultValue: 'Event' }));
                      const date = e.fields?.date?.value || '';
                      const time = e.fields?.time?.value || '';
                      const extendedDetails = [
                        e.fields?.address?.value ? `${t('eventEditor.address')}: ${e.fields.address.value}` : '',
                        (e.fields?.agency?.value || e.fields?.authority?.value) ? `${t('eventEditor.agency')}: ${e.fields?.agency?.value || e.fields?.authority?.value}` : '',
                        e.fields?.cause?.value ? `${t('eventEditor.cause')}: ${e.fields.cause.value}` : '',
                      ].filter(Boolean);
                      return (
                        <div key={e.recordName} className="flex items-start justify-between gap-3 p-2.5 bg-secondary/30 rounded-md">
                          <div className="min-w-0">
                            <span className="text-sm">{label}{date && <span className="text-muted-foreground"> · {date}</span>}{time && <span className="text-muted-foreground"> · {time}</span>}</span>
                            {extendedDetails.length > 0 && <div className="mt-1 text-xs text-muted-foreground" dir="auto">{extendedDetails.join(' · ')}</div>}
                          </div>
                          <button onClick={() => guardedNavigate(`/events?eventId=${encodeURIComponent(e.recordName)}`)} className="text-xs text-interactive hover:underline">{t('editor.family.openInEvents', { defaultValue: 'open in Events' })}</button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Section>

              <Section sectionKey="media" domId="family-media" title={t('editor.person.media', { defaultValue: 'Media' })}
                controls={<button onClick={() => guardedNavigate(`/media?targetId=${encodeURIComponent(id)}&targetType=Family&mode=gallery`)} className="text-xs bg-secondary rounded-md px-2.5 py-1.5">{t('editor.person.openGallery', { defaultValue: 'Open Gallery' })}</button>}>
                <MediaRelationsEditor ownerRecordName={id} ownerRecordType="Family" onChanged={reload} />
              </Section>

              <Section sectionKey="notes" domId="family-notes" title={t('editor.person.notes', { defaultValue: 'Notes' })}
                controls={<button onClick={() => setNotes((a) => [...a, { text: '' }])}
                  className="text-xs bg-secondary rounded-md px-2.5 py-1.5">{t('editor.person.addNote', { defaultValue: 'Add Note' })}</button>}>
                {notes.length === 0 ? (
                  <Empty
                    title={t('related.noNotes', { defaultValue: 'No notes present' })}
                    hint={t('editor.person.noNotesHint', { defaultValue: 'Use the button above to add a new note.' })}
                  />
                ) : notes.map((n, i) => (
                  <div key={n.recordName || i} className="mb-3">
                    <textarea value={n.text} rows={3} dir="auto"
                      onChange={(e) => setNotes((a) => a.map((x, j) => j === i ? { ...x, text: e.target.value } : x))}
                      className={inputClass + ' resize-y'} />
                    <div className="text-end">
                      <button onClick={() => setNotes((a) => a.filter((_, j) => j !== i))}
                        className="text-destructive-text border border-border rounded-md w-7 h-7 text-xs hover:bg-destructive/10 mt-1">×</button>
                    </div>
                  </div>
                ))}
              </Section>

              <Section sectionKey="sourceCitations" domId="family-sourceCitations" title={t('editor.person.sourceCitations', { defaultValue: 'Source Citations' })}
                controls={<button onClick={() => guardedNavigate('/sources')} className="text-xs bg-secondary rounded-md px-2.5 py-1.5">{t('editor.person.openSources', { defaultValue: 'Open Sources' })}</button>}>
                <SourceCitationsEditor ownerRecordName={id} ownerRecordType="Family" ownerRole="target" onChanged={reload} />
              </Section>

              <Section sectionKey="influentialPersons" title={t('editor.person.influentialPersons', { defaultValue: 'Influential Persons' })}>
                <AssociateRelationsEditor ownerRecordName={id} ownerRecordType="Family" relationTypes={INFLUENTIAL_PERSON_TYPES_FAMILY} onChanged={reload} />
              </Section>
            </div>

            <div>
              <Section sectionKey="labels" title={t('editor.person.labels', { defaultValue: 'Labels' })}>
                <div className="space-y-1">
                  {labelDefs.map((def) => (
                    <EditSwitch key={def.id} label={t(`labels.${def.id}`, { defaultValue: def.label })} color={def.color}
                      checked={!!labels[def.id]}
                      onChange={(v) => setLabels((s) => ({ ...s, [def.id]: v }))} />
                  ))}
                </div>
              </Section>

              <Section sectionKey="referenceNumbers" title={t('editor.person.referenceNumbers', { defaultValue: 'Reference Numbers' })}>
                <div className="grid grid-cols-1 gap-3">
                  {REFERENCE_NUMBER_FIELDS.filter((f) => f.id !== 'familySearchID').map((f) => (
                    <Field key={f.id} label={t(`editor.person.refField.${f.id}`, { defaultValue: f.label })} value={refNumbers[f.id] ?? ''}>
                      <input value={refNumbers[f.id] ?? ''} onChange={(e) => setRefNumbers((s) => ({ ...s, [f.id]: e.target.value }))} className={inputClass} />
                    </Field>
                  ))}
                </div>
              </Section>

              <Section sectionKey="bookmarks" title={t('editor.person.bookmarks', { defaultValue: 'Bookmarks' })}>
                <EditSwitch label={t('editor.person.bookmarked', { defaultValue: 'Bookmarked' })} checked={bookmarked} onChange={setBookmarked} />
              </Section>

              <Section sectionKey="private" title={t('editor.person.private', { defaultValue: 'Private' })}>
                <EditSwitch label={t('editor.person.markedPrivate', { defaultValue: 'Marked as Private' })} checked={isPrivate} onChange={setIsPrivate} />
                <p className="text-2xs text-muted-foreground mt-2" dir="auto">
                  {t('editor.family.privateHint', { defaultValue: 'Hidden from charts and reports when set.' })}
                </p>
              </Section>

              <Section sectionKey="lastEdited" title={t('editor.person.lastEdited', { defaultValue: 'Last Edited' })}>
                <ReadOnly label={t('editor.person.changeDate', { defaultValue: 'Change Date' })} value={formatTimestamp(family.fields?.mft_changeDate?.value || family.modified?.timestamp)} />
                <ReadOnly label={t('editor.person.creationDate', { defaultValue: 'Creation Date' })} value={formatTimestamp(family.fields?.mft_creationDate?.value || family.created?.timestamp)} />
              </Section>
            </div>
          </div>

          </EditorModeBoundary>
        </div>
      </div>
    </div>
    </EditorSectionNavProvider>
  );
}

// dir="auto" for the same reason the shared personEditor primitive carries it:
// a hint whose Arabic has not landed yet is still an English sentence, and
// inside an RTL page its full stop otherwise jumps to the wrong end.
function Empty({ title, hint }) {
  return (
    <div className="text-center py-6">
      <div className="text-sm text-foreground" dir="auto">{title}</div>
      {hint && <div className="text-xs text-muted-foreground mt-1" dir="auto">{hint}</div>}
    </div>
  );
}

function ReadOnly({ label, value }) {
  return (
    <div className="mb-2 last:mb-0">
      <div className="text-2xs text-muted-foreground">{label}</div>
      <div className="text-sm">{value}</div>
    </div>
  );
}
