/** Stories: a text in sections, with the pictures, sources and people it is about. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BookMarked, BookOpen, GripVertical, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PaneCard, PaneField, PaneGrid, PaneRow, RecordPane } from '../components/editors/RecordPane.jsx';
import { RecordPickerSheet } from '../components/editors/RecordPicker.jsx';
import { RelatedEntries, useRecordOptions } from '../components/editors/RelatedEntries.jsx';
import { useRecordEditor } from '../components/editors/useRecordEditor.js';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { MediaPreview } from '../components/media/MediaPreview.jsx';
import { Button } from '../components/ui/Button.jsx';
import { DatePicker } from '../components/ui/DatePicker.jsx';
import { DictationButton } from '../components/ui/DictationButton.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { PopoverItem, PopoverMenu } from '../components/ui/PopoverMenu.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { eventTypeLabel } from '../lib/catalogs.js';
import { saveWithChangeLog } from '../lib/changeLog.js';
import { confirmDelete } from '../lib/confirmDelete.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { useRecords } from '../lib/data/useRecords.js';
import { compareStrings } from '../lib/i18n.js';
import { generateId } from '../lib/ids.js';
import { compareListValues } from '../lib/listGrouping.js';
import { loadAssetsForMedia } from '../lib/mediaManagement.js';
import { isRecordLocked } from '../lib/recordLock.js';
import { createWithChangeLog, deleteWithChangeLog } from '../lib/recordWrite.js';
import { readConclusionType, readRef, writeRef } from '../lib/schema.js';
import { formatEventDate } from '../utils/formatDate.js';

const TARGET_TYPES = ['Person', 'Family', 'PersonEvent', 'FamilyEvent', 'Source', 'MediaPicture', 'MediaPDF', 'MediaURL', 'MediaAudio', 'MediaVideo'];
const MEDIA_TYPES = ['MediaPicture', 'MediaPDF', 'MediaURL', 'MediaAudio', 'MediaVideo'];
const STORY_FIELDS = ['title', 'subtitle', 'author', 'date', 'text'];

const storyTitle = (record) => record?.fields?.title?.value || record?.fields?.name?.value || '';

export default function Stories() {
  const { t } = useTranslation();
  const modal = useModal();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryStoryId = searchParams.get('storyId');
  const {
    rows: stories, loading, active, activeId, setActiveId, values, setValues,
    dirty, saving, status, setStatus, onCreate, onSave, onToggleLock,
  } = useRecordEditor({
    recordType: 'Story',
    idPrefix: 'story',
    fields: STORY_FIELDS,
    labelOf: storyTitle,
    createValues: () => ({ title: t('stories.newTitle') }),
  });
  const { records: sectionRecords } = useRecords('StorySection');
  const { records: relationRecords } = useRecords('StoryRelation');
  const { records: sectionRelationRecords } = useRecords('StorySectionRelation');
  const targetsByType = {
    Person: useRecords('Person').records,
    Family: useRecords('Family').records,
    PersonEvent: useRecords('PersonEvent').records,
    FamilyEvent: useRecords('FamilyEvent').records,
    Source: useRecords('Source').records,
    MediaPicture: useRecords('MediaPicture').records,
    MediaPDF: useRecords('MediaPDF').records,
    MediaURL: useRecords('MediaURL').records,
    MediaAudio: useRecords('MediaAudio').records,
    MediaVideo: useRecords('MediaVideo').records,
  };
  const [openRequest, setOpenRequest] = useState(queryStoryId);
  const [assetsByMedia, setAssetsByMedia] = useState({});
  const [draggedSectionId, setDraggedSectionId] = useState('');
  const eventStoryApplied = useRef(false);

  useEffect(() => {
    if (!queryStoryId || stories.length === 0) return;
    if (stories.some((story) => story.recordName === queryStoryId)) setActiveId(queryStoryId);
  }, [queryStoryId, stories, setActiveId]);

  const storySections = useMemo(
    () => sectionRecords.filter((s) => readRef(s.fields?.story) === activeId).sort((a, b) => (a.fields?.order?.value || 0) - (b.fields?.order?.value || 0)),
    [sectionRecords, activeId],
  );
  const storyRelations = useMemo(
    () => relationRecords.filter((r) => readRef(r.fields?.story) === activeId),
    [relationRecords, activeId],
  );
  const sectionRelations = useMemo(
    () => sectionRelationRecords.filter((relation) => storySections.some((section) => section.recordName === readRef(relation.fields?.storySection))),
    [sectionRelationRecords, storySections],
  );
  const mediaRecords = useMemo(() => MEDIA_TYPES.flatMap((type) => targetsByType[type] || []), [
    targetsByType.MediaPicture,
    targetsByType.MediaPDF,
    targetsByType.MediaURL,
    targetsByType.MediaAudio,
    targetsByType.MediaVideo,
  ]);

  useEffect(() => {
    let cancelled = false;
    loadAssetsForMedia(mediaRecords).then((loaded) => { if (!cancelled) setAssetsByMedia(loaded); });
    return () => { cancelled = true; };
  }, [mediaRecords]);

  useEffect(() => {
    const eventId = searchParams.get('eventId');
    if (!eventId || searchParams.get('createFromEvent') !== '1' || eventStoryApplied.current) return;
    eventStoryApplied.current = true;
    (async () => {
      const event = await getAppDataClient().records.get(eventId);
      if (!event || !['PersonEvent', 'FamilyEvent'].includes(event.recordType)) {
        setStatus(t('stories.eventMissing'));
        return;
      }
      const eventLabel = eventTypeLabel(readConclusionType(event), '') || t('stories.eventFallback');
      const story = {
        recordName: generateId('story'),
        recordType: 'Story',
        fields: { title: { value: t('stories.eventStoryTitle', { event: eventLabel }), type: 'STRING' } },
      };
      const section = {
        recordName: generateId('section'),
        recordType: 'StorySection',
        fields: {
          story: writeRef(story.recordName, 'Story'),
          title: { value: eventLabel, type: 'STRING' },
          text: { value: eventSectionText(event), type: 'STRING' },
          order: { value: 0, type: 'NUMBER' },
        },
      };
      const relation = {
        recordName: generateId('str'),
        recordType: 'StoryRelation',
        fields: {
          story: writeRef(story.recordName, 'Story'),
          target: writeRef(event.recordName, event.recordType),
          targetType: { value: event.recordType, type: 'STRING' },
        },
      };
      await createWithChangeLog(story);
      await createWithChangeLog(section);
      await createWithChangeLog(relation);
      setActiveId(story.recordName);
      setOpenRequest(story.recordName);
      const next = new URLSearchParams(searchParams);
      next.delete('eventId');
      next.delete('createFromEvent');
      next.set('storyId', story.recordName);
      setSearchParams(next, { replace: true });
    })();
  }, [searchParams, setSearchParams, setActiveId, setStatus, t]);

  const onDelete = async () => {
    if (!active) return;
    if (isRecordLocked(active)) {
      setStatus(t('editor.unlockBeforeDeleting'));
      return;
    }
    if (!(await confirmDelete(modal, t('stories.deleteConfirm'), { title: t('stories.deleteTitle'), okLabel: t('stories.deleteOk'), destructive: true }))) return;
    for (const section of storySections) await deleteWithChangeLog(section.recordName, 'StorySection');
    for (const relation of storyRelations) await deleteWithChangeLog(relation.recordName, 'StoryRelation');
    for (const relation of sectionRelations) await deleteWithChangeLog(relation.recordName, 'StorySectionRelation');
    await deleteWithChangeLog(active.recordName, 'Story');
  };

  const addSection = async () => {
    if (isRecordLocked(active)) {
      setStatus(t('stories.unlockFirst'));
      return;
    }
    if (!activeId) return;
    await createWithChangeLog({
      recordName: generateId('section'),
      recordType: 'StorySection',
      fields: {
        story: writeRef(activeId, 'Story'),
        title: { value: t('stories.newSection'), type: 'STRING' },
        text: { value: '', type: 'STRING' },
        order: { value: storySections.length, type: 'NUMBER' },
      },
    });
  };

  const updateSection = async (section, patch) => {
    if (isRecordLocked(active)) {
      setStatus(t('stories.unlockFirst'));
      return;
    }
    const next = { ...section, fields: { ...section.fields } };
    for (const [key, value] of Object.entries(patch)) next.fields[key] = { value, type: key === 'order' ? 'NUMBER' : 'STRING' };
    await saveWithChangeLog(next);
  };

  const deleteSection = async (section) => {
    if (isRecordLocked(active)) {
      setStatus(t('stories.unlockFirst'));
      return;
    }
    for (const relation of sectionRelations.filter((item) => readRef(item.fields?.storySection) === section.recordName)) {
      await deleteWithChangeLog(relation.recordName, 'StorySectionRelation');
    }
    await deleteWithChangeLog(section.recordName, 'StorySection');
  };

  const reorderSections = async (fromId, toId) => {
    if (!fromId || !toId || fromId === toId || isRecordLocked(active)) return;
    const ordered = [...storySections];
    const from = ordered.findIndex((section) => section.recordName === fromId);
    const to = ordered.findIndex((section) => section.recordName === toId);
    if (from < 0 || to < 0) return;
    const [moved] = ordered.splice(from, 1);
    ordered.splice(to, 0, moved);
    for (let index = 0; index < ordered.length; index += 1) {
      if (Number(ordered[index].fields?.order?.value) !== index) await updateSection(ordered[index], { order: index });
    }
  };

  const moveSection = async (section, delta) => {
    const index = storySections.findIndex((item) => item.recordName === section.recordName);
    const target = storySections[index + delta];
    if (target) await reorderSections(section.recordName, target.recordName);
  };

  const addSectionRelation = async (section, target) => {
    if (!activeId || !target || isRecordLocked(active)) return;
    const duplicate = sectionRelations.some((relation) => readRef(relation.fields?.storySection) === section.recordName && readRef(relation.fields?.target) === target.recordName);
    if (duplicate) return;
    await createWithChangeLog({
      recordName: generateId('ssr'),
      recordType: 'StorySectionRelation',
      fields: {
        storySection: writeRef(section.recordName, 'StorySection'),
        target: writeRef(target.recordName, target.recordType),
        targetType: { value: target.recordType, type: 'STRING' },
      },
    });
  };

  const removeSectionRelation = async (relation) => {
    if (isRecordLocked(active)) return;
    await deleteWithChangeLog(relation.recordName, 'StorySectionRelation');
  };

  const addRelation = async (target) => {
    if (isRecordLocked(active)) {
      setStatus(t('stories.unlockFirst'));
      return;
    }
    if (!activeId || !target) return;
    await createWithChangeLog({
      recordName: generateId('str'),
      recordType: 'StoryRelation',
      fields: {
        story: writeRef(activeId, 'Story'),
        target: writeRef(target.recordName, target.recordType),
        targetType: { value: target.recordType, type: 'STRING' },
      },
    });
  };

  const removeRelation = async (relation) => {
    if (isRecordLocked(active)) {
      setStatus(t('stories.unlockFirst'));
      return;
    }
    await deleteWithChangeLog(relation.recordName, 'StoryRelation');
  };

  const sorted = useMemo(() => [...stories].sort((a, b) => compareListValues(storyTitle(a), storyTitle(b), 'asc', compareStrings)), [stories]);
  const searchText = useCallback((record) => [
    ...STORY_FIELDS.map((name) => record.fields?.[name]?.value),
    ...sectionRecords.filter((section) => readRef(section.fields?.story) === record.recordName).flatMap((section) => [section.fields?.title?.value, section.fields?.text?.value]),
  ].filter(Boolean).join(' '), [sectionRecords]);

  const locked = isRecordLocked(active);
  const set = (patch) => setValues({ ...values, ...patch });
  const newStory = { label: t('stories.empty.createAction'), icon: Plus, onClick: onCreate };
  const setText = (text) => set({ text });

  const detail = active ? (
    <RecordPane
      title={storyTitle(active) || t('stories.untitled')}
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
          <PaneGrid>
            <PaneField label={t('stories.field.title')}><Input dir="auto" value={values.title || ''} onChange={(event) => set({ title: event.target.value })} /></PaneField>
            <PaneField label={t('stories.field.subtitle')}><Input dir="auto" value={values.subtitle || ''} onChange={(event) => set({ subtitle: event.target.value })} /></PaneField>
            <PaneField label={t('stories.field.author')}><Input dir="auto" value={values.author || ''} onChange={(event) => set({ author: event.target.value })} /></PaneField>
            <PaneField label={t('stories.field.date')}><DatePicker value={values.date || ''} onChange={(date) => set({ date })} disabled={locked} /></PaneField>
          </PaneGrid>
          <PaneField label={t('stories.field.text')}><Textarea dir="auto" rows={10} value={values.text || ''} onChange={(event) => setText(event.target.value)} /></PaneField>
          <DictationButton className="self-start" value={values.text || ''} onChange={setText} />
        </PaneCard>

        {storySections.map((section, index) => {
          const relations = sectionRelations.filter((relation) => readRef(relation.fields?.storySection) === section.recordName);
          return (
            <StorySection
              key={section.recordName}
              section={section}
              relations={relations}
              media={mediaRecords}
              sources={targetsByType.Source}
              assetsByMedia={assetsByMedia}
              isFirst={index === 0}
              isLast={index === storySections.length - 1}
              locked={locked}
              onChange={(patch) => updateSection(section, patch)}
              onMove={(delta) => moveSection(section, delta)}
              onDelete={() => deleteSection(section)}
              onAttach={(record) => addSectionRelation(section, record)}
              onDetach={removeSectionRelation}
              onDragStart={() => setDraggedSectionId(section.recordName)}
              onDrop={() => { reorderSections(draggedSectionId, section.recordName); setDraggedSectionId(''); }}
            />
          );
        })}
        <Button size="md" className="self-start" onClick={addSection}><Plus size={16} aria-hidden="true" />{t('stories.addSection')}</Button>

        <PaneCard title={t('stories.about')}>
          <RelatedEntries relations={storyRelations} types={TARGET_TYPES} recordsByType={targetsByType} onAdd={addRelation} onRemove={removeRelation} disabled={locked} />
        </PaneCard>
      </fieldset>
    </RecordPane>
  ) : null;

  if (loading && !stories.length) return <p className="p-10 text-sm text-muted-foreground">{t('common.loading')}</p>;

  return (
    <MasterDetailList
      title={t('stories.title')}
      items={sorted}
      total={stories.length}
      activeId={activeId}
      onPick={setActiveId}
      openRequest={openRequest}
      renderRow={(record) => (
        <ListRowText
          title={storyTitle(record) || t('stories.untitled')}
          meta={[record.fields?.subtitle?.value, record.fields?.author?.value, formatEventDate(record.fields?.date?.value)].filter(Boolean)}
        />
      )}
      searchText={searchText}
      placeholder={t('stories.searchPlaceholder')}
      exportColumns={STORY_FIELDS.map((name) => ({ key: name, label: t(`stories.field.${name}`), exportValue: (record) => record.fields?.[name]?.value || '' }))}
      exportName="stories"
      primaryAction={newStory}
      emptyIcon={BookOpen}
      emptyTitle={t('stories.emptyTitle')}
      emptyHint={t('stories.empty.body')}
      emptyAction={newStory}
      detail={detail}
    />
  );
}

/** One section of a story: its text, and the pictures and sources that go with it. */
function StorySection({
  section, relations, media, sources, assetsByMedia, isFirst, isLast, locked,
  onChange, onMove, onDelete, onAttach, onDetach, onDragStart, onDrop,
}) {
  const { t } = useTranslation();
  const stored = { title: section.fields?.title?.value || '', text: section.fields?.text?.value || '' };
  // Typed here, saved on leaving the field: one change in the log, not one per letter.
  const [draft, setDraft] = useState(stored);
  const [picking, setPicking] = useState('');
  useEffect(() => { setDraft({ title: stored.title, text: stored.text }); }, [stored.title, stored.text]);
  const save = (name) => { if (draft[name] !== stored[name]) onChange({ [name]: draft[name] }); };

  const relationFor = new Map(relations.map((relation) => [readRef(relation.fields?.target), relation]));
  const mediaOptions = useRecordOptions(media);
  const sourceOptions = useRecordOptions(sources);
  const attachedMedia = mediaOptions.filter((option) => relationFor.has(option.value));
  const attachedSources = sourceOptions.filter((option) => relationFor.has(option.value));
  const available = (picking === 'media' ? mediaOptions : sourceOptions).filter((option) => !relationFor.has(option.value));
  const detachButton = (option) => (
    <Button size="icon" variant="ghost" className="h-10 w-10 shrink-0" disabled={locked} onClick={() => onDetach(relationFor.get(option.value))} aria-label={t('related.unlinkNamed', { name: option.label })} title={t('common.remove')}>
      <X size={16} aria-hidden="true" />
    </Button>
  );

  return (
    <div onDragOver={(event) => event.preventDefault()} onDrop={onDrop}>
      <PaneCard>
        <div className="flex items-center gap-2">
          <span draggable={!locked} onDragStart={onDragStart} title={t('stories.dragSection')} className="hidden cursor-grab text-muted-foreground fine:block"><GripVertical size={16} aria-hidden="true" /></span>
          <Input dir="auto" aria-label={t('stories.sectionTitle')} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} onBlur={() => save('title')} />
          <PopoverMenu label={t('lists.more')} size="md">
            {({ close }) => (
              <>
                <PopoverItem icon={ArrowUp} disabled={locked || isFirst} onClick={() => { close(); onMove(-1); }}>{t('stories.moveUp')}</PopoverItem>
                <PopoverItem icon={ArrowDown} disabled={locked || isLast} onClick={() => { close(); onMove(1); }}>{t('stories.moveDown')}</PopoverItem>
                <PopoverItem icon={Trash2} destructive disabled={locked} onClick={() => { close(); onDelete(); }}>{t('stories.deleteSection')}</PopoverItem>
              </>
            )}
          </PopoverMenu>
        </div>
        <Textarea dir="auto" rows={5} aria-label={t('stories.sectionText')} value={draft.text} onChange={(event) => setDraft({ ...draft, text: event.target.value })} onBlur={() => save('text')} />
        {attachedMedia.length ? (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {attachedMedia.map((option) => (
              <li key={option.value} className="min-w-0">
                <MediaPreview record={option.record} assets={assetsByMedia[option.value] || []} />
                <div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-sm"><bdi>{option.label}</bdi></span>{detachButton(option)}</div>
              </li>
            ))}
          </ul>
        ) : null}
        {attachedSources.length ? (
          <ul className="flex flex-col">
            {attachedSources.map((option) => <PaneRow key={option.value} title={option.label} meta={[t('glossary.source')]} actions={detachButton(option)} />)}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button size="md" disabled={locked || !media.length} onClick={() => setPicking('media')}><ImagePlus size={16} aria-hidden="true" />{t('stories.attachMedia')}</Button>
          <Button size="md" disabled={locked || !sources.length} onClick={() => setPicking('source')}><BookMarked size={16} aria-hidden="true" />{t('stories.attachSource')}</Button>
          <DictationButton className="h-10" value={draft.text} onChange={(text) => { setDraft({ ...draft, text }); onChange({ text }); }} />
        </div>
      </PaneCard>
      {picking ? (
        <RecordPickerSheet
          title={t(picking === 'media' ? 'stories.attachMedia' : 'stories.attachSource')}
          options={available}
          onPick={(id) => onAttach(available.find((option) => option.value === id).record)}
          onClose={() => setPicking('')}
        />
      ) : null}
    </div>
  );
}

function eventSectionText(event) {
  return [
    event.fields?.date?.value,
    event.fields?.description?.value || event.fields?.userDescription?.value,
    event.fields?.address?.value,
  ].filter(Boolean).join('\n\n');
}
