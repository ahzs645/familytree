/** The tree's events that can be put on a map, for the globe and the statistic maps. */
import { useMemo } from 'react';
import { useRecords } from '../../lib/data/useRecords.js';
import { countEventsWithPlace } from '../../lib/placeCoordinateCoverage.js';
import { buildMapEvents, yearBoundsOf } from '../../lib/statisticMapData.js';
import { usePlaceCoordinateCoverage } from '../PlaceCoordinateCoverage.jsx';

export function useMapEvents() {
  const personEvents = useRecords('PersonEvent');
  const familyEvents = useRecords('FamilyEvent');
  const places = useRecords('Place');
  const coordinates = useRecords('Coordinate');
  const persons = useRecords('Person');
  const families = useRecords('Family');
  const childRelations = useRecords('ChildRelation');
  const groupRelations = useRecords('PersonGroupRelation');
  const loading = [personEvents, familyEvents, places, coordinates, persons, families, childRelations, groupRelations].some((query) => query.loading);

  const events = useMemo(() => buildMapEvents({
    personEvents: personEvents.records,
    familyEvents: familyEvents.records,
    places: places.records,
    coordinates: coordinates.records,
    persons: persons.records,
    families: families.records,
    childRelations: childRelations.records,
    groupRelations: groupRelations.records,
  }), [
    personEvents.records, familyEvents.records, places.records, coordinates.records,
    persons.records, families.records, childRelations.records, groupRelations.records,
  ]);
  const yearBounds = useMemo(() => yearBoundsOf(events), [events]);

  const coverage = usePlaceCoordinateCoverage({ places: places.records, coordinates: coordinates.records, loading });
  const eventsWithPlace = useMemo(
    () => countEventsWithPlace(personEvents.records, familyEvents.records),
    [personEvents.records, familyEvents.records],
  );
  // An empty map is only a coordinates problem when events name places at all.
  const nothingPlotted = events.length === 0 && eventsWithPlace > 0;

  return {
    loading,
    events,
    yearBounds,
    coverage,
    nothingPlotted,
    coverageExplainsEmpty: nothingPlotted && coverage.canShowEmptyState,
    families: families.records,
    childRelations: childRelations.records,
  };
}
