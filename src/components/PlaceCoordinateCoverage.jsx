/**
 * Place coordinate coverage — the single affordance the three map routes share
 * for "some of your places have no coordinates, and here is how to fix them".
 *
 * The reference tree has 18 places and 8 coordinates. Every map route printed
 * an accurate count of that ("8 of 18 places plotted") and then stopped: the
 * sentence named a problem, offered no route out, and the biggest, emptiest
 * region on the screen — the map itself — said only "No coordinates available".
 * The capability to fix it (BatchPlaceLookupSheet) existed but was reachable
 * only from a toolbar button inside /places.
 *
 * Two pieces, used identically by /map, /globe and /maps-diagram so the three
 * routes do not grow three slightly different versions of the same idea:
 *
 *   <MissingCoordinatesChip>       a quiet secondary control beside the route's
 *                                  own count line that opens the batch lookup.
 *                                  It also renders the sheet, so a route mounts
 *                                  one component rather than three.
 *   <MissingCoordinatesEmptyState> the centred EmptyState that takes over the
 *                                  map region when there is nothing at all to
 *                                  draw *and* missing coordinates explain why.
 *
 * On not nagging. A tree can be deliberately sparse, and someone who knows
 * their places have no coordinates should not be told off for it on every
 * visit. So: both pieces disappear entirely at zero missing; neither uses alert
 * colour, `role="alert"`, or an auto-opening dialog; the chip is styled as a
 * tool rather than a warning; and the assertive one — the full-region empty
 * state — can be dismissed for good, after which the quiet chip remains the way
 * back in.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { MapPinOff, X } from 'lucide-react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { computePlaceCoordinateCoverage } from '../lib/placeCoordinateCoverage.js';
import { BatchPlaceLookupSheet } from './BatchPlaceLookupSheet.jsx';
import { Button } from './ui/Button.jsx';
import { EmptyState } from './ui/EmptyState.jsx';

export const MISSING_COORDINATES_DISMISS_KEY = 'cloudtreeweb.maps.missingCoordinatesDismissed';

function readDismissed(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(MISSING_COORDINATES_DISMISS_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeDismissed(value, storage = globalThis.localStorage) {
  try {
    storage?.setItem(MISSING_COORDINATES_DISMISS_KEY, value ? 'true' : 'false');
  } catch {
    // Private browsing can refuse storage; the in-memory state still holds for
    // this session, which is the part the user just asked for.
  }
}

/**
 * Coverage plus the open/dismiss state the two components share. Routes already
 * hold the Place and Coordinate records for their own markers, so they are
 * passed in rather than queried a second time.
 */
export function usePlaceCoordinateCoverage({ places, coordinates, loading = false }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dismissed, setDismissed] = useState(() => readDismissed());
  const stats = useMemo(
    () => computePlaceCoordinateCoverage(places, coordinates),
    [places, coordinates],
  );

  const openBatchLookup = useCallback(() => setSheetOpen(true), []);
  const closeBatchLookup = useCallback(() => setSheetOpen(false), []);
  const dismissEmptyState = useCallback(() => {
    setDismissed(true);
    writeDismissed(true);
  }, []);

  return {
    ...stats,
    loading,
    sheetOpen,
    // Nothing is claimed while the records are still arriving: an empty tree
    // and an unloaded one look identical, and only one is worth a nudge.
    hasMissing: !loading && stats.missing > 0,
    canShowEmptyState: !loading && stats.missing > 0 && !dismissed,
    openBatchLookup,
    closeBatchLookup,
    dismissEmptyState,
  };
}

function missingLabel(count, t) {
  return count === 1
    ? t('mapCoverage.missingOne', { defaultValue: '1 place has no coordinates' })
    : t('mapCoverage.missingMany', { count, defaultValue: '{count} places have no coordinates' });
}

/**
 * The header control. Deliberately a plain secondary button on the same 32px
 * rung as the map-mode switch it sits beside — it reads as one more tool in the
 * toolbar, which is what it is.
 */
export function MissingCoordinatesChip({ coverage, className }) {
  const { t } = useTranslation();
  if (!coverage?.hasMissing) return null;
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={coverage.openBatchLookup}
        className={className}
        title={t('mapCoverage.chipHint', {
          defaultValue: 'Look up coordinates for the places that have none. Every match is shown for review before anything is saved.',
        })}
      >
        <MapPinOff className="h-3.5 w-3.5" aria-hidden="true" />
        <span dir="auto">{missingLabel(coverage.missing, t)}</span>
      </Button>
      {coverage.sheetOpen ? <BatchPlaceLookupSheet onClose={coverage.closeBatchLookup} /> : null}
    </>
  );
}

/**
 * Takes over the map region when the map has nothing to draw and missing
 * coordinates are the reason. `visible` is the route's own "nothing plotted"
 * signal — the routes plot different things (places on /map, events on /globe
 * and /maps-diagram), and only the route knows whether its emptiness is a
 * coordinate problem or a "no event names a place" problem.
 */
export function MissingCoordinatesEmptyState({ coverage, visible }) {
  const { t } = useTranslation();
  if (!visible || !coverage?.canShowEmptyState) return null;
  return (
    <div className="absolute inset-0 z-10 flex overflow-auto bg-background/95">
      <EmptyState
        icon={MapPinOff}
        title={t('mapCoverage.emptyTitle', { defaultValue: 'Nothing to plot yet' })}
        description={coverage.plotted === 0
          ? t('mapCoverage.emptyAllMissing', {
            total: coverage.total,
            defaultValue: 'None of the {total} places in this tree have coordinates, so there is nothing to draw. Look them up in bulk, or add them one at a time in Places.',
          })
          : t('mapCoverage.emptySomeMissing', {
            missing: coverage.missing,
            total: coverage.total,
            defaultValue: '{missing} of {total} places have no coordinates, and the places that do have them are not on this map. Look the missing ones up in bulk, or add them one at a time in Places.',
          })}
        action={{
          label: t('mapCoverage.findCoordinates', { defaultValue: 'Find missing coordinates…' }),
          onClick: coverage.openBatchLookup,
          icon: MapPinOff,
        }}
        secondaryAction={{
          label: t('mapCoverage.openPlaces', { defaultValue: 'Open Places' }),
          to: '/places',
        }}
      />
      <Button
        variant="ghost"
        size="icon"
        className="absolute end-2 top-2"
        onClick={coverage.dismissEmptyState}
        aria-label={t('mapCoverage.dismiss', { defaultValue: 'Hide this suggestion' })}
        title={t('mapCoverage.dismissHint', {
          defaultValue: 'Hide this suggestion. The toolbar keeps its link to the batch lookup.',
        })}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

export default MissingCoordinatesChip;
