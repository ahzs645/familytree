/**
 * The positioned people of the flat view: the family graph laid out with the
 * chosen options, plus the details that are looked up only when an option asks
 * for them (kinship, reference numbers, LDS ordinances). The 3D view has a
 * layout of its own (src/lib/tree3d) and takes only the details from here.
 */
import { useEffect, useMemo, useState } from 'react';
import { calculateReferenceNumbers } from '../../lib/referenceNumbering.js';
import { labelDetailRows } from './threeDTree/canvasLabels.js';
import { buildInteractiveLayout } from './threeDTree/layout.js';
import { useKinshipTo } from './useKinshipTo.js';

const LAYOUT_OPTIONS = [
  'ancestorGenerations', 'descendantGenerations', 'siblingGenerations', 'childSortingMode',
  'parentsChildrenSpacing', 'branchSpacing',
];

/** The details somebody asked to see: { kinshipOf, numbers, ordinanceOwners }. */
export function usePersonDetails(activeId, options) {
  const kinshipOf = useKinshipTo(activeId, options.displayKinships);
  const numbers = useReferenceNumbers(activeId, options.displayNumberingSystem ? options.numberingSystem : null);
  const ordinanceOwners = useOrdinanceOwners(options.ordinancesMode !== 'none');
  return useMemo(() => ({ kinshipOf, numbers, ordinanceOwners }), [kinshipOf, numbers, ordinanceOwners]);
}

export function useTreeLayout({ familyGraph, activeId, options }) {
  const detailRows = labelDetailRows(options);
  const key = JSON.stringify([LAYOUT_OPTIONS.map((name) => options[name]), detailRows]);
  const layout = useMemo(
    () => buildInteractiveLayout(null, null, activeId, familyGraph, {
      ...Object.fromEntries(LAYOUT_OPTIONS.map((name) => [name, options[name]])),
      ancestorScaleStartLevel: 0,
      descendantScaleStartLevel: 0,
      uniformPeople: true,
      labelDetailRows: detailRows,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [familyGraph, activeId, key]
  );

  const { kinshipOf, numbers, ordinanceOwners } = usePersonDetails(activeId, options);

  return useMemo(() => {
    if (!kinshipOf && !numbers && !ordinanceOwners) return layout;
    return {
      ...layout,
      nodes: layout.nodes.map((node) => ({
        ...node,
        kinship: kinshipOf?.(node.id) || '',
        refNumber: numbers?.get(node.id),
        ordinance: ordinanceOwners?.has(node.id) || false,
      })),
    };
  }, [layout, kinshipOf, numbers, ordinanceOwners]);
}

function useReferenceNumbers(activeId, system) {
  const [numbers, setNumbers] = useState(null);
  useEffect(() => {
    if (!system || !activeId) {
      setNumbers(null);
      return undefined;
    }
    let cancelled = false;
    calculateReferenceNumbers(activeId, system)
      .then((rows) => { if (!cancelled) setNumbers(new Map((rows || []).map((row) => [row.personId, row.number]))); })
      .catch(() => { if (!cancelled) setNumbers(null); });
    return () => { cancelled = true; };
  }, [activeId, system]);
  return numbers;
}

function useOrdinanceOwners(enabled) {
  const [owners, setOwners] = useState(null);
  useEffect(() => {
    if (!enabled) {
      setOwners(null);
      return undefined;
    }
    let cancelled = false;
    import('../../lib/listData.js')
      .then((module) => module.loadLdsOrdinanceRows())
      .then((result) => { if (!cancelled) setOwners(new Set((result?.rows || []).map((row) => row.ownerId).filter(Boolean))); })
      .catch(() => { if (!cancelled) setOwners(null); });
    return () => { cancelled = true; };
  }, [enabled]);
  return owners;
}
