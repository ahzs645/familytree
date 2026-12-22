/**
 * How a person or a group divides into origins, as a ring or a segmented bar.
 * The colours are those of the origin badges in the tree.
 */
import React, { useMemo } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Graph } from '../graphs/Graph.jsx';
import { originColors } from './constants.js';

/** @param {{ kind: 'ring'|'segments', title: string, shares: { origin: string, label: string, exactPct: number }[] }} props */
export default function OriginGraph({ kind, title, shares, heading }) {
  const { t } = useTranslation();
  const graph = useMemo(() => ({
    kind,
    title,
    categoryTitle: t('graphs.titles.origin'),
    valueTitle: t('graphs.titles.share'),
    categories: shares.map(({ label }) => ({ label, full: label })),
    series: [{
      label: t('graphs.titles.share'),
      values: shares.map(({ exactPct }) => exactPct),
      colors: shares.map(({ origin }) => originColors[origin] || originColors.generic),
    }],
  }), [kind, title, shares, t]);
  return <Graph graph={graph} heading={heading} height={200} />;
}
