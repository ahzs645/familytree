import React, { useMemo, useRef, useState } from 'react';
import { Sheet } from './ui/Sheet.jsx';
import { Button } from './ui/Button.jsx';
import { Select } from './ui/Select.jsx';
import { PaneField } from './editors/RecordPane.jsx';
import { RecordPicker } from './editors/RecordPicker.jsx';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { ListRowText } from './lists/ListHeader.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { localizeNoName } from '../lib/personDisplayName.js';

const RELATIONSHIPS = ['unrelated', 'spouse', 'child', 'parent', 'father', 'mother', 'sibling', 'in-law'];

export function ContactImportSheet({ entries, persons, initialAnchorId = '', onImport, onClose }) {
  const { t } = useTranslation();
  const [anchorPersonId, setAnchorPersonId] = useState(initialAnchorId || persons[0]?.recordName || '');
  const [relationshipByContact, setRelationshipByContact] = useState(() => Object.fromEntries(entries.map((entry) => [entry.record.recordName, 'unrelated'])));
  const people = useMemo(() => persons.map((person) => ({ value: person.recordName, label: localizeNoName(person.fullName || '') })), [persons]);
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef(null);
  const needsAnchor = useMemo(() => Object.values(relationshipByContact).some((relationship) => relationship !== 'unrelated'), [relationshipByContact]);

  useSheetBehavior(dialogRef, () => { if (!saving) onClose(); });

  const submit = async () => {
    setSaving(true);
    try { await onImport({ anchorPersonId, relationshipByContact }); } finally { setSaving(false); }
  };

  return (
    <Sheet
      title={t('contactImport.title')}
      subtitle={t('contactImport.subtitle', { count: entries.length })}
      ariaLabel={t('contactImport.title')}
      dialogRef={dialogRef}
      maxWidth="max-w-2xl"
      scroll="card"
      footer={(
        <>
          <Button size="md" onClick={onClose} disabled={saving}>{t('common.cancel')}</Button>
          <Button size="md" variant="primary" onClick={submit} disabled={saving || (needsAnchor && !anchorPersonId)}>{saving ? t('contactImport.importing') : t('contactImport.import')}</Button>
        </>
      )}
    >
      <PaneField label={t('contactImport.anchor')} hint={t('contactImport.help')}>
        <RecordPicker
          value={anchorPersonId}
          onChange={setAnchorPersonId}
          options={people}
          title={t('contactImport.anchor')}
          placeholder={t('contactImport.selectAnchor')}
        />
      </PaneField>
      <ul className="flex flex-col gap-3">
        {entries.map((entry) => {
          const id = entry.record.recordName;
          const name = localizeNoName(entry.record.fields?.cached_fullName?.value || '');
          return (
            <li key={id} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_14rem]">
              <ListRowText title={name} meta={entry.record.fields?.email?.value || entry.record.fields?.phone?.value} />
              <Select
                value={relationshipByContact[id]}
                onChange={(value) => setRelationshipByContact((current) => ({ ...current, [id]: value }))}
                ariaLabel={t('contactImport.relationshipTo', { name })}
                options={RELATIONSHIPS.map((relationship) => ({ value: relationship, label: t(`contactImport.relationships.${relationship}`) }))}
              />
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

export default ContactImportSheet;
