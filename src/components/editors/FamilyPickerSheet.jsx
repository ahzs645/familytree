/** Choosing a family by its partners. */
import React, { useMemo } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { compareStrings } from '../../lib/i18n.js';
import { localizeNoName } from '../../lib/personDisplayName.js';
import { familySummary, personSummary } from '../../models/index.js';
import { RecordPicker } from './RecordPicker.jsx';

export function familyPickerRows(familyRecords, personRecords) {
  const names = new Map((personRecords || []).map((record) => {
    const summary = record.recordType ? personSummary(record) : record;
    return [record.recordName, localizeNoName(summary?.fullName || '')];
  }));
  return (familyRecords || []).map((record) => {
    if (!record.recordType && record.label) return record;
    const summary = familySummary(record);
    const partnerNames = [names.get(summary?.manRecordName), names.get(summary?.womanRecordName)].filter(Boolean);
    return {
      recordName: record.recordName,
      label: partnerNames.join(' & ') || summary?.familyName || record.recordName,
      primaryPersonRecordName: summary?.manRecordName || summary?.womanRecordName || '',
    };
  }).sort((a, b) => compareStrings(a.label, b.label));
}

export function FamilyPicker({ value, onChange, families = null, persons = null, ariaLabel }) {
  const { t } = useTranslation();
  const options = useMemo(
    () => familyPickerRows(families || [], persons || []).map((row) => ({ value: row.recordName, label: row.label })),
    [families, persons],
  );
  return (
    <RecordPicker
      value={value}
      onChange={onChange}
      options={options}
      ariaLabel={ariaLabel}
      title={t('familyPicker.title')}
      subtitle={t('familyPicker.subtitle')}
      searchLabel={t('familyPicker.search')}
      placeholder={t('familyPicker.choose')}
      className="max-w-[300px]"
    />
  );
}

export default FamilyPicker;
