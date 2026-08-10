import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UsersRound } from 'lucide-react';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { readRef, writeRef } from '../lib/schema.js';
import { personSummary } from '../models/index.js';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { FieldRow } from '../components/editors/FieldRow.jsx';
import { formClasses } from '../components/ui/formClasses.js';
import { useModal } from '../contexts/ModalContext.jsx';
import { isRecordLocked } from '../lib/recordLock.js';
import { SaveStatus } from '../components/editors/SaveStatus.jsx';
import { RecordLockButton } from '../components/editors/RecordLockButton.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { useRecords } from '../lib/data/useRecords.js';
import { createRecordEnvelope, createWithChangeLog, deleteWithChangeLog } from '../lib/recordWrite.js';
import { PageTitle } from '../components/ui/PageTitle.jsx';
import { RelativesSelectionSheet } from '../components/editors/RelativesSelectionSheet.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';

const GROUP_FIELDS = ['name', 'description', 'color'];

function groupName(record) {
  return record?.fields?.name?.value || record?.fields?.title?.value || record?.recordName || 'Group';
}

function groupToValues(record) {
  return {
    name: record.fields?.name?.value || '',
    description: record.fields?.description?.value || record.fields?.userDescription?.value || '',
    color: record.fields?.color?.value || '',
  };
}

function membershipRecord(groupId, personRecordName) {
  const record = createRecordEnvelope('PersonGroupRelation', 'pgr');
  record.fields.personGroup = writeRef(groupId, 'PersonGroup');
  record.fields.person = writeRef(personRecordName, 'Person');
  return record;
}

export default function PersonGroups() {
  const { t } = useTranslation();
  const modal = useModal();
  const [searchParams] = useSearchParams();
  const queryGroupId = searchParams.get('groupId');
  const {
    rows: groups, loading: groupsLoading, active, activeId, setActiveId, values, setValues,
    dirty, saving, status, setStatus, onCreate, onSave, onToggleLock,
  } = useRecordEditor({
    recordType: 'PersonGroup',
    noun: 'group',
    idPrefix: 'grp',
    fields: GROUP_FIELDS,
    labelOf: groupName,
    createValues: () => ({ name: t('personGroups.newName', { defaultValue: 'New Group' }) }),
    toValues: groupToValues,
  });
  const { records: relations } = useRecords('PersonGroupRelation');
  const { records: personRecords } = useRecords('Person');
  const persons = useMemo(
    () => personRecords
      .map((rec) => ({ rec, summary: personSummary(rec) }))
      .filter((x) => x.summary)
      .sort((a, b) => a.summary.fullName.localeCompare(b.summary.fullName)),
    [personRecords],
  );
  const [personId, setPersonId] = useState('');
  const [relativeSheetOpen, setRelativeSheetOpen] = useState(false);

  useEffect(() => {
    if (!queryGroupId || groups.length === 0) return;
    if (groups.some((group) => group.recordName === queryGroupId)) setActiveId(queryGroupId);
  }, [queryGroupId, groups, setActiveId]);

  const memberRelations = useMemo(() => relations.filter((r) => readRef(r.fields?.personGroup) === activeId), [relations, activeId]);
  const members = memberRelations.map((rel) => {
    const id = readRef(rel.fields?.person);
    return { rel, person: persons.find((p) => p.rec.recordName === id) };
  });

  const onDelete = useCallback(async () => {
    if (!active) return;
    if (isRecordLocked(active)) {
      setStatus(t('personGroups.unlockBeforeDelete', { defaultValue: 'Unlock this group before deleting.' }));
      return;
    }
    const confirmed = await modal.confirm(
      t('personGroups.deleteConfirm', {
        defaultValue: 'Delete this group? Members keep their records — only the group and its memberships are removed.',
      }),
      {
        title: t('personGroups.deleteTitle', { defaultValue: 'Delete group' }),
        okLabel: t('common.delete', { defaultValue: 'Delete' }),
        destructive: true,
      },
    );
    if (!confirmed) return;
    for (const rel of memberRelations) {
      await deleteWithChangeLog(rel.recordName, 'PersonGroupRelation');
    }
    await deleteWithChangeLog(active.recordName, 'PersonGroup');
  }, [active, memberRelations, modal, setStatus, t]);

  const addRelativeSet = async (ids) => {
    if (isRecordLocked(active)) {
      setStatus(t('personGroups.unlockBeforeEditMembers', { defaultValue: 'Unlock this group before editing members.' }));
      return;
    }
    if (!activeId) return;
    try {
      const existing = new Set(memberRelations.map((r) => readRef(r.fields?.person)).filter(Boolean));
      let added = 0;
      for (const id of ids) {
        if (existing.has(id)) continue;
        existing.add(id);
        await createWithChangeLog(membershipRecord(activeId, id));
        added += 1;
      }
      setStatus(t('relativeSelection.addedToGroup', { count: added }));
    } catch (error) {
      setStatus(error.message);
    }
  };

  const addMember = async () => {
    if (isRecordLocked(active)) {
      setStatus(t('personGroups.unlockBeforeEditMembers', { defaultValue: 'Unlock this group before editing members.' }));
      return;
    }
    if (!activeId || !personId || memberRelations.some((r) => readRef(r.fields?.person) === personId)) return;
    await createWithChangeLog(membershipRecord(activeId, personId));
    setPersonId('');
  };

  const removeMember = async (rel) => {
    if (isRecordLocked(active)) {
      setStatus(t('personGroups.unlockBeforeEditMembers', { defaultValue: 'Unlock this group before editing members.' }));
      return;
    }
    await deleteWithChangeLog(rel.recordName, 'PersonGroupRelation');
  };

  const emptyState = (
    <EmptyState
      icon={UsersRound}
      title={t('personGroups.empty.title', { defaultValue: 'No groups yet' })}
      description={t('personGroups.empty.body', {
        defaultValue: 'A group gathers people your tree does not otherwise connect — everyone who sailed on the same passage, the households in one parish register, the cousins you are still trying to place — and colours them wherever they appear.',
      })}
      action={{ label: t('personGroups.empty.createAction', { defaultValue: 'Create a group' }), onClick: onCreate }}
    />
  );

  const detail = active ? (
    <div className="p-5 max-w-3xl">
      <div className="flex items-center gap-2 mb-4">
        <h2 className="text-base font-semibold truncate">{groupName(active)}</h2>
        <span className="ms-auto"><SaveStatus status={status} dirty={dirty} /></span>
        <RecordLockButton record={active} saving={saving} onToggle={onToggleLock} />
        <button onClick={onDelete} disabled={isRecordLocked(active)} className="text-destructive-text border border-border rounded-md px-3 py-1.5 text-xs hover:bg-destructive/10 disabled:opacity-50">
          {t('common.delete', { defaultValue: 'Delete' })}
        </button>
        <Button variant="primary" size="md" onClick={onSave} disabled={saving || isRecordLocked(active) || !dirty} title={t('editor.saveShortcut', { defaultValue: 'Save (⌘/Ctrl+S)' })}>
          {saving ? t('common.saving', { defaultValue: 'Saving…' }) : t('common.save', { defaultValue: 'Save' })}
        </Button>
      </div>
      <FieldRow label={t('personGroups.field.name', { defaultValue: 'Group name' })}><input value={values.name || ''} onChange={(e) => setValues({ ...values, name: e.target.value })} className={formClasses.input} /></FieldRow>
      <FieldRow label={t('charts.objectInspector.color', { defaultValue: 'Color' })}><input value={values.color || ''} onChange={(e) => setValues({ ...values, color: e.target.value })} className={formClasses.input} /></FieldRow>
      <FieldRow label={t('reports.terms.description', { defaultValue: 'Description' })}><textarea rows={4} value={values.description || ''} onChange={(e) => setValues({ ...values, description: e.target.value })} className={formClasses.textarea} /></FieldRow>

      <section className="mt-6 border border-border rounded-md p-3 bg-card">
        <h3 className="text-sm font-semibold mb-3">
          {t('personGroups.membersHeading', { count: members.length, defaultValue: 'Members · {count}' })}
        </h3>
        <div className="space-y-2 mb-3">
          {members.length === 0 ? (
            <div className="text-sm text-muted-foreground">{t('personGroups.noMembers', { defaultValue: 'No members.' })}</div>
          ) : members.map(({ rel, person }) => (
            <div key={rel.recordName} className="flex items-center gap-2 bg-secondary/40 rounded-md p-2">
              <span className="text-sm flex-1">{person?.summary.fullName || readRef(rel.fields?.person)}</span>
              <button onClick={() => removeMember(rel)} className="text-xs text-destructive-text">
                {t('personGroups.removeNow', { defaultValue: 'Remove now' })}
              </button>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <select value={personId} onChange={(e) => setPersonId(e.target.value)} className="bg-background border border-border rounded-md px-2 py-1.5 text-sm" aria-label={t('personGroups.memberSelectLabel', { defaultValue: 'Group member person' })}>
            <option value="">{t('related.selectPerson', { defaultValue: 'Select person…' })}</option>
            {persons.map(({ rec, summary }) => <option key={rec.recordName} value={rec.recordName}>{summary.fullName}</option>)}
          </select>
          <button onClick={addMember} className="bg-secondary border border-border rounded-md px-3 py-1.5 text-xs">
            {t('personGroups.addNow', { defaultValue: 'Add now' })}
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button onClick={() => setRelativeSheetOpen(true)} className="bg-secondary border border-border rounded-md px-3 py-1.5 text-xs">{t('relativeSelection.addSetToGroup')}</button>
        </div>
      </section>
    </div>
  ) : emptyState;

  return (
    <div className="flex flex-col h-full">
      <header className="flex items-center gap-3 px-5 py-3 border-b border-border bg-card">
        <PageTitle className="text-base font-semibold">{t('nav.personGroups', { defaultValue: 'Person groups' })}</PageTitle>
        <span className="text-xs text-muted-foreground">{groups.length}</span>
        <Button variant="primary" size="sm" onClick={onCreate} className="ms-auto">{t('simpleCrud.new', { defaultValue: '+ New' })}</Button>
      </header>
      <div className="flex-1 min-h-0">
        {/* Nothing to search or pick from yet: give the whole region to the
            empty state instead of hiding it behind an empty list pane. */}
        {!groupsLoading && groups.length === 0 ? emptyState : (
          <MasterDetailList
            items={groups}
            activeId={activeId}
            onPick={setActiveId}
            renderRow={(g) => <div className="text-sm">{groupName(g)}</div>}
            placeholder={t('personGroups.searchPlaceholder', { defaultValue: 'Search groups...' })}
            detail={detail}
            emptyTitle={groups.length === 0
              ? t('personGroups.empty.listTitle', { defaultValue: 'No groups yet' })
              : t('personGroups.empty.filteredTitle', { defaultValue: 'No groups match' })}
            emptyHint={groups.length === 0
              ? t('personGroups.empty.listHint', { defaultValue: 'Groups you create show up in this list.' })
              : t('personGroups.empty.filteredHint', { defaultValue: 'Clear the search box to see all your groups.' })}
          />
        )}
      </div>
      <RelativesSelectionSheet
        open={relativeSheetOpen}
        onClose={() => setRelativeSheetOpen(false)}
        persons={persons.map(({ summary }) => summary)}
        initialPersonId={personId}
        onApply={addRelativeSet}
      />
    </div>
  );
}
