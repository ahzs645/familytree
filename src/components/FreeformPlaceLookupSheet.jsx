import React from 'react';
import { PlaceSelector } from './places/PlaceSelector.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';

/**
 * Add a place by hand: a name, the structured locality / admin / country
 * fields, and a position.
 *
 * Mac reference: PlaceLookupAddPlaceControllerFreeformControlsSheet.nib.
 *
 * Now an adapter over {@link PlaceSelector}. The structured fields are the
 * selector's optional detail block, so nothing this sheet could capture was
 * lost — but two things changed on purpose. The position can now be set by
 * dropping a pin instead of only by typing two decimals, and the geocoder is
 * one button away rather than forbidden. (The old subtitle promised "no
 * geocoder call will be made"; that promise was a side effect of the sheet
 * having no lookup, not something a caller depended on. Nothing is looked up
 * unless the user presses the button.)
 *
 * `onApply` still receives the same normalized payload, so Places.jsx's
 * `onCreatePlace` is unchanged.
 */
export function FreeformPlaceLookupSheet({ initial = {}, onApply, onCancel, title }) {
  const { t } = useTranslation();
  return (
    <PlaceSelector
      title={title || t('placeSelector.freeformTitle', { defaultValue: 'Add place' })}
      subtitle={t('placeSelector.freeformSubtitle', {
        defaultValue: 'Name the place and fill in whatever details you know. Drop a pin on the map to record where it is.',
      })}
      allowExisting={false}
      showDetailFields
      initialName={initial.name || ''}
      initialCoordinates={
        initial.latitude != null && initial.longitude != null
          ? { latitude: initial.latitude, longitude: initial.longitude }
          : null
      }
      submitLabel={t('placeSelector.savePlace', { defaultValue: 'Save place' })}
      onSubmit={(selection) => {
        const details = selection.details || {};
        const parts = [
          selection.name,
          details.locality,
          details.adminLevel3,
          details.adminLevel2,
          details.adminLevel1,
          details.country,
        ].map((part) => String(part || '').trim()).filter(Boolean);
        onApply?.({
          name: selection.name || parts.join(', '),
          displayName: parts.join(', '),
          locality: details.locality || '',
          adminLevel3: details.adminLevel3 || '',
          adminLevel2: details.adminLevel2 || '',
          adminLevel1: details.adminLevel1 || '',
          country: details.country || '',
          countryCode: String(details.countryCode || '').toUpperCase(),
          postalCode: details.postalCode || '',
          latitude: selection.latitude,
          longitude: selection.longitude,
          notes: details.notes || '',
          source: selection.candidate ? 'lookup' : 'freeform',
        });
      }}
      onCancel={onCancel}
    />
  );
}

export default FreeformPlaceLookupSheet;
