/** One media record to edit: its file, title, description and what uses it. */
import React from 'react';
import { Crop, ExternalLink, FileUp, ImagePlus, RotateCw, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { mediaTitle } from '../../lib/mediaManagement.js';
import { recordTypeName } from '../../lib/recordText.js';
import { isRecordLocked } from '../../lib/recordLock.js';
import { RecordDates } from '../editors/RecordExtras.jsx';
import { PaneCard, PaneField, RecordPane } from '../editors/RecordPane.jsx';
import { Input, Textarea } from '../ui/Input.jsx';
import { MediaPreview } from './MediaPreview.jsx';
import { MediaUsedIn } from './MediaUsedIn.jsx';

export function MediaDetail({
  record, assets, relations, values, onChange, status, dirty, saving,
  onSave, onToggleLock, onDelete, onOpen, onReplaceFile, onEntryImage, onRotate, onCropSquare, onEditPicture,
}) {
  const { t } = useTranslation();
  const locked = isRecordLocked(record);
  const isPicture = record.recordType === 'MediaPicture';
  const stored = Boolean(assets[0]?.dataBase64);
  return (
    <RecordPane
      title={mediaTitle(record)}
      status={status}
      dirty={dirty}
      saving={saving}
      onSave={onSave}
      record={record}
      onToggleLock={onToggleLock}
      onDelete={onDelete}
      menuItems={[
        (stored || record.recordType === 'MediaURL') && { label: t('mediaManager.actions.open'), icon: ExternalLink, onClick: onOpen },
        isPicture && { label: t('mediaManager.actions.entryImage'), icon: ImagePlus, onClick: onEntryImage },
        isPicture && stored && { label: t('mediaManager.actions.editPicture'), icon: SlidersHorizontal, onClick: onEditPicture, disabled: locked },
        isPicture && stored && { label: t('mediaManager.actions.rotateRight'), icon: RotateCw, onClick: onRotate, disabled: locked },
        isPicture && stored && { label: t('mediaManager.actions.cropSquare'), icon: Crop, onClick: onCropSquare, disabled: locked },
        record.recordType !== 'MediaURL' && { label: t('mediaManager.actions.replaceFile'), icon: FileUp, onClick: onReplaceFile, disabled: locked },
      ].filter(Boolean)}
    >
      <PaneCard><MediaPreview record={record} assets={assets} /></PaneCard>
      <PaneCard>
        <fieldset disabled={locked} className="contents">
          <PaneField label={t('mediaManager.fields.caption')}>
            <Input dir="auto" value={values.caption ?? ''} onChange={(event) => onChange({ caption: event.target.value })} />
          </PaneField>
          {record.recordType === 'MediaURL' ? (
            <PaneField label={t('mediaManager.fields.url')}>
              <Input type="url" dir="ltr" value={values.url ?? ''} onChange={(event) => onChange({ url: event.target.value })} />
            </PaneField>
          ) : null}
          <PaneField label={t('mediaManager.fields.description')}>
            <Textarea dir="auto" rows={5} value={values.description ?? ''} onChange={(event) => onChange({ description: event.target.value })} />
          </PaneField>
        </fieldset>
        {values.filename ? (
          <div>
            <p className="mb-1 text-xs text-muted-foreground">{t('mediaManager.fields.filename')}</p>
            <p className="break-all text-sm"><bdi>{values.filename}</bdi></p>
          </div>
        ) : null}
      </PaneCard>
      <MediaUsedIn relations={relations} />
      <RecordDates record={record} />
    </RecordPane>
  );
}
