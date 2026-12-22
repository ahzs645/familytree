import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Landmark, ListPlus, Plus, X } from 'lucide-react';
import { PersonPicker } from '../components/charts/PersonPicker.jsx';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PaneCard, PaneField, PaneGrid, RecordPane } from '../components/editors/RecordPane.jsx';
import { SourceCitationsEditor } from '../components/editors/RelatedRecordEditors.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { Button } from '../components/ui/Button.jsx';
import { DatePicker } from '../components/ui/DatePicker.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { buildSeedImportPlan, IRAQI_TRIBES_SEED } from '../lib/arabicTribesDataPackage.js';
import { saveWithChangeLog } from '../lib/changeLog.js';
import { confirmDelete } from '../lib/confirmDelete.js';
import { useRecords } from '../lib/data/useRecords.js';
import { localizeNoName } from '../lib/personDisplayName.js';
import { isRecordLocked } from '../lib/recordLock.js';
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
import { personSummary } from '../models/index.js';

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
  // The first record opens at once on a phone, instead of a list of one.
  const [madeFirst, setMadeFirst] = useState(null);
  const modal = useModal();
  const [searchParams] = useSearchParams();
  const queryId = searchParams.get('affiliationId');
  const {
    active: activeRecord, activeId, setActiveId, values, setValues,
    dirty, saving, status, flashStatus, onSave: onSaveRecord, onToggleLock,
  } = useRecordEditor({
    recordType: 'TribalAffiliation',
    idPrefix: 'tribe',
    fields: AFFILIATION_FIELDS,
    refFields: AFFILIATION_REF_FIELDS,
    labelOf: affiliationName,
    sortRows: compareAffiliationRecords,
    toValues: toAffiliationValues,
    savedMessage: t('common.saved'),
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
  const persons = useMemo(
    () => personRecords.map((record) => personSummary(record)).filter(Boolean).sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [personRecords],
  );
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

  useEffect(() => {
    if (model.affiliations.some((item) => item.recordName === queryId)) setActiveId(queryId);
  }, [queryId, model.affiliations, setActiveId]);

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
      name: t('tribalAffiliations.newName'),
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
    if (!active || active.virtual || !activeRecord || isRecordLocked(activeRecord)) return;
    const ok = await confirmDelete(modal, t('tribalAffiliations.deleteConfirm'), {
      title: t('tribalAffiliations.deleteTitle'),
      okLabel: t('common.delete'),
    });
    if (!ok) return;
    for (const member of members) {
      if (!member.virtual) await deleteWithChangeLog(member.relation.recordName, 'TribalAffiliationRelation');
    }
    await deleteWithChangeLog(activeRecord.recordName, 'TribalAffiliation');
  };

  const addMember = async (personId) => {
    if (!active || !personId) return;
    let affiliationId = active.recordName;
    if (active.virtual) {
      const record = await materializeActive();
      affiliationId = record?.recordName;
    }
    if (!affiliationId || members.some((member) => member.personId === personId)) return;
    const relation = createAffiliationRelation({ affiliationId, personId, confidence: values.confidence || 'unknown' });
    await createWithChangeLog(relation);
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

  // Everything a membership says is one card row that opens; closed, it is a name.
  const membershipChanged = (member) => {
    const draft = memberDrafts[member.relation.recordName];
    return Boolean(draft) && ['role', 'confidence', 'fromDate', 'toDate'].some((field) => draft[field] !== (member[field] || (field === 'confidence' ? 'unknown' : '')));
  };

  const createFirst = () => { setMadeFirst('first'); return onCreate(); };

  if (modelLoaded && model.affiliations.length === 0) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title={t('nav.tribalAffiliations')} />
        <EmptyState
          icon={Landmark}
          title={t('tribalAffiliations.empty.title')}
          description={t('tribalAffiliations.empty.body')}
          action={{ label: t('tribalAffiliations.empty.createAction'), onClick: createFirst, icon: Plus }}
          secondaryAction={{ label: t('tribalAffiliations.empty.seedAction'), onClick: importIraqiSeed }}
        />
      </div>
    );
  }

  const set = (field) => (value) => setValues((current) => ({ ...current, [field]: value }));
  const text = (field) => ({ dir: 'auto', value: values[field] || '', disabled: locked, onChange: (event) => set(field)(event.target.value) });
  const locked = Boolean(activeRecord) && isRecordLocked(activeRecord);
  const levelOptions = TRIBAL_AFFILIATION_LEVELS.map(({ id }) => ({ value: id, label: levelLabel(id) }));
  const confidenceOptions = TRIBAL_CONFIDENCE.map(({ id }) => ({ value: id, label: confidenceLabel(id) }));
  const page = active?.dataPackagePageIndex;

  return (
    <MasterDetailList
      title={t('nav.tribalAffiliations')}
      items={model.affiliations}
      activeId={activeId}
      onPick={setActiveId}
      openRequest={queryId || madeFirst}
      searchText={(item) => [item.name, item.arabicName, item.englishName, levelLabel(item.level)].filter(Boolean).join(' ')}
      placeholder={t('tribalAffiliations.searchPlaceholder')}
      primaryAction={{ label: t('tribalAffiliations.newName'), icon: Plus, onClick: onCreate }}
      menuItems={[{ key: 'seed', label: t('tribalAffiliations.importSeed'), icon: ListPlus, onSelect: importIraqiSeed }]}
      renderRow={(item) => (
        <ListRowText
          title={item.name}
          meta={[
            levelLabel(item.level),
            t('personGroups.memberCount', { count: model.memberships.filter((member) => member.affiliationId === item.recordName).length }),
            item.virtual ? t('tribalAffiliations.fromFacts') : null,
          ]}
        />
      )}
      detail={active ? (
        <RecordPane
          title={active.name}
          status={status}
          dirty={active.virtual ? undefined : dirty}
          meta={active.virtual ? t('tribalAffiliations.derivedBadge') : null}
          saving={saving}
          record={activeRecord}
          onSave={onSave}
          saveLabel={active.virtual ? t('tribalAffiliations.createAndSave') : undefined}
          onToggleLock={active.virtual ? null : onToggleLock}
          onDelete={active.virtual ? null : onDelete}
        >
          <PaneCard>
            <PaneGrid>
              <PaneField label={t('reports.terms.name')}><Input {...text('name')} /></PaneField>
              <PaneField label={t('tribalAffiliations.field.level')}>
                <Select className="w-full" ariaLabel={t('tribalAffiliations.field.level')} disabled={locked} value={values.level || 'clan'} onChange={set('level')} options={levelOptions} />
              </PaneField>
              <PaneField label={t('tribalAffiliations.field.parentAffiliation')}>
                <Select
                  className="w-full"
                  ariaLabel={t('tribalAffiliations.field.parentAffiliation')}
                  disabled={locked}
                  value={values.parentAffiliation || ''}
                  onChange={set('parentAffiliation')}
                  options={[
                    { value: '', label: t('tribalAffiliations.noParent') },
                    ...realAffiliations.filter((item) => item.recordName !== active.recordName).map((item) => ({ value: item.recordName, label: optionLabel(item.record, levelLabel) })),
                  ]}
                />
              </PaneField>
              <PaneField label={t('tribalAffiliations.field.confidence')}>
                <Select className="w-full" ariaLabel={t('tribalAffiliations.field.confidence')} disabled={locked} value={values.confidence || 'unknown'} onChange={set('confidence')} options={confidenceOptions} />
              </PaneField>
              <PaneField label={t('tribalAffiliations.field.arabicName')}><Input {...text('arabicName')} dir="rtl" /></PaneField>
              <PaneField label={t('tribalAffiliations.field.englishName')}><Input {...text('englishName')} dir="ltr" /></PaneField>
            </PaneGrid>
            <PaneField label={t('editor.person.notes')}><Textarea rows={3} {...text('notes')} /></PaneField>
            {active.dataPackageSourceId || active.evidenceText || values.evidenceText ? (
              <PaneField
                label={t('tribalAffiliations.sourceEvidence')}
                hint={active.dataPackageSourceId
                  ? (page !== '' && page != null ? t('tribalAffiliations.sourceRefWithPage', { source: active.dataPackageSourceId, page }) : active.dataPackageSourceId)
                  : null}
              >
                <Textarea rows={3} {...text('evidenceText')} />
              </PaneField>
            ) : null}
          </PaneCard>

          <PaneCard title={t('tribalAffiliations.members')}>
            {locked ? null : (
              <PersonPicker className="max-w-none" persons={persons} value="" placeholder={t('personGroups.addPerson')} ariaLabel={t('tribalAffiliations.personToAdd')} onChange={addMember} />
            )}
            {members.length === 0 ? <p className="text-sm text-muted-foreground">{t('personGroups.noMembers')}</p> : (
              <ul className="flex flex-col gap-3">
                {members.map((member) => {
                  const id = member.relation.recordName;
                  const draft = memberDrafts[id] || {};
                  const name = localizeNoName(member.person?.label || '') || t('recordPane.unnamed');
                  const change = (field) => (value) => setMemberDrafts((state) => ({ ...state, [id]: { ...draft, [field]: value } }));
                  return (
                    <li key={`${active.recordName}-${id}`}>
                      <div className="flex min-h-11 items-center gap-2">
                        <Link to={`/person/${member.personId}`} className="-mx-2 min-w-0 flex-1 rounded-md px-2 py-1.5 hover:bg-accent">
                          <ListRowText title={name} meta={member.virtual ? t('tribalAffiliations.importedFactBadge') : [confidenceLabel(member.confidence), member.role]} />
                        </Link>
                        {member.virtual || locked ? null : (
                          <Button variant="ghost" size="icon" className="text-muted-foreground max-md:h-11 max-md:w-11" onClick={() => removeMember(member)} aria-label={t('personGroups.removePerson', { name })} title={t('personGroups.removePerson', { name })}>
                            <X size={16} aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                      {member.virtual || locked ? null : (
                        <details>
                          <summary className="min-h-9 cursor-pointer py-2 text-xs text-interactive">{t('tribalAffiliations.memberDetails')}</summary>
                          <div className="flex flex-col gap-3 pb-2">
                            <PaneGrid>
                              <PaneField label={t('tribalAffiliations.rolePlaceholder')}><Input dir="auto" value={draft.role || ''} onChange={(event) => change('role')(event.target.value)} /></PaneField>
                              <PaneField label={t('tribalAffiliations.field.confidence')}>
                                <Select className="w-full" ariaLabel={t('tribalAffiliations.field.confidence')} value={draft.confidence || 'unknown'} onChange={change('confidence')} options={confidenceOptions} />
                              </PaneField>
                              <PaneField label={t('tribalAffiliations.fromDate')}><DatePicker value={draft.fromDate || ''} onChange={change('fromDate')} ariaLabel={t('tribalAffiliations.fromDateLabel')} /></PaneField>
                              <PaneField label={t('tribalAffiliations.toDate')}><DatePicker value={draft.toDate || ''} onChange={change('toDate')} ariaLabel={t('tribalAffiliations.toDateLabel')} /></PaneField>
                            </PaneGrid>
                            <Button size="md" className="self-start" disabled={!membershipChanged(member)} onClick={() => saveMember(member)}>{t('tribalAffiliations.saveMember')}</Button>
                          </div>
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </PaneCard>

          {active.virtual ? null : (
            <PaneCard title={t('nav.sources')}>
              <SourceCitationsEditor ownerRecordName={active.recordName} ownerRecordType="TribalAffiliation" />
            </PaneCard>
          )}
        </RecordPane>
      ) : null}
    />
  );
}
