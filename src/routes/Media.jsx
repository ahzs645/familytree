/**
 * Pictures, documents, recordings and web links: a grid, and the picked record
 * beside it (in its place on a phone).
 *
 * `/views/media-gallery`, or `?mode=gallery`, shows the same thing to look at
 * only. `?targetId=` narrows it to one person, family, place… and `?mediaId=`
 * opens one record.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { ArrowLeft, Camera, Download, Eye, FolderSearch, Images, Link2, ListChecks, Mic, Play, Plus, Sheet as SheetIcon, Video, X } from 'lucide-react';
import { useModal } from '../contexts/ModalContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { BulkActionBar } from '../components/lists/BulkActionBar.jsx';
import { BulkLabelMenu } from '../components/lists/BulkLabelMenu.jsx';
import { FiltersMenu } from '../components/lists/FiltersMenu.jsx';
import { ListHeader, ListSearch, listSummary } from '../components/lists/ListHeader.jsx';
import { ListActionsMenu } from '../components/lists/ListReportWorkbench.jsx';
import { OverflowMenu } from '../components/lists/OverflowMenu.jsx';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { ColumnField, FilterField, FilterSelect, SortField } from '../components/lists/listFilterFields.jsx';
import { useColumnVisibility } from '../components/lists/useColumnVisibility.js';
import { useListSelection } from '../components/lists/useListSelection.js';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { useSortProfile } from '../components/lists/useSortProfile.js';
import { ImageEditingSheet } from '../components/ImageEditingSheet.jsx';
import { CaptureSheet } from '../components/media/CaptureSheet.jsx';
import { GalleryDetail } from '../components/media/GalleryDetail.jsx';
import { MediaDetail } from '../components/media/MediaDetail.jsx';
import { MediaTile } from '../components/media/MediaTile.jsx';
import { AddMediaSheet, DeleteMediaSheet, EntryImageSheet } from '../components/media/MediaWorkflowSheets.jsx';
import { editedFilename, loadImage } from '../components/media/mediaHelpers.js';
import { useMediaCapture } from '../components/media/useMediaCapture.js';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { SegmentedButtons } from '../components/ui/SegmentedButtons.jsx';
import { getAppPreferences, patchAppPreferences } from '../lib/appPreferences.js';
import { saveWithChangeLog } from '../lib/changeLog.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { useRecords } from '../lib/data/useRecords.js';
import { useDirtyBaseline } from '../lib/editorState.js';
import { formatInteger, matchesSearchText } from '../lib/i18n.js';
import { downloadRowsAsCsv } from '../lib/listExport.js';
import {
  createMediaRecordsFromFiles,
  createMediaURLRecord,
  matchMediaFiles,
  replaceMediaRecordAsset,
  replaceMediaRecordImageData,
} from '../lib/mediaFolderMatch.js';
import {
  DEFAULT_MEDIA_GALLERY_PREFERENCES,
  MEDIA_RECORD_TYPES,
  assetToBlob,
  attachMediaToTarget,
  buildMediaExportZip,
  deleteMediaEverywhere,
  detachMediaFromTarget,
  findMediaReferences,
  groupMediaRecords,
  loadAssetsForMedia,
  mediaTimestamp,
  mediaTitle,
  normalizeMediaGalleryPreferences,
  setMediaAsEntryImage,
} from '../lib/mediaManagement.js';
import { buildMediaSlideshowSearchParams, mediaAssetSrc } from '../lib/mediaPresentation.js';
import { applyMediaValues, mediaValues } from '../lib/mediaValues.js';
import { isRecordLocked } from '../lib/recordLock.js';
import { recordTitle, recordTypeName } from '../lib/recordText.js';
import { readRef } from '../lib/schema.js';
import { useIsMobile } from '../lib/useIsMobile.js';
import { useRecordLock } from '../lib/useRecordLock.js';
import { useSaveShortcut } from '../lib/useSaveShortcut.js';
import { cn } from '../lib/utils.js';

const TILE_GRID = {
  small: 'grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))]',
  medium: 'grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]',
  large: 'grid-cols-[repeat(auto-fill,minmax(15rem,1fr))]',
};

const text = (record, ...names) => names.map((name) => record.fields?.[name]?.value).find(Boolean) || '';

export default function Media() {
  const { t, localization } = useTranslation();
  const navigate = useNavigate();
  const modal = useModal();
  const isMobile = useIsMobile();
  const { pathname } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const targetId = searchParams.get('targetId') || searchParams.get('subjectId') || '';
  const targetType = searchParams.get('targetType') || '';
  const mediaIdParam = searchParams.get('mediaId') || '';
  const mode = searchParams.get('mode');
  const readOnly = mode ? mode === 'gallery' : pathname.startsWith('/views/media-gallery');

  const { records: people } = useRecords('Person');
  const peopleById = useMemo(() => new Map(people.map((person) => [person.recordName, person])), [people]);
  const nameOf = useCallback(
    (record) => recordTitle(record, { people: peopleById, t }) || recordTypeName(t, record?.recordType),
    [peopleById, t],
  );
  const notify = useCallback((message, kind) => { modal.toast(message, kind ? { kind } : {}); }, [modal]);
  const failed = useCallback(() => notify(t('mediaManager.status.failed'), 'error'), [notify, t]);

  // ---- The records ----------------------------------------------------------
  const [media, setMedia] = useState(null);
  const [loadSeq, setLoadSeq] = useState(0);
  const reload = useCallback(async () => {
    const data = getAppDataClient();
    const results = await Promise.all(MEDIA_RECORD_TYPES.map((type) => data.records.query(type, { limit: 100000 })));
    setMedia(results.flatMap(({ records }) => records));
    setLoadSeq((n) => n + 1);
  }, []);
  useEffect(() => { reload(); }, [reload]);
  const all = useMemo(() => media || [], [media]);

  const [subject, setSubject] = useState(null);
  const [subjectMediaIds, setSubjectMediaIds] = useState(null);
  useEffect(() => {
    if (!targetId) {
      setSubject(null);
      setSubjectMediaIds(null);
      return undefined;
    }
    let cancelled = false;
    const data = getAppDataClient();
    Promise.all([
      data.records.query('MediaRelation', { referenceField: 'target', referenceValue: targetId, limit: 100000 }),
      data.records.get(targetId),
    ]).then(([relations, target]) => {
      if (cancelled) return;
      setSubjectMediaIds(new Set(relations.records.map((relation) => readRef(relation.fields?.media)).filter(Boolean)));
      setSubject(target || { recordName: targetId, recordType: targetType, fields: {} });
    });
    return () => { cancelled = true; };
    // loadSeq: adding or removing media changes what belongs to the subject.
  }, [targetId, targetType, loadSeq]);

  // ---- What the grid shows ----------------------------------------------------
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [gallery, setGallery] = useState(DEFAULT_MEDIA_GALLERY_PREFERENCES);
  const sortOptions = useMemo(() => [
    { key: 'title', label: t('mediaManager.grouping.sortTitle') },
    { key: 'date', label: t('mediaManager.grouping.sortDate') },
  ], [t]);
  const sortProfile = useSortProfile('media', sortOptions, 'title');
  useEffect(() => {
    let cancelled = false;
    getAppPreferences().then((preferences) => {
      if (cancelled) return;
      const saved = normalizeMediaGalleryPreferences(preferences.media?.gallery);
      setGallery(saved);
      try {
        if (!localStorage.getItem('list:sort:media')) sortProfile.setSortKey(saved.sortBy);
      } catch { /* storage is off; the default order stands */ }
    });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const updateGallery = (patch) => {
    if (patch.sortBy) sortProfile.setSortKey(patch.sortBy);
    const next = normalizeMediaGalleryPreferences({ ...gallery, ...patch });
    setGallery(next);
    patchAppPreferences('media.gallery', next);
  };

  const columns = useMemo(() => {
    const day = new Intl.DateTimeFormat(localization.locale, { dateStyle: 'medium' });
    return [
      { key: 'title', label: t('lists.columnLabels.title'), alwaysVisible: true, exportValue: mediaTitle },
      { key: 'type', label: t('lists.columnLabels.type'), show: (record) => recordTypeName(t, record.recordType), exportValue: (record) => recordTypeName(t, record.recordType) },
      { key: 'date', label: t('lists.columnLabels.date'), defaultVisible: false, show: (record) => (mediaTimestamp(record) ? day.format(mediaTimestamp(record)) : ''), exportValue: (record) => text(record, 'date', 'mft_creationDate') },
      { key: 'filename', label: t('lists.columnLabels.filename'), defaultVisible: false, exportValue: (record) => text(record, 'filename', 'fileName') },
      { key: 'description', label: t('lists.columnLabels.description'), defaultVisible: false, exportValue: (record) => text(record, 'description', 'userDescription') },
      { key: 'url', label: t('lists.columnLabels.url'), defaultVisible: false, exportValue: (record) => text(record, 'url') },
      { key: 'recordId', label: t('lists.columnLabels.recordId'), defaultVisible: false, exportValue: (record) => record.recordName },
    ];
  }, [localization.locale, t]);
  const columnVisibility = useColumnVisibility('media', columns);
  const tileColumns = columns.filter((column) => column.key !== 'title' && columnVisibility.isVisible(column.key));

  const ofType = useMemo(() => (typeFilter === 'all' ? all : all.filter((record) => record.recordType === typeFilter)), [all, typeFilter]);
  const scoped = useScopedRows(ofType, { entityType: typeFilter === 'all' ? 'Media' : typeFilter, rowIds: (record) => record.recordName });
  const inSubject = useMemo(
    () => (subjectMediaIds ? all.filter((record) => subjectMediaIds.has(record.recordName)) : all),
    [all, subjectMediaIds],
  );
  const shown = useMemo(() => {
    const rows = subjectMediaIds ? scoped.rows.filter((record) => subjectMediaIds.has(record.recordName)) : scoped.rows;
    if (!query.trim()) return rows;
    return rows.filter((record) => matchesSearchText([
      mediaTitle(record), text(record, 'filename', 'fileName'), text(record, 'description', 'userDescription'), text(record, 'url'),
    ].join(' '), query));
  }, [query, scoped.rows, subjectMediaIds]);
  const groups = useMemo(
    () => groupMediaRecords(shown, { ...gallery, sortBy: sortProfile.sortKey }, localization.locale),
    [gallery, localization.locale, shown, sortProfile.sortKey],
  );
  const orderedIds = useMemo(() => groups.flatMap((group) => group.records.map((record) => record.recordName)), [groups]);
  const groupLabel = (group) => {
    if (group.kind === 'type') return t(`mediaManager.types.${group.value || 'unknown'}`);
    if (group.value === 'unknown') return t('mediaManager.grouping.unknownDate');
    const year = new Intl.NumberFormat(localization.locale, { useGrouping: false }).format(group.value);
    return group.kind === 'decade' ? t('mediaManager.grouping.decadeLabel', { year }) : year;
  };

  // ---- The picked record --------------------------------------------------------
  const [activeId, setActiveId] = useState(null);
  const openedParam = useRef('');
  useEffect(() => {
    if (!mediaIdParam) openedParam.current = '';
    // The address opens its record once; after that the user is free to pick another.
    else if (openedParam.current !== mediaIdParam && all.some((record) => record.recordName === mediaIdParam)) {
      openedParam.current = mediaIdParam;
      setActiveId(mediaIdParam);
      return;
    }
    if (activeId && orderedIds.includes(activeId)) return;
    // On a phone the grid is the page, so nothing opens by itself.
    if (activeId && all.some((record) => record.recordName === activeId) && isMobile) return;
    setActiveId(isMobile ? null : orderedIds[0] || null);
  }, [activeId, all, isMobile, mediaIdParam, orderedIds]);
  const active = all.find((record) => record.recordName === activeId) || null;

  const [assets, setAssets] = useState([]);
  const [relations, setRelations] = useState([]);
  const withTargets = useCallback(async (records) => {
    const references = await findMediaReferences(records.map((record) => record.recordName));
    const data = getAppDataClient();
    return Promise.all(references.map(async (rel) => {
      const id = readRef(rel.fields?.target);
      return { rel, target: id ? await data.records.get(id) : null };
    }));
  }, []);
  useEffect(() => {
    setAssets([]);
    setRelations([]);
    if (!active) return undefined;
    let cancelled = false;
    Promise.all([loadAssetsForMedia([active]), withTargets([active])]).then(([byMedia, references]) => {
      if (cancelled) return;
      setAssets(byMedia[active.recordName] || []);
      setRelations(references);
    });
    return () => { cancelled = true; };
  }, [active, withTargets]);

  const [values, setValues] = useState({});
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  useEffect(() => {
    if (active) setValues(mediaValues(active));
  }, [active]);
  useEffect(() => { setStatus(null); }, [activeId]);
  useEffect(() => {
    if (!status) return undefined;
    const timer = setTimeout(() => setStatus(null), 2500);
    return () => clearTimeout(timer);
  }, [status]);
  const edited = useMemo(() => {
    const stored = mediaValues(active);
    return Object.fromEntries(Object.entries(values).filter(([name, value]) => value !== stored[name]));
  }, [active, values]);
  const dirty = useDirtyBaseline(edited, { recordKey: active?.recordName, reloadKey: loadSeq, enabled: !!active && !saving && !readOnly });

  const onSave = useCallback(async () => {
    if (!active) return;
    if (isRecordLocked(active)) {
      setStatus(t('mediaManager.status.unlockSave'));
      return;
    }
    setSaving(true);
    try {
      await saveWithChangeLog(applyMediaValues(active, values));
      await reload();
      setStatus(t('common.saved'));
    } catch {
      failed();
    } finally {
      setSaving(false);
    }
  }, [active, failed, reload, t, values]);
  useSaveShortcut(onSave, { enabled: !!active && !saving && !readOnly && !isRecordLocked(active) && dirty });
  const onToggleLock = useRecordLock({
    record: active,
    setRecord: (next) => setMedia((rows) => rows.map((row) => (row.recordName === next.recordName ? next : row))),
    setSaving,
    reload,
  });

  // ---- Selecting ------------------------------------------------------------------
  const selection = useListSelection(orderedIds);
  const [selecting, setSelecting] = useState(false);
  const showSelectionBar = selecting || selection.count > 0;
  const stopSelecting = () => {
    selection.clear();
    setSelecting(false);
  };
  const selectedRecords = useMemo(() => all.filter((record) => selection.isSelected(record.recordName)), [all, selection]);

  const playSlideshow = () => {
    const wholeTree = shown.length === all.length;
    const mediaIds = selection.count ? selection.selectedIds : wholeTree ? [] : orderedIds;
    navigate(`/slideshow?${buildMediaSlideshowSearchParams({ mediaIds }).toString()}`);
  };
  const exportFiles = async () => {
    try {
      const result = await buildMediaExportZip(selectedRecords, await loadAssetsForMedia(selectedRecords));
      if (!result.fileCount) {
        notify(t('mediaManager.status.noExportableFiles'));
        return;
      }
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = t('mediaManager.export.filename');
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify(t('mediaManager.status.exported', { count: result.fileCount }), 'success');
    } catch {
      failed();
    }
  };

  const selectionActions = [
    { key: 'slideshow', label: t('mediaManager.actions.slideshow'), icon: Play, run: playSlideshow },
    { key: 'files', label: t('mediaManager.actions.exportFiles'), icon: Download, run: exportFiles },
    { key: 'csv', label: t('lists.exportCsv'), icon: SheetIcon, run: () => downloadRowsAsCsv('media-selected', selectedRecords, columns) },
  ];

  // ---- Adding ------------------------------------------------------------------------
  const [sheet, setSheet] = useState(null); // 'add' | 'entryImage'
  const [busy, setBusy] = useState(false);
  const folderRef = useRef(null);
  const replaceRef = useRef(null);
  const showNew = useCallback(async (record) => {
    await reload();
    if (record) setActiveId(record.recordName);
  }, [reload]);
  const capture = useMediaCapture({ notify, onCaptured: showNew });

  const addFiles = async (files, target, name) => {
    setBusy(true);
    try {
      const result = await createMediaRecordsFromFiles([...files]);
      for (const record of result.records) await attachMediaToTarget(record, target);
      setSheet(null);
      await showNew(result.records[0]);
      notify(t('mediaManager.status.added', { count: result.created, name }), 'success');
    } catch {
      failed();
    } finally {
      setBusy(false);
    }
  };
  const addLink = async () => {
    const url = await modal.prompt(t('mediaManager.addUrl.prompt'), '', { title: t('mediaManager.addUrl.title'), okLabel: t('common.add'), placeholder: 'https://' });
    if (!url?.trim()) return;
    try {
      const record = await createMediaURLRecord(url);
      if (subject) await attachMediaToTarget(record, subject);
      await showNew(record);
      notify(t('mediaManager.status.addedUrl'), 'success');
    } catch {
      failed();
    }
  };
  const matchFolder = async (files) => {
    if (!files?.length) return;
    try {
      const result = await matchMediaFiles([...files]);
      await reload();
      notify(t('mediaManager.status.matched', { count: result.matched }), 'success');
    } catch {
      failed();
    }
  };

  // ---- Changing the picked record's file --------------------------------------------------
  const [editorSrc, setEditorSrc] = useState(null);
  const replaceFile = async (files) => {
    const file = files?.[0];
    if (replaceRef.current) replaceRef.current.value = '';
    if (!file || !active || isRecordLocked(active)) return;
    try {
      await replaceMediaRecordAsset(active, file);
      await reload();
      setStatus(t('mediaManager.status.replaced'));
    } catch {
      failed();
    }
  };
  const savePicture = async (dataUrl, operation, mimeType, message) => {
    const dataBase64 = String(dataUrl || '').split(',')[1] || '';
    await replaceMediaRecordImageData(active, {
      dataBase64,
      mimeType,
      filename: editedFilename(assets[0]?.filename || values.filename || active.recordName, operation, mimeType),
    });
    await reload();
    setStatus(message);
  };
  const quickEdit = async (operation) => {
    const src = mediaAssetSrc(assets[0]);
    if (!src || isRecordLocked(active)) return;
    try {
      const image = await loadImage(src);
      const { naturalWidth: width, naturalHeight: height } = image;
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');
      if (operation === 'rotate') {
        canvas.width = height;
        canvas.height = width;
        context.translate(height / 2, width / 2);
        context.rotate(Math.PI / 2);
        context.drawImage(image, -width / 2, -height / 2);
      } else {
        const side = Math.min(width, height);
        canvas.width = side;
        canvas.height = side;
        context.drawImage(image, Math.floor((width - side) / 2), Math.floor((height - side) / 2), side, side, 0, 0, side, side);
      }
      const mimeType = assets[0].mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
      await savePicture(canvas.toDataURL(mimeType, 0.92), operation, mimeType, t(operation === 'rotate' ? 'mediaManager.status.rotated' : 'mediaManager.status.cropped'));
    } catch {
      notify(t('mediaManager.status.pictureFailed'), 'error');
    }
  };
  const applyPictureEdit = async (dataUrl) => {
    setEditorSrc(null);
    try {
      await savePicture(dataUrl, 'edit', 'image/png', t('mediaManager.status.imageUpdated'));
    } catch {
      notify(t('mediaManager.status.pictureFailed'), 'error');
    }
  };
  const openMedia = () => {
    if (active.recordType === 'MediaURL') {
      const url = active.fields?.url?.value;
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    const blob = assetToBlob(assets[0]);
    if (!blob) {
      notify(t('mediaManager.status.noLocalAsset'));
      return;
    }
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const applyEntryImage = async (target, name) => {
    setBusy(true);
    try {
      await setMediaAsEntryImage(active, target);
      setRelations(await withTargets([active]));
      setSheet(null);
      notify(t('mediaManager.status.entryImageSet', { name }), 'success');
    } catch {
      failed();
    } finally {
      setBusy(false);
    }
  };

  // ---- Deleting ---------------------------------------------------------------------------
  const [deleteRequest, setDeleteRequest] = useState(null);
  const requestDelete = async (records) => {
    const deletable = records.filter((record) => !isRecordLocked(record));
    if (!deletable.length) {
      notify(t('mediaManager.status.unlockDelete'));
      return;
    }
    setDeleteRequest({ records: deletable, references: await withTargets(deletable) });
  };
  const confirmRemoval = async (how, fromId) => {
    setBusy(true);
    try {
      if (how === 'detach') {
        const count = await detachMediaFromTarget(deleteRequest.records, fromId);
        notify(t('mediaManager.status.detached', { count }), 'success');
      } else {
        const result = await deleteMediaEverywhere(deleteRequest.records);
        if (deleteRequest.records.some((record) => record.recordName === activeId)) setActiveId(null);
        notify(t('mediaManager.status.deleted', { count: result.deleted }), 'success');
      }
      setDeleteRequest(null);
      await reload();
    } catch {
      failed();
    } finally {
      setBusy(false);
    }
  };

  // ---- The page ------------------------------------------------------------------------------
  const setParams = (change) => {
    const next = new URLSearchParams(searchParams);
    change(next);
    setSearchParams(next);
  };
  const showAll = () => setParams((next) => ['targetId', 'subjectId', 'targetType'].forEach((name) => next.delete(name)));
  const subjectName = subject ? nameOf(subject) : '';
  const filterCount = (typeFilter === 'all' ? 0 : 1) + (scoped.scopeId ? 1 : 0);
  const resetFilters = () => {
    setTypeFilter('all');
    scoped.setScopeId('');
  };
  const showDetail = Boolean(active) && !(isMobile && selecting);
  const showGrid = !isMobile || !showDetail;

  if (!media) return <p className="p-10 text-sm text-muted-foreground">{t('common.loading')}</p>;

  const addAction = readOnly ? null : { label: t('mediaManager.actions.addMedia'), icon: Plus, onClick: () => setSheet('add') };
  const blank = !inSubject.length;
  const menu = (
    <ListActionsMenu
      title={t('mediaManager.title')}
      filename="media"
      rows={shown}
      columns={blank ? [] : columns}
      items={[
        !blank && { key: 'slideshow', label: t('mediaManager.actions.slideshow'), icon: Play, onSelect: playSlideshow },
        !blank && !selecting && { key: 'select', label: t('lists.selectMode'), icon: ListChecks, onSelect: () => setSelecting(true) },
        { key: 'viewOnly', label: t('mediaManager.actions.viewOnly'), icon: Eye, checked: readOnly, onSelect: () => setParams((next) => next.set('mode', readOnly ? 'editor' : 'gallery')) },
      ].filter(Boolean)}
      sections={readOnly ? [] : [{
        key: 'add',
        label: t('common.add'),
        items: [
          { key: 'link', label: t('mediaManager.actions.addUrl'), icon: Link2, onSelect: addLink },
          { key: 'camera', label: t('mediaManager.actions.camera'), icon: Camera, onSelect: capture.onStartCamera },
          { key: 'audio', label: t('mediaManager.actions.recordAudio'), icon: Mic, onSelect: capture.onStartAudioRecording },
          { key: 'video', label: t('mediaManager.actions.recordVideo'), icon: Video, onSelect: capture.onStartVideoRecording },
          { key: 'folder', label: t('mediaManager.actions.matchFolder'), icon: FolderSearch, onSelect: () => folderRef.current?.click() },
        ],
      }]}
    />
  );
  const filters = (
    <FiltersMenu showLabel={!isMobile} activeCount={filterCount} onReset={resetFilters}>
      <FilterSelect
        label={t('mediaManager.typeFilter')}
        value={typeFilter}
        onChange={setTypeFilter}
        options={['all', ...MEDIA_RECORD_TYPES].map((type) => ({ value: type, label: t(`mediaManager.types.${type}`) }))}
      />
      <ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} />
      <SortField value={sortProfile.sortKey} onChange={(sortBy) => updateGallery({ sortBy })} options={sortOptions.map((option) => ({ value: option.key, label: option.label }))} />
      <FilterSelect
        label={t('lists.groupBy')}
        value={gallery.groupBy}
        onChange={(groupBy) => updateGallery({ groupBy })}
        options={[['none', 'groupNone'], ['type', 'groupType'], ['year', 'groupYear'], ['decade', 'groupDecade']].map(([value, key]) => ({ value, label: t(`mediaManager.grouping.${key}`) }))}
      />
      <FilterField label={t('mediaManager.grouping.thumbnailSize')}>
        <SegmentedButtons
          className="h-10"
          value={gallery.thumbnailSize}
          onChange={(thumbnailSize) => updateGallery({ thumbnailSize })}
          ariaLabel={t('mediaManager.grouping.thumbnailSize')}
          options={[['small', 'sizeSmall'], ['medium', 'sizeMedium'], ['large', 'sizeLarge']].map(([value, key]) => ({ value, label: t(`mediaManager.grouping.${key}`) }))}
        />
      </FilterField>
      <ColumnField columns={columns} isVisible={columnVisibility.isVisible} onToggle={columnVisibility.toggle} onReset={columnVisibility.resetToDefaults} label={t('lists.rowDetails')} />
    </FiltersMenu>
  );

  return (
    <div className="flex h-full flex-col">
      <input ref={folderRef} type="file" multiple webkitdirectory="" className="hidden" aria-label={t('mediaManager.actions.matchFolder')} onChange={(event) => { matchFolder(event.target.files); event.target.value = ''; }} />
      <input ref={replaceRef} type="file" accept="image/*,application/pdf,audio/*,video/*" className="hidden" aria-label={t('mediaManager.actions.replaceFile')} onChange={(event) => replaceFile(event.target.files)} />

      {showGrid ? (
        <ListHeader
          title={t('mediaManager.title')}
          summary={blank ? null : listSummary(t, shown.length, inSubject.length, localization)}
          search={blank ? null : <ListSearch value={query} onChange={setQuery} label={t('mediaManager.search')} />}
          filters={blank ? null : filters}
          menu={menu}
          primaryAction={blank ? null : addAction}
        />
      ) : null}
      {showGrid && targetId ? (
        <div className="flex flex-wrap items-center gap-2 px-4 pb-2 md:px-6">
          <p className="min-w-0 truncate text-sm">{t('mediaManager.ofSubject', { name: subjectName })}</p>
          <Button size="md" variant="ghost" onClick={showAll}><X size={16} aria-hidden="true" />{t('mediaManager.showAll')}</Button>
        </div>
      ) : null}
      {showGrid && showSelectionBar ? (
        <div className="px-4 pb-2 md:px-6">
          <BulkActionBar count={selection.count} onClear={selection.clear} onDone={selecting ? stopSelecting : null}>
            {selection.allSelected ? null : <Button variant="ghost" onClick={selection.selectAll}>{t('lists.selectAll')}</Button>}
            {readOnly ? null : (
              <BulkLabelMenu
                selectedIds={selection.selectedIds}
                recordType={(id) => all.find((record) => record.recordName === id)?.recordType || 'MediaPicture'}
                onAssigned={selection.clear}
              />
            )}
            {/* On a phone these three would make the bar four rows tall. */}
            {isMobile ? (
              <OverflowMenu
                sections={[{
                  key: 'selected',
                  items: selectionActions.map(({ key, label, icon, run }) => ({ key, label, icon, onSelect: run })),
                }]}
              />
            ) : selectionActions.map(({ key, label, icon: Icon, run }) => (
              <Button key={key} variant="ghost" onClick={run}><Icon size={15} aria-hidden="true" />{label}</Button>
            ))}
            {readOnly ? null : <Button variant="destructiveOutline" onClick={() => requestDelete(selectedRecords)}>{t('common.delete')}</Button>}
          </BulkActionBar>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        {showGrid ? (
          <div className="min-w-0 flex-1 overflow-auto px-4 pb-6 pt-1 md:px-6">
            {blank ? (
              <EmptyState
                icon={Images}
                title={targetId ? t('mediaManager.empty.related', { name: subjectName }) : t('mediaManager.empty.treeTitle')}
                description={targetId ? null : t('mediaManager.empty.treeBody')}
                action={addAction}
                secondaryAction={targetId ? { label: t('mediaManager.showAll'), onClick: showAll } : null}
              />
            ) : !shown.length ? (
              <EmptyState
                icon={Images}
                title={t('lists.noMatchesTitle')}
                description={t('lists.noMatchesHint')}
                action={{ label: t('lists.clearFilters'), onClick: () => { setQuery(''); resetFilters(); } }}
              />
            ) : groups.map((group) => (
              <section key={group.key} className="mb-6 last:mb-0" aria-label={group.kind === 'none' ? t('mediaManager.title') : groupLabel(group)}>
                {group.kind === 'none' ? null : (
                  <h2 className="mb-2 flex items-baseline gap-2 text-sm font-semibold">
                    {groupLabel(group)}
                    <span className="text-xs font-normal text-muted-foreground tabular-nums">{formatInteger(group.records.length, localization)}</span>
                  </h2>
                )}
                <ul className={cn('grid content-start gap-3', TILE_GRID[gallery.thumbnailSize])}>
                  {group.records.map((record) => (
                    <MediaTile
                      key={record.recordName}
                      record={record}
                      details={tileColumns.map((column) => (column.show || column.exportValue)(record)).filter(Boolean)}
                      active={record.recordName === activeId}
                      selected={selection.isSelected(record.recordName)}
                      showCheck={showSelectionBar}
                      selecting={selecting}
                      onOpen={() => setActiveId(record.recordName)}
                      onToggle={isMobile && !selecting ? null : (options) => selection.toggle(record.recordName, options)}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : null}

        {showDetail ? (
          <aside aria-label={mediaTitle(active)} className={cn('flex flex-col overflow-hidden', isMobile ? 'w-full' : 'w-[min(26rem,42vw)] shrink-0 border-s border-border')}>
            {isMobile ? (
              <div className="shrink-0 px-2 pt-1">
                <Button variant="ghost" size="md" onClick={() => setActiveId(null)} className="px-2 text-interactive">
                  <ArrowLeft size={18} aria-hidden="true" className="rtl:rotate-180" />{t('mediaManager.title')}
                </Button>
              </div>
            ) : null}
            <div className="min-h-0 flex-1 overflow-auto">
              {readOnly ? (
                <GalleryDetail record={active} assets={assets} relations={relations} />
              ) : (
                <MediaDetail
                  record={active}
                  assets={assets}
                  relations={relations}
                  values={values}
                  onChange={(patch) => setValues((current) => ({ ...current, ...patch }))}
                  status={status}
                  dirty={dirty}
                  saving={saving}
                  onSave={onSave}
                  onToggleLock={onToggleLock}
                  onDelete={() => requestDelete([active])}
                  onOpen={openMedia}
                  onReplaceFile={() => replaceRef.current?.click()}
                  onEntryImage={() => setSheet('entryImage')}
                  onRotate={() => quickEdit('rotate')}
                  onCropSquare={() => quickEdit('crop-square')}
                  onEditPicture={() => setEditorSrc(mediaAssetSrc(assets[0]))}
                />
              )}
            </div>
          </aside>
        ) : null}
      </div>

      {capture.captureMode ? (
        <CaptureSheet
          mode={capture.captureMode}
          recording={capture.recording}
          videoRef={capture.videoRef}
          onCapturePhoto={capture.onCapturePhoto}
          onStop={capture.onStopRecording}
          onCancel={capture.onCancelCapture}
        />
      ) : null}
      {editorSrc ? <ImageEditingSheet src={editorSrc} title={t('mediaManager.imageEditorTitle')} onCancel={() => setEditorSrc(null)} onApply={applyPictureEdit} /> : null}
      {sheet === 'add' ? <AddMediaSheet initialTarget={subject} busy={busy} onCancel={() => setSheet(null)} onAdd={addFiles} /> : null}
      {sheet === 'entryImage' && active ? (
        <EntryImageSheet
          attachedTargets={relations.map(({ target }) => target).filter(Boolean)}
          busy={busy}
          onCancel={() => setSheet(null)}
          onApply={applyEntryImage}
        />
      ) : null}
      {deleteRequest ? (
        <DeleteMediaSheet
          mediaRecords={deleteRequest.records}
          references={deleteRequest.references}
          initialTargetId={targetId}
          busy={busy}
          onCancel={() => setDeleteRequest(null)}
          onConfirm={confirmRemoval}
        />
      ) : null}
    </div>
  );
}
