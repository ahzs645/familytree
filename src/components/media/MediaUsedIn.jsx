import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useRecords } from '../../lib/data/useRecords.js';
import { recordTitle, recordTypeName } from '../../lib/recordText.js';
import { PaneCard, PaneRow, PaneRows } from '../editors/RecordPane.jsx';

/** The page that shows a record, or undefined when it has none of its own. */
export function recordRoute(record) {
  const id = encodeURIComponent(record?.recordName || '');
  switch (record?.recordType) {
    case 'Person': return `/person/${id}`;
    case 'Family': return `/family/${id}`;
    case 'Place': return `/places?placeId=${id}`;
    case 'Source': return `/sources?sourceId=${id}`;
    case 'PersonEvent':
    case 'FamilyEvent': return `/events?eventId=${id}`;
    default: return undefined;
  }
}

/** The people, families, places… one media record belongs to. */
export function MediaUsedIn({ relations }) {
  const { t } = useTranslation();
  const { records } = useRecords('Person');
  const people = React.useMemo(() => new Map(records.map((person) => [person.recordName, person])), [records]);
  return (
    <PaneCard title={t('mediaManager.fields.usedIn')}>
      <PaneRows
        items={relations}
        empty={t('mediaManager.empty.relatedEntries')}
        renderItem={({ rel, target }) => (
          <PaneRow
            key={rel.recordName}
            to={recordRoute(target)}
            title={recordTitle(target, { people, t }) || t('related.missingRecord')}
            meta={[recordTypeName(t, target?.recordType || rel.fields?.targetType?.value)]}
          />
        )}
      />
    </PaneCard>
  );
}
