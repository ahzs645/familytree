import React, { useMemo } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { LABELS } from '../../lib/catalogs.js';
import { contextualActions } from '../../lib/contextualActions.js';
import { useRecords } from '../../lib/data/useRecords.js';
import { formatDateTime } from '../../lib/i18n.js';
import { resolveLabelDefinitions } from '../../lib/labels.js';
import { PaneCard } from './RecordPane.jsx';

/** The three built-in labels as tick boxes. `values` is { [labelId]: boolean }. */
export function LabelsCard({ values, onChange }) {
  const { t } = useTranslation();
  const { records } = useRecords('Label');
  const labels = useMemo(() => resolveLabelDefinitions(records), [records]);
  // A label the user renamed keeps their name; one still under its built-in
  // English name is shown in the interface language.
  const text = (def) => (LABELS.some((builtIn) => builtIn.label === def.label) ? t(`labels.${def.id}`, { defaultValue: def.label }) : def.label);
  return (
    <PaneCard title={t('editor.person.labels')}>
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        {labels.map((def) => (
          <label key={def.id} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={!!values?.[def.id]} onChange={(event) => onChange(def.id, event.target.checked)} />
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: def.color }} aria-hidden="true" />
            {text(def)}
          </label>
        ))}
      </div>
    </PaneCard>
  );
}

/** When the record was last changed and created, as one quiet line. */
export function RecordDates({ record }) {
  const { t } = useTranslation();
  const changed = formatDateTime(record?.fields?.mft_changeDate?.value || record?.modified?.timestamp);
  const created = formatDateTime(record?.fields?.mft_creationDate?.value || record?.created?.timestamp);
  const parts = [
    changed && t('editor.changedOn', { date: changed }),
    created && t('editor.createdOn', { date: created }),
  ].filter(Boolean);
  return parts.length ? <p className="px-4 text-xs text-muted-foreground">{parts.join(' · ')}</p> : null;
}

/** Where to look for duplicates of one record, or undefined. */
export function duplicatesHref(recordType, recordId) {
  return contextualActions({ recordType, recordId })
    .flatMap((group) => group.actions)
    .find((action) => action.id === 'duplicates')?.href;
}
