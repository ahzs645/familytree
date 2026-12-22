import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Plus, UserPlus, UsersRound, X } from 'lucide-react';
import { PersonPicker } from '../components/charts/PersonPicker.jsx';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { ColorInput, PaneCard, PaneField, PaneRow, PaneRows, RecordPane } from '../components/editors/RecordPane.jsx';
import { RelativesSelectionSheet } from '../components/editors/RelativesSelectionSheet.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { confirmDelete } from '../lib/confirmDelete.js';
import { useRecords } from '../lib/data/useRecords.js';
import { toCssHexColor } from '../lib/labelColors.js';
import { localizeNoName } from '../lib/personDisplayName.js';
import { isRecordLocked } from '../lib/recordLock.js';
import { createRecordEnvelope, createWithChangeLog, deleteWithChangeLog } from '../lib/recordWrite.js';
import { readRef, writeRef } from '../lib/schema.js';
import { lifeSpanLabel, personSummary } from '../models/index.js';

const GROUP_FIELDS = ['name', 'description', 'color'];

function groupName(record) {
  return record?.fields?.name?.value || record?.fields?.title?.value || '';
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
  // The first record opens at once on a phone, instead of a list of one.
  const [madeFirst, setMadeFirst] = useState(null);
  const modal = useModal();
  const [searchParams] = useSearchParams();
  const queryGroupId = searchParams.get('groupId');
  const {
    rows: groups, loading, active, activeId, setActiveId, values, setValues,
    dirty, saving, status, setStatus, onCreate, onSave, onToggleLock,
  } = useRecordEditor({
    recordType: 'PersonGroup',
    idPrefix: 'grp',
    fields: GROUP_FIELDS,
    labelOf: groupName,
    createValues: () => ({ name: t('personGroups.newName') }),
    toValues: groupToValues,
    savedMessage: t('common.saved'),
  });
  const { records: relations } = useRecords('PersonGroupRelation');
  const { records: personRecords } = useRecords('Person');
  const persons = useMemo(
    () => personRecords
      .map(personSummary)
      .filter(Boolean)
      .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [personRecords],
  );
  const [relativeSheetOpen, setRelativeSheetOpen] = useState(false);

  useEffect(() => {
    if (!queryGroupId || groups.length === 0) return;
    if (groups.some((group) => group.recordName === queryGroupId)) setActiveId(queryGroupId);
  }, [queryGroupId, groups, setActiveId]);

  const relationsByGroup = useMemo(() => {
    const byGroup = new Map();
    for (const relation of relations) {
      const id = readRef(relation.fields?.personGroup);
      byGroup.set(id, [...(byGroup.get(id) || []), relation]);
    }
    return byGroup;
  }, [relations]);
  const personById = useMemo(() => new Map(persons.map((person) => [person.recordName, person])), [persons]);
  const memberRelations = relationsByGroup.get(activeId) || [];

  const onDelete = useCallback(async () => {
    if (!active || isRecordLocked(active)) return;
    const confirmed = await confirmDelete(modal, t('personGroups.deleteConfirm'), { title: t('personGroups.deleteTitle'), okLabel: t('common.delete') });
    if (!confirmed) return;
    for (const relation of memberRelations) await deleteWithChangeLog(relation.recordName, 'PersonGroupRelation');
    await deleteWithChangeLog(active.recordName, 'PersonGroup');
  }, [active, memberRelations, modal, t]);

  const isMember = (id) => memberRelations.some((relation) => readRef(relation.fields?.person) === id);

  const addMembers = async (ids) => {
    let added = 0;
    for (const id of new Set(ids)) {
      if (!id || isMember(id)) continue;
      await createWithChangeLog(membershipRecord(activeId, id));
      added += 1;
    }
    return added;
  };

  const addRelativeSet = async (ids) => {
    try {
      const count = await addMembers(ids);
      setStatus(t('relativeSelection.addedToGroup', { count }));
    } catch {
      setStatus(t('simpleCrud.saveFailed'));
    }
  };

  const createFirst = () => { setMadeFirst('first'); return onCreate(); };

  if (!loading && groups.length === 0) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title={t('nav.personGroups')} />
        <EmptyState
          icon={UsersRound}
          title={t('personGroups.empty.title')}
          description={t('personGroups.empty.body')}
          action={{ label: t('personGroups.empty.createAction'), onClick: createFirst, icon: Plus }}
        />
      </div>
    );
  }

  const set = (field) => (value) => setValues((current) => ({ ...current, [field]: value }));
  const locked = isRecordLocked(active);
  const size = (group) => {
    const count = (relationsByGroup.get(group.recordName) || []).length;
    return count ? t('personGroups.memberCount', { count }) : t('personGroups.nobody');
  };
  const unnamed = t('recordPane.unnamed');

  return (
    <>
      <MasterDetailList
        title={t('nav.personGroups')}
        items={groups}
        activeId={activeId}
        onPick={setActiveId}
        openRequest={queryGroupId || madeFirst}
        searchText={(group) => `${groupName(group)} ${group.fields?.description?.value || ''}`}
        placeholder={t('personGroups.searchPlaceholder')}
        primaryAction={{ label: t('personGroups.newName'), icon: Plus, onClick: onCreate }}
        renderRow={(group) => (
          <ListRowText title={groupName(group) || unnamed} meta={size(group)} />
        )}
        detail={active ? (
          <RecordPane
            title={groupName(active) || unnamed}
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
                <PaneField label={t('personGroups.field.name')} className="flex-1">
                  <Input dir="auto" value={values.name || ''} disabled={locked} onChange={(event) => set('name')(event.target.value)} />
                </PaneField>
                <PaneField label={t('charts.objectInspector.color')}>
                  <ColorInput value={toCssHexColor(values.color) || '#64748b'} disabled={locked} onChange={set('color')} />
                </PaneField>
              </div>
              <PaneField label={t('reports.terms.description')}>
                <Textarea dir="auto" rows={3} value={values.description || ''} disabled={locked} onChange={(event) => set('description')(event.target.value)} />
              </PaneField>
            </PaneCard>
            <PaneCard title={t('personGroups.members')}>
              {locked ? null : (
                <div className="flex flex-wrap gap-2">
                  <PersonPicker
                    className="max-w-none flex-[1_1_14rem]"
                    persons={persons}
                    value=""
                    placeholder={t('personGroups.addPerson')}
                    ariaLabel={t('personGroups.addPerson')}
                    onChange={(id) => addMembers([id])}
                  />
                  <Button size="md" onClick={() => setRelativeSheetOpen(true)} className="max-md:min-h-11">
                    <UserPlus size={16} aria-hidden="true" />{t('relativeSelection.addSetToGroup')}
                  </Button>
                </div>
              )}
              <PaneRows
                key={activeId}
                items={memberRelations}
                empty={t('personGroups.noMembers')}
                renderItem={(relation) => {
                  const id = readRef(relation.fields?.person);
                  const person = personById.get(id);
                  const name = person ? localizeNoName(person.fullName) : unnamed;
                  return (
                    <PaneRow
                      key={relation.recordName}
                      to={person ? `/person/${id}` : null}
                      title={name}
                      meta={person ? lifeSpanLabel(person) : null}
                      actions={locked ? null : (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground max-md:h-11 max-md:w-11"
                          onClick={() => deleteWithChangeLog(relation.recordName, 'PersonGroupRelation')}
                          aria-label={t('personGroups.removePerson', { name })}
                          title={t('personGroups.removePerson', { name })}
                        >
                          <X size={16} aria-hidden="true" />
                        </Button>
                      )}
                    />
                  );
                }}
              />
            </PaneCard>
          </RecordPane>
        ) : null}
      />
      <RelativesSelectionSheet
        open={relativeSheetOpen}
        onClose={() => setRelativeSheetOpen(false)}
        persons={persons}
        initialPersonId=""
        onApply={addRelativeSet}
      />
    </>
  );
}
