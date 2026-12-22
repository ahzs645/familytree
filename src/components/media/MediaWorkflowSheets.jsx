import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useRecords } from '../../lib/data/useRecords.js';
import { formatList } from '../../lib/i18n.js';
import { mediaTitle } from '../../lib/mediaManagement.js';
import { readRef } from '../../lib/schema.js';
import { cn } from '../../lib/utils.js';
import { PaneField } from '../editors/RecordPane.jsx';
import { RecordPicker } from '../editors/RecordPicker.jsx';
import { useRecordOptions } from '../editors/RelatedEntries.jsx';
import { useSheetBehavior } from '../editors/useSheetBehavior.js';
import { Button } from '../ui/Button.jsx';
import { Select } from '../ui/Select.jsx';
import { Sheet } from '../ui/Sheet.jsx';

const TARGET_GROUPS = ['Person', 'Family', 'Event', 'Source', 'Place'];
const ENTRY_IMAGE_GROUPS = ['Person', 'Family', 'Source', 'Place'];

const groupOf = (type) => (type === 'PersonEvent' || type === 'FamilyEvent' ? 'Event' : type);

/** Choosing one record of the tree: its kind, then the record. */
function useTargetPicker(groups, initialTarget) {
  const initialGroup = groupOf(initialTarget?.recordType);
  const [group, setGroup] = useState(groups.includes(initialGroup) ? initialGroup : groups[0]);
  const [targetId, setTargetId] = useState(groups.includes(initialGroup) ? initialTarget?.recordName || '' : '');
  const main = useRecords(group === 'Event' ? 'PersonEvent' : group);
  const familyEvents = useRecords('FamilyEvent');
  const records = useMemo(
    () => (group === 'Event' ? [...main.records, ...familyEvents.records] : main.records),
    [familyEvents.records, group, main.records],
  );
  const options = useRecordOptions(records);
  const target = records.find((record) => record.recordName === targetId) || null;
  return {
    group,
    setGroup: (next) => { setGroup(next); setTargetId(''); },
    targetId,
    setTargetId,
    options,
    target,
    name: options.find((option) => option.value === targetId)?.label || '',
  };
}

function TargetFields({ groups, picker, label, attachedIds = null }) {
  const { t } = useTranslation();
  const options = useMemo(() => {
    if (!attachedIds?.size) return picker.options;
    const linked = picker.options
      .filter((option) => attachedIds.has(option.value))
      .map((option) => ({ ...option, meta: formatList([option.meta, t('mediaManager.entryImage.attached')].filter(Boolean)) }));
    return [...linked, ...picker.options.filter((option) => !attachedIds.has(option.value))];
  }, [attachedIds, picker.options, t]);
  return (
    <div className="grid gap-3 wide:grid-cols-[10rem_minmax(0,1fr)]">
      <PaneField label={t('mediaManager.add.containerType')}>
        <Select
          value={picker.group}
          onChange={picker.setGroup}
          options={groups.map((group) => ({ value: group, label: t(`mediaManager.targets.${group.toLowerCase()}`) }))}
        />
      </PaneField>
      <PaneField label={label}>
        <RecordPicker
          value={picker.targetId}
          onChange={picker.setTargetId}
          options={options}
          title={label}
          placeholder={t('mediaManager.add.chooseContainer')}
        />
      </PaneField>
    </div>
  );
}

export function AddMediaSheet({ initialTarget, onAdd, onCancel, busy = false }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const picker = useTargetPicker(TARGET_GROUPS, initialTarget);
  const [files, setFiles] = useState([]);
  const [over, setOver] = useState(false);
  useSheetBehavior(dialogRef, onCancel);

  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('mediaManager.add.title')}
      subtitle={t('mediaManager.add.subtitle')}
      ariaLabel={t('mediaManager.add.title')}
      footer={(
        <>
          <Button size="md" onClick={onCancel} disabled={busy}>{t('common.cancel')}</Button>
          <Button size="md" variant="primary" onClick={() => onAdd(files, picker.target, picker.name)} disabled={busy || !picker.target || !files.length}>
            {busy ? t('mediaManager.add.adding') : files.length ? t('mediaManager.add.addButton', { count: files.length }) : t('common.add')}
          </Button>
        </>
      )}
    >
      <TargetFields groups={TARGET_GROUPS} picker={picker} label={t('mediaManager.add.container')} />
      <label
        onDragOver={(event) => { event.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          if (event.dataTransfer.files?.length) setFiles([...event.dataTransfer.files]);
        }}
        className={cn('flex cursor-pointer flex-col items-center rounded-xl p-6 text-center focus-within:ring-2 focus-within:ring-ring', over ? 'bg-selected' : 'bg-secondary hover:bg-accent')}
      >
        <Upload size={22} aria-hidden="true" className="mb-2 text-muted-foreground" />
        <span className="text-sm font-medium">{t('mediaManager.add.dropMessage')}</span>
        <span className="mt-1 text-xs text-muted-foreground">{files.length ? t('mediaManager.add.filesChosen', { count: files.length }) : t('mediaManager.add.fileTypes')}</span>
        <input
          type="file"
          multiple
          accept="image/*,application/pdf,audio/*,video/*"
          className="sr-only"
          onChange={(event) => setFiles([...event.target.files])}
        />
      </label>
    </Sheet>
  );
}

export function EntryImageSheet({ attachedTargets = [], onApply, onCancel, busy = false }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const picker = useTargetPicker(ENTRY_IMAGE_GROUPS, attachedTargets.find((record) => ENTRY_IMAGE_GROUPS.includes(record?.recordType)));
  const attachedIds = useMemo(() => new Set(attachedTargets.map((record) => record?.recordName)), [attachedTargets]);
  useSheetBehavior(dialogRef, onCancel);

  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('mediaManager.entryImage.title')}
      subtitle={t('mediaManager.entryImage.subtitle')}
      ariaLabel={t('mediaManager.entryImage.title')}
      footer={(
        <>
          <Button size="md" onClick={onCancel} disabled={busy}>{t('common.cancel')}</Button>
          <Button size="md" variant="primary" onClick={() => onApply(picker.target, picker.name)} disabled={busy || !picker.target}>
            {busy ? t('mediaManager.entryImage.applying') : t('mediaManager.entryImage.apply')}
          </Button>
        </>
      )}
    >
      <TargetFields groups={ENTRY_IMAGE_GROUPS} picker={picker} label={t('mediaManager.entryImage.target')} attachedIds={attachedIds} />
      <p className="text-xs text-muted-foreground">{t('mediaManager.entryImage.attachHint')}</p>
    </Sheet>
  );
}

export function DeleteMediaSheet({ mediaRecords, references = [], initialTargetId = '', onConfirm, onCancel, busy = false }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const targets = useMemo(() => {
    const byId = new Map();
    for (const { rel, target } of references) {
      const id = target?.recordName || readRef(rel?.fields?.target);
      if (id) byId.set(id, target || { recordName: id, recordType: rel?.fields?.targetType?.value, fields: {} });
    }
    return [...byId.values()];
  }, [references]);
  const options = useRecordOptions(targets);
  const [mode, setMode] = useState(targets.length ? 'detach' : 'delete');
  const [targetId, setTargetId] = useState(targets.some((target) => target.recordName === initialTargetId) ? initialTargetId : '');
  useSheetBehavior(dialogRef, onCancel);
  useEffect(() => {
    if (!targetId && options.length) setTargetId(options[0].value);
  }, [options, targetId]);

  const choice = (value, label, hint, destructive = false) => (
    <label className={cn('flex cursor-pointer items-start gap-3 rounded-lg p-3', mode === value ? 'bg-selected' : 'bg-secondary hover:bg-accent')}>
      <input type="radio" name="media-delete-mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="mt-0.5" />
      <span>
        <span className={cn('block text-sm font-medium', destructive && 'text-destructive-text')}>{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );

  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('mediaManager.delete.title')}
      subtitle={[
        mediaRecords.length === 1 ? mediaTitle(mediaRecords[0]) : t('mediaManager.itemCount', { count: mediaRecords.length }),
        t('mediaManager.delete.linkCount', { count: targets.length }),
      ].join(' · ')}
      ariaLabel={t('mediaManager.delete.title')}
      footer={(
        <>
          <Button size="md" onClick={onCancel} disabled={busy}>{t('common.cancel')}</Button>
          <Button size="md" variant={mode === 'delete' ? 'destructive' : 'primary'} onClick={() => onConfirm(mode, targetId)} disabled={busy || (mode === 'detach' && !targetId)}>
            {busy ? t('mediaManager.delete.working') : mode === 'detach' ? t('mediaManager.delete.detachButton') : t('mediaManager.delete.deleteButton')}
          </Button>
        </>
      )}
    >
      <fieldset className="space-y-2">
        <legend className="sr-only">{t('mediaManager.delete.choice')}</legend>
        {targets.length ? choice('detach', t('mediaManager.delete.detach'), t('mediaManager.delete.detachHint')) : null}
        {choice('delete', t('mediaManager.delete.everywhere'), t('mediaManager.delete.everywhereHint'), true)}
      </fieldset>
      {mode === 'detach' ? (
        <PaneField label={t('mediaManager.delete.fromRecord')}>
          <Select value={targetId} onChange={setTargetId} options={options.map((option) => ({ value: option.value, label: option.label }))} />
        </PaneField>
      ) : null}
    </Sheet>
  );
}
