import React, { useEffect, useMemo, useState } from 'react';
import { Landmark } from 'lucide-react';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { buildSeedImportPlan, IRAQI_TRIBES_SEED } from '../lib/arabicTribesDataPackage.js';
import { saveWithChangeLog } from '../lib/changeLog.js';
import { applyValuesToRecord, createWithChangeLog, deleteWithChangeLog } from '../lib/recordWrite.js';
import { readField, readRef } from '../lib/schema.js';
import {
  TRIBAL_AFFILIATION_LEVELS,
  TRIBAL_CONFIDENCE,
  affiliationConfidenceLabel,
  affiliationLevel,
  affiliationLevelLabel,
  affiliationName,
  createAffiliationRecord,
  createAffiliationRelation,
  loadTribalAffiliationModel,
} from '../lib/tribalAffiliations.js';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { FieldRow } from '../components/editors/FieldRow.jsx';
import { formClasses } from '../components/ui/formClasses.js';
import { SourceCitationsEditor } from '../components/editors/RelatedRecordEditors.jsx';
import { DatePicker } from '../components/ui/DatePicker.jsx';
import { isRecordLocked } from '../lib/recordLock.js';
import { SaveStatus } from '../components/editors/SaveStatus.jsx';
import { RecordLockButton } from '../components/editors/RecordLockButton.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { useRecords } from '../lib/data/useRecords.js';
import { useModal } from '../contexts/ModalContext.jsx';
import { PageTitle } from '../components/ui/PageTitle.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';

const AFFILIATION_FIELDS = ['name', 'arabicName', 'englishName', 'level', 'confidence', 'notes', 'evidenceText'];
const AFFILIATION_REF_FIELDS = { parentAffiliation: 'TribalAffiliation' };
const EMPTY_MODEL = { affiliations: [], memberships: [], people: [] };

// `levelLabel` is passed in rather than read from the module so the level
// vocabulary (confederation → tribe → clan → branch → house) stays translated.
function optionLabel(record, levelLabel) {
  if (!record) return '';
  return `${affiliationName(record)} (${levelLabel(readField(record, ['level'], 'clan'))})`;
}

function toAffiliationValues(record) {
  return {
    name: affiliationName(record),
    arabicName: readField(record, ['arabicName'], ''),
    englishName: readField(record, ['englishName'], ''),
    level: affiliationLevel(record),
    parentAffiliation: readRef(record.fields?.parentAffiliation) || '',
    confidence: readField(record, ['confidence'], 'unknown'),
    notes: readField(record, ['notes', 'description'], ''),
    evidenceText: readField(record, ['evidenceText'], ''),
  };
}

// Mirrors the model's list ordering (level label, then name) for the hook's rows.
function compareAffiliationRecords(a, b) {
  return affiliationLevelLabel(affiliationLevel(a)).localeCompare(affiliationLevelLabel(affiliationLevel(b)))
    || affiliationName(a).localeCompare(affiliationName(b));
}

export default function TribalAffiliations() {
  const { t } = useTranslation();
  const modal = useModal();
  const {
    active: activeRecord, activeId, setActiveId, values, setValues,
    dirty, saving, status, setStatus, flashStatus, onSave: onSaveRecord, onToggleLock,
  } = useRecordEditor({
    recordType: 'TribalAffiliation',
    noun: 'tribal affiliation',
    idPrefix: 'tribe',
    fields: AFFILIATION_FIELDS,
    refFields: AFFILIATION_REF_FIELDS,
    labelOf: affiliationName,
    sortRows: compareAffiliationRecords,
    toValues: toAffiliationValues,
  });
  const { records: affiliationRecords } = useRecords('TribalAffiliation');
  const { records: relationRecords } = useRecords('TribalAffiliationRelation');
  const { records: factRecords } = useRecords('PersonFact');
  const { records: personRecords } = useRecords('Person');
  const [model, setModel] = useState(EMPTY_MODEL);
  // The model is assembled asynchronously from four cached tables, so
  // `affiliations.length === 0` is also true for the frames before the first
  // assembly finishes. Only an assembled-and-still-empty model is empty.
  const [modelLoaded, setModelLoaded] = useState(false);
  const [personId, setPersonId] = useState('');
  const [memberDrafts, setMemberDrafts] = useState({});

  // The level and certainty vocabularies live in lib/tribalAffiliations.js as
  // id → English label pairs; translate by id and fall back to that label so
  // the two lists never drift apart.
  const levelLabel = (level) => t(`tribalAffiliations.level.${level}`, { defaultValue: affiliationLevelLabel(level) });
  const confidenceLabel = (confidence) => t(`tribalAffiliations.confidence.${confidence}`, {
    defaultValue: affiliationConfidenceLabel(confidence),
  });

  // The list mixes real records with affiliations derived from imported person
  // facts, so rebuild the view model from the cached tables whenever they change.
  // loadTribalAffiliationModel only issues `query` calls; feed it the caches.
  useEffect(() => {
    let cancelled = false;
    const byType = {
      TribalAffiliation: affiliationRecords,
      TribalAffiliationRelation: relationRecords,
      PersonFact: factRecords,
      Person: personRecords,
    };
    loadTribalAffiliationModel({ query: async (type) => ({ records: byType[type] || [] }) })
      .then((next) => { if (!cancelled) { setModel(next); setModelLoaded(true); } });
    return () => { cancelled = true; };
  }, [affiliationRecords, relationRecords, factRecords, personRecords]);

  const active = model.affiliations.find((item) => item.recordName === activeId);
  const realAffiliations = useMemo(() => model.affiliations.filter((item) => !item.virtual), [model.affiliations]);
  const members = useMemo(() => model.memberships.filter((item) => item.affiliationId === activeId), [model.memberships, activeId]);

  // Keep the selection valid against the combined (real + derived) list — the
  // hook only knows about real TribalAffiliation records.
  useEffect(() => {
    if (model.affiliations.length === 0) return;
    if (!activeId || !model.affiliations.some((item) => item.recordName === activeId)) {
      setActiveId(model.affiliations[0].recordName);
    }
  }, [model.affiliations, activeId, setActiveId]);

  // The hook seeds values for real records; derived (virtual) rows have no
  // persisted record, so seed the editor from the view model instead.
  useEffect(() => {
    setPersonId('');
    if (!active?.virtual) return;
    setValues({
      name: active.name || '',
      arabicName: active.arabicName || readField(active.record, ['arabicName'], ''),
      englishName: active.englishName || readField(active.record, ['englishName'], ''),
      level: active.level || 'clan',
      parentAffiliation: active.parentId || '',
      confidence: active.confidence || 'unknown',
      notes: active.notes || '',
      evidenceText: active.evidenceText || readField(active.record, ['evidenceText'], ''),
    });
  }, [active, setValues]);

  useEffect(() => {
    setMemberDrafts(Object.fromEntries(members.filter((member) => !member.virtual).map((member) => [
      member.relation.recordName,
      {
        role: member.role || '',
        confidence: member.confidence || 'unknown',
        fromDate: member.fromDate || '',
        toDate: member.toDate || '',
        notes: member.notes || '',
      },
    ])));
  }, [members]);

  const onCreate = async () => {
    const record = createAffiliationRecord({
      name: t('tribalAffiliations.newName', { defaultValue: 'New affiliation' }),
      level: 'clan',
    });
    await createWithChangeLog(record);
    setActiveId(record.recordName);
  };

  const importIraqiSeed = async () => {
    const plan = buildSeedImportPlan(model.affiliations, IRAQI_TRIBES_SEED);
    if (plan.records.length === 0) {
      flashStatus(t('tribalAffiliations.seedAlreadyImported', { defaultValue: 'Iraqi seed already imported' }));
      return;
    }
    for (const record of plan.records) await createWithChangeLog(record);
    setActiveId(plan.records[0].recordName);
    flashStatus(t('tribalAffiliations.seedImported', {
      count: plan.records.length,
      defaultValue: 'Imported {count} Iraqi seed affiliations',
    }));
  };

  const materializeActive = async () => {
    if (!active?.virtual) return null;
    const base = createAffiliationRecord({
      name: active.name,
      level: active.level,
      confidence: active.confidence,
      notes: t('tribalAffiliations.materializedNote', { defaultValue: 'Created from imported person fact values.' }),
    });
    const record = applyValuesToRecord(
      base,
      { ...values, name: values.name || active.name },
      { fields: AFFILIATION_FIELDS, refFields: AFFILIATION_REF_FIELDS },
    );
    await createWithChangeLog(record);
    setActiveId(record.recordName);
    return record;
  };

  const onSave = async () => {
    if (!active) return;
    if (active.virtual) {
      await materializeActive();
      flashStatus(t('common.saved', { defaultValue: 'Saved' }));
      return;
    }
    await onSaveRecord();
  };

  const onDelete = async () => {
    if (!active || active.virtual || !activeRecord) return;
    if (isRecordLocked(activeRecord)) {
      setStatus(t('tribalAffiliations.unlockBeforeDelete', {
        defaultValue: 'Unlock this tribal affiliation before deleting.',
      }));
      return;
    }
    const ok = await modal.confirm(t('tribalAffiliations.deleteConfirm', {
      defaultValue: 'Delete this tribal affiliation and its memberships?',
    }), {
      title: t('tribalAffiliations.deleteTitle', { defaultValue: 'Delete tribal affiliation' }),
      okLabel: t('common.delete', { defaultValue: 'Delete' }),
      destructive: true,
    });
    if (!ok) return;
    for (const member of members) {
      if (!member.virtual) await deleteWithChangeLog(member.relation.recordName, 'TribalAffiliationRelation');
    }
    await deleteWithChangeLog(activeRecord.recordName, 'TribalAffiliation');
  };

  const addMember = async () => {
    if (!active || !personId) return;
    let affiliationId = active.recordName;
    if (active.virtual) {
      const record = await materializeActive();
      affiliationId = record?.recordName;
    }
    if (!affiliationId || members.some((member) => member.personId === personId)) return;
    const relation = createAffiliationRelation({ affiliationId, personId, confidence: values.confidence || 'unknown' });
    await createWithChangeLog(relation);
    setPersonId('');
  };

  const saveMember = async (member) => {
    const draft = memberDrafts[member.relation.recordName] || {};
    const fields = { ...member.relation.fields };
    for (const key of ['role', 'confidence', 'fromDate', 'toDate', 'notes']) {
      const value = draft[key];
      if (value) fields[key] = { value, type: 'STRING' };
      else delete fields[key];
    }
    await saveWithChangeLog({ ...member.relation, fields });
  };

  const removeMember = async (member) => {
    if (member.virtual) return;
    await deleteWithChangeLog(member.relation.recordName, 'TribalAffiliationRelation');
  };

  const renderRow = (item) => {
    // One string per line: an RTL reader gets "clan · 3 members · imported
    // fact" reordered as a unit instead of three fragments in source order.
    const count = model.memberships.filter((member) => member.affiliationId === item.recordName).length;
    const params = { level: levelLabel(item.level), count };
    return (
      <div>
        <div className="text-sm text-foreground truncate">{item.name}</div>
        <div className="text-xs text-muted-foreground">
          {item.virtual
            ? t('tribalAffiliations.rowSummaryImported', { ...params, defaultValue: '{level} · {count} members · imported fact' })
            : t('tribalAffiliations.rowSummary', { ...params, defaultValue: '{level} · {count} members' })}
        </div>
      </div>
    );
  };

  const emptyState = (
    <EmptyState
      icon={Landmark}
      title={t('tribalAffiliations.empty.title', { defaultValue: 'No tribal affiliations yet' })}
      description={t('tribalAffiliations.empty.body', {
        defaultValue: 'Record the tribe, clan and house a family belongs to, nested from the confederation down, and say for each person how sure you are and which source says so.',
      })}
      action={{ label: t('tribalAffiliations.empty.createAction', { defaultValue: 'Add an affiliation' }), onClick: onCreate }}
      secondaryAction={{
        label: t('tribalAffiliations.empty.seedAction', { defaultValue: 'Start from the Iraqi tribes list' }),
        onClick: importIraqiSeed,
      }}
    />
  );

  const detail = active ? (
    <div className="max-w-5xl p-3 xl:p-5">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <h2 className="min-w-0 flex-1 basis-full break-words text-base font-semibold xl:basis-auto">{active.name}</h2>
        <span className="text-xs text-muted-foreground">{levelLabel(active.level)}</span>
        {active.virtual && (
          <span className="text-xs rounded bg-secondary px-2 py-1">
            {t('tribalAffiliations.derivedBadge', { defaultValue: 'Derived from imported facts' })}
          </span>
        )}
        <span className="xl:ms-auto">
          {active.virtual
            ? (status ? <span className="text-xs text-success-text">{status}</span> : null)
            : <SaveStatus status={status} dirty={dirty} />}
        </span>
        {!active.virtual && <RecordLockButton record={activeRecord} saving={saving} onToggle={onToggleLock} />}
        {!active.virtual && (
          <button onClick={onDelete} disabled={isRecordLocked(activeRecord)} className="text-destructive-text border border-border rounded-md px-3 py-1.5 text-xs hover:bg-destructive/10 disabled:opacity-50">
            {t('common.delete', { defaultValue: 'Delete' })}
          </button>
        )}
        <Button
          variant="primary"
          size="md"
          onClick={onSave}
          disabled={active.virtual ? saving : (saving || isRecordLocked(activeRecord) || !dirty)}
          title={t('editor.saveShortcut', { defaultValue: 'Save (⌘/Ctrl+S)' })}
        >
          {saving
            ? t('common.saving', { defaultValue: 'Saving…' })
            : active.virtual
              ? t('tribalAffiliations.createAndSave', { defaultValue: 'Create & Save' })
              : t('common.save', { defaultValue: 'Save' })}
        </Button>
      </div>

      <section className="border border-border rounded-md bg-card p-3 mb-4">
        <h3 className="text-sm font-semibold mb-3">{t('tribalAffiliations.affiliation', { defaultValue: 'Affiliation' })}</h3>
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          <FieldRow label={t('reports.terms.name', { defaultValue: 'Name' })}><input value={values.name || ''} onChange={(e) => setValues({ ...values, name: e.target.value })} className={formClasses.input} /></FieldRow>
          <FieldRow label={t('tribalAffiliations.field.arabicName', { defaultValue: 'Arabic name' })}><input dir="rtl" value={values.arabicName || ''} onChange={(e) => setValues({ ...values, arabicName: e.target.value })} className={formClasses.input} /></FieldRow>
          <FieldRow label={t('tribalAffiliations.field.englishName', { defaultValue: 'English name' })}><input value={values.englishName || ''} onChange={(e) => setValues({ ...values, englishName: e.target.value })} className={formClasses.input} /></FieldRow>
          <FieldRow label={t('tribalAffiliations.field.level', { defaultValue: 'Level' })}>
            <select value={values.level || 'clan'} onChange={(e) => setValues({ ...values, level: e.target.value })} className={formClasses.input}>
              {TRIBAL_AFFILIATION_LEVELS.map((level) => <option key={level.id} value={level.id}>{levelLabel(level.id)}</option>)}
            </select>
          </FieldRow>
          <FieldRow label={t('tribalAffiliations.field.parentAffiliation', { defaultValue: 'Parent affiliation' })}>
            <select value={values.parentAffiliation || ''} onChange={(e) => setValues({ ...values, parentAffiliation: e.target.value })} className={formClasses.input}>
              <option value="">{t('tribalAffiliations.noParent', { defaultValue: 'No parent' })}</option>
              {realAffiliations.filter((item) => item.recordName !== active.recordName).map((item) => (
                <option key={item.recordName} value={item.recordName}>{optionLabel(item.record, levelLabel)}</option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label={t('tribalAffiliations.field.confidence', { defaultValue: 'Confidence' })}>
            <select value={values.confidence || 'unknown'} onChange={(e) => setValues({ ...values, confidence: e.target.value })} className={formClasses.input}>
              {TRIBAL_CONFIDENCE.map((confidence) => <option key={confidence.id} value={confidence.id}>{confidenceLabel(confidence.id)}</option>)}
            </select>
          </FieldRow>
        </div>
        {(active.dataPackageSourceId || active.evidenceText || values.evidenceText) && (
          <div className="mt-3 rounded-md border border-border/70 bg-secondary/30 p-3">
            <div className="text-xs font-semibold mb-2">{t('tribalAffiliations.sourceEvidence', { defaultValue: 'Source evidence' })}</div>
            {active.dataPackageSourceId && (
              <div className="text-xs text-muted-foreground mb-2">
                {active.dataPackagePageIndex !== '' && active.dataPackagePageIndex !== undefined
                  ? t('tribalAffiliations.sourceRefWithPage', {
                    source: active.dataPackageSourceId,
                    page: active.dataPackagePageIndex,
                    defaultValue: '{source} · page index {page}',
                  })
                  : active.dataPackageSourceId}
              </div>
            )}
            <textarea rows={3} value={values.evidenceText || ''} onChange={(e) => setValues({ ...values, evidenceText: e.target.value })} className={formClasses.textarea} />
          </div>
        )}
        <FieldRow label={t('editor.person.notes', { defaultValue: 'Notes' })}><textarea rows={4} value={values.notes || ''} onChange={(e) => setValues({ ...values, notes: e.target.value })} className={formClasses.textarea} /></FieldRow>
      </section>

      <section className="border border-border rounded-md bg-card p-3 mb-4">
        <h3 className="text-sm font-semibold mb-3">
          {t('tribalAffiliations.membersHeading', { count: members.length, defaultValue: 'Members · {count}' })}
        </h3>
        <div className="space-y-2 mb-3">
          {members.length === 0 ? (
            <div className="text-sm text-muted-foreground">{t('tribalAffiliations.noMembers', { defaultValue: 'No members.' })}</div>
          ) : members.map((member) => {
            const draft = memberDrafts[member.relation.recordName] || {};
            return (
              <div key={member.relation.recordName} className="rounded-md bg-secondary/30 border border-border/60 p-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm flex-1 min-w-0 truncate">{member.person?.label || member.personId}</span>
                  <span className="text-xs text-muted-foreground">
                    {member.virtual
                      ? t('tribalAffiliations.importedFactBadge', { defaultValue: 'Imported fact' })
                      : confidenceLabel(member.confidence)}
                  </span>
                  {!member.virtual && (
                    <button onClick={() => removeMember(member)} className="text-xs text-destructive-text">
                      {t('common.remove', { defaultValue: 'Remove' })}
                    </button>
                  )}
                </div>
                {!member.virtual && (
                  <div className="mt-2 grid grid-cols-1 gap-2 xl:grid-cols-[minmax(0,1fr)_130px_120px_120px_auto]">
                    <input value={draft.role || ''} onChange={(e) => setMemberDrafts((state) => ({ ...state, [member.relation.recordName]: { ...draft, role: e.target.value } }))} className="min-w-0 rounded-md border border-border bg-background px-2 py-1.5 text-xs" placeholder={t('tribalAffiliations.rolePlaceholder', { defaultValue: 'Role / note' })} />
                    <select value={draft.confidence || 'unknown'} onChange={(e) => setMemberDrafts((state) => ({ ...state, [member.relation.recordName]: { ...draft, confidence: e.target.value } }))} className="min-w-0 rounded-md border border-border bg-background px-2 py-1.5 text-xs">
                      {TRIBAL_CONFIDENCE.map((confidence) => <option key={confidence.id} value={confidence.id}>{confidenceLabel(confidence.id)}</option>)}
                    </select>
                    <DatePicker
                      value={draft.fromDate || ''}
                      onChange={(value) => setMemberDrafts((state) => ({ ...state, [member.relation.recordName]: { ...draft, fromDate: value } }))}
                      placeholder={t('tribalAffiliations.fromDate', { defaultValue: 'From' })}
                      ariaLabel={t('tribalAffiliations.fromDateLabel', { defaultValue: 'Membership from date' })}
                      className="text-xs"
                    />
                    <DatePicker
                      value={draft.toDate || ''}
                      onChange={(value) => setMemberDrafts((state) => ({ ...state, [member.relation.recordName]: { ...draft, toDate: value } }))}
                      placeholder={t('tribalAffiliations.toDate', { defaultValue: 'To' })}
                      ariaLabel={t('tribalAffiliations.toDateLabel', { defaultValue: 'Membership to date' })}
                      className="text-xs"
                    />
                    <button onClick={() => saveMember(member)} className="border border-border rounded-md px-2.5 py-1.5 text-xs hover:bg-accent">
                      {t('common.save', { defaultValue: 'Save' })}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-1 gap-2 xl:grid-cols-[minmax(0,1fr)_auto]">
          <select aria-label={t('tribalAffiliations.personToAdd', { defaultValue: 'Person to add' })} value={personId} onChange={(e) => setPersonId(e.target.value)} className="min-w-0 rounded-md border border-border bg-background px-2 py-1.5 text-sm">
            <option value="">{t('related.selectPerson', { defaultValue: 'Select person…' })}</option>
            {model.people.map((person) => <option key={person.record.recordName} value={person.record.recordName}>{person.label}</option>)}
          </select>
          <button onClick={addMember} disabled={!personId} className="bg-secondary border border-border rounded-md px-3 py-1.5 text-xs disabled:opacity-50">
            {t('common.add', { defaultValue: 'Add' })}
          </button>
        </div>
      </section>

      {!active.virtual && (
        <section className="min-w-0 rounded-md border border-border bg-card p-3 [&>div>div.grid]:grid-cols-1 xl:[&>div>div.grid]:grid-cols-[130px_minmax(0,1fr)_auto]">
          <h3 className="text-sm font-semibold mb-3">{t('nav.sources', { defaultValue: 'Sources' })}</h3>
          <SourceCitationsEditor ownerRecordName={active.recordName} ownerRecordType="TribalAffiliation" />
        </section>
      )}
    </div>
  ) : emptyState;

  return (
    <div className="flex flex-col h-full">
      <header className="flex flex-wrap items-center gap-3 px-5 py-3 border-b border-border bg-card">
        <PageTitle className="text-base font-semibold">{t('editor.person.tribalAffiliations', { defaultValue: 'Tribal Affiliations' })}</PageTitle>
        <span className="text-xs text-muted-foreground">{model.affiliations.length}</span>
        {status && <span className="text-xs text-success-text">{status}</span>}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <button onClick={importIraqiSeed} className="inline-flex h-8 items-center border border-border rounded-md px-3 text-xs hover:bg-accent">
            {t('tribalAffiliations.importSeed', { defaultValue: 'Import Iraqi Seed' })}
          </button>
          <Button variant="primary" size="sm" onClick={onCreate}>{t('simpleCrud.new', { defaultValue: '+ New' })}</Button>
        </div>
      </header>
      <div className="flex-1 min-h-0">
        {/* Nothing to search or pick from yet: give the whole region to the
            empty state instead of hiding it behind an empty list pane. */}
        {modelLoaded && model.affiliations.length === 0 ? emptyState : (
          <MasterDetailList
            items={model.affiliations}
            activeId={activeId}
            onPick={setActiveId}
            renderRow={renderRow}
            placeholder={t('tribalAffiliations.searchPlaceholder', { defaultValue: 'Search tribal affiliations...' })}
            detail={detail}
            emptyTitle={model.affiliations.length === 0
              ? t('tribalAffiliations.empty.listTitle', { defaultValue: 'No affiliations yet' })
              : t('tribalAffiliations.empty.filteredTitle', { defaultValue: 'No affiliations match' })}
            emptyHint={model.affiliations.length === 0
              ? t('tribalAffiliations.empty.listHint', { defaultValue: 'Affiliations you add show up in this list.' })
              : t('tribalAffiliations.empty.filteredHint', { defaultValue: 'Clear the search box to see all your affiliations.' })}
          />
        )}
      </div>
    </div>
  );
}
