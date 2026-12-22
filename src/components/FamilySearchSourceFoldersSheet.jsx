/** Folders and tags for sources, as FamilySearch arranges them. Kept in this tree only. */
import React, { useEffect, useRef, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import {
  deleteFamilySearchSourceFolder,
  listFamilySearchSourceFolders,
  listFamilySearchSourceReferences,
  setFamilySearchSourceReferenceTags,
  upsertFamilySearchSourceFolder,
} from '../lib/familySearchSourceFolders.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { sourceSummary } from '../models/index.js';
import { useModal } from '../contexts/ModalContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { compareStrings, formatInteger } from '../lib/i18n.js';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { Button } from './ui/Button.jsx';
import { Input } from './ui/Input.jsx';
import { Select } from './ui/Select.jsx';
import { Sheet } from './ui/Sheet.jsx';
import { generateId } from '../lib/ids.js';

function uuid() { return generateId('fs-folder'); }

export function FamilySearchSourceFoldersSheet({ onClose }) {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const dialogRef = useRef(null);
  useSheetBehavior(dialogRef, onClose);
  const [folders, setFolders] = useState([]);
  const [refs, setRefs] = useState([]);
  const [sources, setSources] = useState([]);
  const [newFolderName, setNewFolderName] = useState('');
  const [busy, setBusy] = useState(false);

  const listSeparator = localization.locale.startsWith('ar') ? '، ' : ', ';

  const reload = async () => {
    const [foldersList, refList, sourcesQuery] = await Promise.all([
      listFamilySearchSourceFolders(),
      listFamilySearchSourceReferences(),
      getAppDataClient().records.query('Source', { limit: 100000 }),
    ]);
    setFolders(foldersList);
    setRefs(refList);
    setSources(sourcesQuery.records.map((record) => ({
      recordName: record.recordName,
      label: sourceSummary(record)?.title || t('familySearch.untitled'),
    })).sort((a, b) => compareStrings(a.label, b.label, localization)));
  };

  useEffect(() => { reload(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onAddFolder = async (event) => {
    event.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    setBusy(true);
    try {
      await upsertFamilySearchSourceFolder({ id: uuid(), name });
      setNewFolderName('');
      await reload();
    } finally {
      setBusy(false);
    }
  };

  const onRenameFolder = async (folder) => {
    const name = await modal.prompt(t('familySearch.folders.name'), folder.name, { title: t('familySearch.folders.rename') });
    if (!name || name === folder.name) return;
    await upsertFamilySearchSourceFolder({ ...folder, name });
    await reload();
  };

  const onDeleteFolder = async (folder) => {
    if (!(await modal.confirm(t('familySearch.folders.deleteQuestion', { name: folder.name }), { title: t('familySearch.folders.delete'), okLabel: t('common.delete'), destructive: true }))) return;
    await deleteFamilySearchSourceFolder(folder.id);
    await reload();
  };

  const onMoveRef = async (sourceRecordName, folderId) => {
    const existing = refs.find((ref) => ref.sourceRecordName === sourceRecordName);
    await setFamilySearchSourceReferenceTags(sourceRecordName, {
      folderId: folderId || null,
      tags: existing?.tags || [],
    });
    await reload();
  };

  const onEditTags = async (sourceRecordName) => {
    const existing = refs.find((ref) => ref.sourceRecordName === sourceRecordName);
    const input = await modal.prompt(t('familySearch.folders.tagsHint'), (existing?.tags || []).join(listSeparator), { title: t('familySearch.folders.tags') });
    if (input === null) return;
    const tags = input.split(/[,،]/).map((tag) => tag.trim()).filter(Boolean);
    await setFamilySearchSourceReferenceTags(sourceRecordName, {
      folderId: existing?.folderId || null,
      tags,
    });
    await reload();
  };

  const refByRecord = new Map(refs.map((ref) => [ref.sourceRecordName, ref]));

  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('familySearch.menu.folders')}
      ariaLabel={t('familySearch.menu.folders')}
      scroll="card"
      bodyClassName="space-y-5 p-4"
      footer={<Button size="md" onClick={onClose}>{t('common.close')}</Button>}
    >
      <p className="text-sm text-muted-foreground">{t('familySearch.folders.intro')}</p>
      <section>
        <h3 className="text-sm font-semibold">{t('familySearch.folders.folders')}</h3>
        <form onSubmit={onAddFolder} className="mt-2 flex gap-2">
          <Input dir="auto" value={newFolderName} onChange={(event) => setNewFolderName(event.target.value)} placeholder={t('familySearch.folders.newName')} aria-label={t('familySearch.folders.newName')} className="min-w-0 flex-1" />
          <Button type="submit" size="md" disabled={busy || !newFolderName.trim()}>{t('common.add')}</Button>
        </form>
        <ul className="mt-1 divide-y divide-border">
          {folders.map((folder) => {
            const total = refs.filter((ref) => ref.folderId === folder.id).length;
            return (
              <li key={folder.id} className="flex items-center gap-1 py-1.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium"><bdi>{folder.name}</bdi></span>
                  <span className="block text-xs text-muted-foreground">{t('familySearch.folders.count', { count: total, formatted: formatInteger(total, localization) })}</span>
                </span>
                <Button size="icon" variant="ghost" aria-label={t('familySearch.folders.rename')} title={t('familySearch.folders.rename')} onClick={() => onRenameFolder(folder)}><Pencil size={16} aria-hidden="true" /></Button>
                <Button size="icon" variant="ghost" aria-label={t('familySearch.folders.delete')} title={t('familySearch.folders.delete')} onClick={() => onDeleteFolder(folder)}><Trash2 size={16} aria-hidden="true" /></Button>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <h3 className="text-sm font-semibold">{t('familySearch.folders.sources')}</h3>
        {sources.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">{t('familySearch.folders.noSources')}</p> : null}
        <ul className="divide-y divide-border">
          {sources.map((source) => {
            const ref = refByRecord.get(source.recordName);
            return (
              <li key={source.recordName} className="space-y-2 py-3">
                <div className="text-sm"><bdi>{source.label}</bdi></div>
                {ref?.tags?.length ? <div className="text-xs text-muted-foreground"><bdi>{ref.tags.join(listSeparator)}</bdi></div> : null}
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <Select
                      value={ref?.folderId || ''}
                      onChange={(folderId) => onMoveRef(source.recordName, folderId)}
                      ariaLabel={t('familySearch.folders.folderOf', { name: source.label })}
                      options={[{ value: '', label: t('familySearch.folders.none') }, ...folders.map((folder) => ({ value: folder.id, label: folder.name }))]}
                    />
                  </div>
                  <Button size="md" onClick={() => onEditTags(source.recordName)}>{t('familySearch.folders.tags')}</Button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </Sheet>
  );
}

export default FamilySearchSourceFoldersSheet;
