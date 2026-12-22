/** One media record to look at, not to change (the view-only gallery). */
import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { mediaTitle } from '../../lib/mediaManagement.js';
import { recordTypeName } from '../../lib/recordText.js';
import { PaneCard, RecordPane } from '../editors/RecordPane.jsx';
import { MediaPreview } from './MediaPreview.jsx';
import { MediaUsedIn } from './MediaUsedIn.jsx';

export function GalleryDetail({ record, assets, relations, menuItems }) {
  const { t } = useTranslation();
  const description = record.fields?.description?.value || record.fields?.userDescription?.value || '';
  return (
    <RecordPane title={mediaTitle(record)} meta={recordTypeName(t, record.recordType)} menuItems={menuItems}>
      <PaneCard><MediaPreview record={record} assets={assets} readOnly /></PaneCard>
      {description ? (
        <PaneCard title={t('mediaManager.fields.description')}>
          <p dir="auto" className="whitespace-pre-wrap text-sm">{description}</p>
        </PaneCard>
      ) : null}
      <MediaUsedIn relations={relations} />
    </RecordPane>
  );
}
