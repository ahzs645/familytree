/**
 * What a story or a to-do is about: the records it is linked to, and a way to
 * link another.
 */
import React, { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useRecords } from '../../lib/data/useRecords.js';
import { compareStrings } from '../../lib/i18n.js';
import { hasRealName } from '../../lib/personDisplayName.js';
import { recordTitle, recordTypeName } from '../../lib/recordText.js';
import { lifeSpanLabel, personSummary } from '../../models/index.js';
import { readRef } from '../../lib/schema.js';
import { Button } from '../ui/Button.jsx';
import { Select } from '../ui/Select.jsx';
import { RecordPickerSheet } from './RecordPicker.jsx';
import { PaneRow } from './RecordPane.jsx';

/** { value, label, meta } for each record, in reading order. */
export function useRecordOptions(records) {
  const { t } = useTranslation();
  const { records: people } = useRecords('Person');
  return useMemo(() => {
    const byId = new Map(people.map((person) => [person.recordName, person]));
    return records
      .map((record) => {
        const typeName = recordTypeName(t, record.recordType);
        const owner = byId.get(readRef(record.fields?.person));
        const label = recordTitle(record, { people: byId, t });
        const summary = record.recordType === 'Person' ? personSummary(record) : null;
        const named = summary ? hasRealName(summary) : Boolean(label);
        const meta = summary ? lifeSpanLabel(summary) : owner ? recordTitle(owner, { t }) : '';
        return { value: record.recordName, label: label || typeName, meta, record, named };
      })
      // Records without a name are the ones nobody is looking for.
      .sort((a, b) => Number(b.named) - Number(a.named) || compareStrings(a.label, b.label));
  }, [people, records, t]);
}

/**
 *   relations   the link records, each with `target` and `targetType`
 *   types       record types that can be linked, in menu order
 *   recordsByType   { [type]: records }
 */
export function RelatedEntries({ relations, types, recordsByType, onAdd, onRemove, disabled = false }) {
  const { t } = useTranslation();
  const [type, setType] = useState(types[0]);
  const [picking, setPicking] = useState(false);
  const linkedRecords = useMemo(() => relations.map((relation) => {
    const id = readRef(relation.fields?.target);
    const targetType = relation.fields?.targetType?.value || '';
    return (recordsByType[targetType] || []).find((record) => record.recordName === id);
  }), [recordsByType, relations]);
  const linked = useRecordOptions(useMemo(() => linkedRecords.filter(Boolean), [linkedRecords]));
  const linkedById = new Map(linked.map((option) => [option.value, option]));
  const options = useRecordOptions(recordsByType[type] || []);
  const available = options.filter((option) => !linkedById.has(option.value));

  return (
    <>
      {relations.length ? (
        <ul className="-my-1.5 flex flex-col">
          {relations.map((relation) => {
            const option = linkedById.get(readRef(relation.fields?.target));
            const name = option?.label || t('related.missingRecord');
            return (
              <PaneRow
                key={relation.recordName}
                title={name}
                meta={[recordTypeName(t, relation.fields?.targetType?.value), option?.meta].filter(Boolean)}
                actions={(
                  <Button size="icon" variant="ghost" className="h-10 w-10 shrink-0" disabled={disabled} onClick={() => onRemove(relation)} aria-label={t('related.unlinkNamed', { name })} title={t('common.remove')}>
                    <X size={16} aria-hidden="true" />
                  </Button>
                )}
              />
            );
          })}
        </ul>
      ) : <p className="text-sm text-muted-foreground">{t('related.noneLinked')}</p>}
      <div className="flex flex-wrap gap-2">
        <Select
          value={type}
          onChange={setType}
          disabled={disabled}
          ariaLabel={t('related.linkType')}
          className="w-44"
          options={types.map((value) => ({ value, label: recordTypeName(t, value) }))}
        />
        <Button size="md" disabled={disabled || !available.length} onClick={() => setPicking(true)}>
          <Plus size={16} aria-hidden="true" />{t('related.link')}
        </Button>
      </div>
      {picking ? (
        <RecordPickerSheet
          title={recordTypeName(t, type)}
          options={available}
          onPick={(id) => onAdd(available.find((option) => option.value === id).record)}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </>
  );
}
