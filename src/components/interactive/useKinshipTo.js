/** What everyone is to one person ("uncle", «عم»), as a function of their id. */
import { useMemo } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useRecords } from '../../lib/data/useRecords.js';
import { buildKinshipGraph, createKinshipFinder, joinKinshipNames, routeNames } from '../../lib/kinship/index.js';
import { MILK_KINSHIP_RECORD_TYPE } from '../../lib/milkKinship.js';
import { isShownRecord } from '../../lib/privacy.js';

/** @returns {((personId: string) => string) | null} null until it is known */
export function useKinshipTo(personId, enabled = true) {
  const { localization: { locale } } = useTranslation();
  const on = Boolean(enabled && personId);
  const persons = useRecords('Person', { enabled: on });
  const families = useRecords('Family', { enabled: on });
  const childRelations = useRecords('ChildRelation', { enabled: on });
  const milkKinships = useRecords(MILK_KINSHIP_RECORD_TYPE, { enabled: on });
  const ready = on && ![persons, families, childRelations, milkKinships].some((table) => table.loading);

  const graph = useMemo(() => (ready ? buildKinshipGraph({
    persons: persons.records,
    families: families.records,
    childRelations: childRelations.records,
    milkKinships: milkKinships.records,
  }, { isVisible: isShownRecord }) : null), [ready, persons.records, families.records, childRelations.records, milkKinships.records]);

  return useMemo(() => {
    if (!graph) return null;
    const finder = createKinshipFinder(graph, personId);
    const names = new Map();
    return (id) => {
      if (!id || id === personId) return '';
      if (!names.has(id)) names.set(id, joinKinshipNames(routeNames(finder.routesTo(id), locale), locale));
      return names.get(id);
    };
  }, [graph, personId, locale]);
}
