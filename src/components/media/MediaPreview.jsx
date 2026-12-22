/** One media record's file, shown in place: picture, PDF, sound, film or link. */
import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { mediaAssetSrc } from '../../lib/mediaPresentation.js';
import { mediaTitle } from '../../lib/mediaManagement.js';

export function MediaPreview({ record, assets, readOnly = false }) {
  const { t } = useTranslation();
  const asset = assets[0];
  const link = record.recordType === 'MediaURL' && record.fields?.url?.value;
  if (link) {
    return (
      <a href={link} target="_blank" rel="noreferrer" dir="ltr" className="break-all text-sm text-interactive hover:underline">
        {link}
      </a>
    );
  }
  const src = mediaAssetSrc(asset);
  if (!src) {
    return <p className="text-sm text-muted-foreground">{t(readOnly ? 'mediaManager.previewMissingReadOnly' : 'mediaManager.previewMissing')}</p>;
  }
  const title = mediaTitle(record);
  switch (record.recordType) {
    case 'MediaPicture':
      return <img src={src} alt={title} className="mx-auto max-h-[60vh] max-w-full rounded-lg" />;
    case 'MediaPDF':
      return <iframe title={title} src={src} className="h-96 w-full rounded-lg bg-white" />;
    case 'MediaAudio':
      return <audio controls src={src} aria-label={title} className="w-full" />;
    case 'MediaVideo':
      return <video controls src={src} aria-label={title} className="w-full rounded-lg" />;
    default:
      return <p className="text-sm text-muted-foreground"><bdi>{asset.filename || title}</bdi></p>;
  }
}
