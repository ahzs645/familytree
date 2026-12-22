import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { readField } from '../lib/schema.js';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { compareStrings } from '../lib/i18n.js';
import { Button } from './ui/Button.jsx';
import { Sheet } from './ui/Sheet.jsx';
import { Input } from './ui/Input.jsx';
import { Select } from './ui/Select.jsx';

function placeLabel(place) {
  return String(readField(place, ['cached_standardizedLocationString', 'cached_normallocationString', 'cached_displayName', 'placeName', 'name'], place?.recordName || ''));
}

function normalized(value) {
  return String(value || '').trim().toLocaleLowerCase();
}

export function initialPlaceResolutions(incomingPlaces, places) {
  return (incomingPlaces || []).map((incoming) => {
    const exact = (places || []).find((place) => normalized(placeLabel(place)) === normalized(incoming));
    return {
      incoming,
      mode: exact ? 'existing' : 'new',
      placeId: exact?.recordName || '',
      corrected: incoming,
    };
  });
}

export function FamilySearchSelectPlaceSheet({ incomingPlaces, places, onApply, onCancel }) {
  const { t, localization } = useTranslation();
  const dialogRef = useRef(null);
  const initial = useMemo(() => initialPlaceResolutions(incomingPlaces, places), [incomingPlaces, places]);
  const [resolutions, setResolutions] = useState(initial);

  useEffect(() => setResolutions(initial), [initial]);
  useSheetBehavior(dialogRef, onCancel);

  const update = (index, patch) => setResolutions((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item));
  const placeOptions = useMemo(() => (places || [])
    .map((place) => ({ value: place.recordName, label: placeLabel(place) }))
    .sort((a, b) => compareStrings(a.label, b.label, localization)), [localization, places]);
  const valid = resolutions.every((item) => item.mode === 'text' || (item.mode === 'existing' ? item.placeId : item.corrected.trim()));

  return (
    <Sheet
      dialogRef={dialogRef}
      title={t('familySearch.places.title')}
      ariaLabel={t('familySearch.places.title')}
      scroll="card"
      bodyClassName="p-4"
      footer={(
        <>
          <Button size="md" onClick={onCancel}>{t('common.cancel')}</Button>
          <Button variant="primary" size="md" disabled={!valid} onClick={() => onApply(resolutions)}>{t('common.save')}</Button>
        </>
      )}
    >
      <p className="text-sm text-muted-foreground">{t('familySearch.places.intro')}</p>
      <ul className="divide-y divide-border">
        {resolutions.map((item, index) => (
          <li key={item.incoming} className="space-y-3 py-4">
            <div className="text-sm font-medium"><bdi>{item.incoming}</bdi></div>
            <Select
              value={item.mode}
              onChange={(mode) => update(index, { mode })}
              ariaLabel={t('familySearch.places.action')}
              options={[
                { value: 'existing', label: t('familySearch.places.useExisting') },
                { value: 'new', label: t('familySearch.places.addNew') },
                { value: 'text', label: t('familySearch.places.keepText') },
              ]}
            />
            {item.mode === 'existing' ? (
              <Select
                value={item.placeId}
                onChange={(placeId) => update(index, { placeId })}
                ariaLabel={t('familySearch.places.existingPlace')}
                placeholder={t('familySearch.places.choosePlace')}
                options={placeOptions}
              />
            ) : null}
            {item.mode === 'new' ? (
              <label className="block">
                <span className="mb-1 block text-sm">{t('familySearch.places.name')}</span>
                <Input dir="auto" value={item.corrected} onChange={(event) => update(index, { corrected: event.target.value })} />
              </label>
            ) : null}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export default FamilySearchSelectPlaceSheet;
