import React from 'react';
import { PlaceSelector } from '../places/PlaceSelector.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';

/**
 * Choose (or quickly create) a Place, and hand the caller the Place record.
 *
 * This is now a thin adapter over {@link PlaceSelector}: the search-existing /
 * type-a-new-name behaviour it used to own is the selector's primary path, and
 * the selector adds what this sheet never had — a map to drop the pin on, and
 * the geocoder. `onSelect` still receives a saved Place record envelope, so
 * callers are unchanged.
 */
export function PlacePickerSheet({ onClose, onSelect }) {
  const { t } = useTranslation();
  return (
    <PlaceSelector
      title={t('placePicker.title')}
      subtitle={t('placePicker.subtitle')}
      persist
      onSubmit={(selection) => {
        if (selection.place) onSelect?.(selection.place);
        onClose?.();
      }}
      onCancel={onClose}
    />
  );
}

export default PlacePickerSheet;
