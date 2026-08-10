import React from 'react';
import { PlaceSelector } from './places/PlaceSelector.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';

/**
 * Review the geocoder's candidates for one place and apply the chosen match.
 *
 * An adapter over {@link PlaceSelector}, which now owns the candidate list,
 * the name-form picker and the feature / population / provider / hierarchy
 * detail block this sheet used to render itself. What it gains from the move
 * is the map: the candidate's position lands on a draggable pin, so a match
 * that is close but not exact ("the village, not the parish church") can be
 * nudged onto the right spot before it is applied instead of being accepted or
 * rejected whole.
 *
 * `onApply({ candidate, chosenName })` keeps its old shape, and the candidate
 * it hands back carries the pin's coordinates — so a caller that only reads
 * `candidate.latitude/longitude` (BatchPlaceLookupSheet does) still gets the
 * adjusted position without changing.
 */
export function PlaceLookupCandidateSheet({ query, candidates = [], loading = false, error = '', onApply, onCancel }) {
  const { t } = useTranslation();
  return (
    <PlaceSelector
      title={t('placeLookup.candidates.title')}
      subtitle={t('placeLookup.candidates.subtitle', { query })}
      ariaLabel={t('placeLookup.candidates.ariaLabel')}
      allowExisting={false}
      initialName={query || ''}
      candidates={candidates}
      candidatesQuery={query || ''}
      candidatesLoading={loading}
      candidatesError={error}
      submitLabel={t('placeLookup.candidates.apply')}
      onSubmit={(selection) => {
        const base = selection.candidate;
        if (!base && (selection.latitude == null || selection.longitude == null)) {
          onCancel?.();
          return;
        }
        // No candidate, but a pin: the user answered the question by hand.
        // Hand back a candidate-shaped result so every caller keeps one code
        // path.
        const candidate = base || {
          candidateId: 'manual-pin',
          name: selection.name,
          displayName: selection.name,
          provider: 'manual',
          providerId: '',
          geoNameID: '',
          hierarchy: [],
          components: {},
          nameForms: [],
        };
        onApply?.({
          candidate: { ...candidate, latitude: selection.latitude, longitude: selection.longitude },
          chosenName: selection.chosenName || selection.name,
        });
      }}
      onCancel={onCancel}
    />
  );
}

export default PlaceLookupCandidateSheet;
