/**
 * Distribution chart — how the people of the tree are spread over one trait.
 * The trait, bars or a line, shares and value labels are chosen in the chart
 * options and arrive in `distributionData.config`.
 */
import React, { useMemo } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatCenturyOrdinal } from '../../lib/genealogyMetrics.js';
import { compareStrings, formatInteger } from '../../lib/i18n.js';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { Gender, genderLabel } from '../../models/index.js';
import { CanvasGraph } from '../graphs/CanvasGraph.jsx';
import { useGraphKit } from '../graphs/graphKit.js';
import { ChartCanvas } from './ChartCanvas.jsx';
import { ChartEmptyState } from './ChartEmptyState.jsx';
import { DEFAULT_THEME } from './theme.js';

const MOST = 16;
const GENDERS = { Male: [Gender.Male, 'male'], Female: [Gender.Female, 'female'], Intersex: [Gender.Intersex, 'intersex'] };

/** The builder's buckets as a plain graph. The builder names them in English. */
export function distributionGraph(distributionData, distributionType, { t, localization, horizontal = false }) {
  const config = distributionData?.config || {};
  const type = config.distributionType || distributionType || 'gender';
  const relative = Boolean(config.relativeValues);
  const source = Array.isArray(distributionData?.items) ? distributionData.items : [];
  const byCentury = /Century$/.test(type);
  const items = [...source].sort((a, b) => b.count - a.count || compareStrings(a.label, b.label)).slice(0, MOST);
  // Centuries read in order of time, everything else by size.
  if (byCentury) items.sort((a, b) => (Number.parseInt(a.label, 10) || Infinity) - (Number.parseInt(b.label, 10) || Infinity));
  const total = distributionData?.total || items.reduce((sum, item) => sum + item.count, 0) || 1;
  const nameOf = (value) => {
    if (type === 'gender') return genderLabel(GENDERS[value]?.[0] ?? Gender.UnknownGender);
    if (value === 'Unknown') return t('chartText.unknownGroup');
    const century = byCentury && Number.parseInt(value, 10);
    return century ? t('statistics.centuryLabel', { century: formatCenturyOrdinal(century, localization) }) : value;
  };
  const people = t('chartText.people', { count: total, formatted: formatInteger(total, localization) });
  const years = config.fromYear != null || config.toYear != null ? ` · ${config.fromYear ?? '…'}–${config.toYear ?? '…'}` : '';
  return {
    kind: config.graphType === 'line' ? 'lines' : 'bars',
    title: t(`chartOptions.distribution.${type}`),
    subtitle: `${people}${years}`,
    horizontal,
    percent: relative,
    valueLabels: config.showValueLabels !== false,
    categoryTitle: '',
    valueTitle: relative ? t('graphs.titles.share') : t('graphs.titles.people'),
    categories: items.map((item) => ({ label: nameOf(item.label), full: nameOf(item.label) })),
    series: [{
      label: relative ? t('graphs.titles.share') : t('graphs.titles.people'),
      color: 'accent',
      colors: type === 'gender' ? items.map((item) => GENDERS[item.label]?.[1] || 'unknown') : undefined,
      values: items.map((item) => (relative ? (item.fraction ?? item.count / total) * 100 : item.count)),
    }],
  };
}

export function DistributionChart({ distributionData, distributionType, theme = DEFAULT_THEME, chartCanvasRef, overlays, ...canvasProps }) {
  const { t, localization } = useTranslation();
  const { kit, failed } = useGraphKit();
  // Rows on a phone, where columns would shrink the text to nothing. Drawings
  // placed on the chart keep the width they were placed on.
  const narrow = useIsMobile() && !overlays?.length;
  const graph = useMemo(
    () => distributionGraph(distributionData, distributionType, { t, localization, horizontal: narrow }),
    [distributionData, distributionType, t, localization, narrow],
  );
  if (failed) return <ChartEmptyState theme={theme}>{t('statistics.chart.computeError')}</ChartEmptyState>;
  if (!kit) return <ChartEmptyState theme={theme}>{t('statistics.computing')}</ChartEmptyState>;
  if (!graph.categories.length) return <ChartEmptyState theme={theme}>{t('chartText.noData')}</ChartEmptyState>;
  return (
    <ChartCanvas ref={chartCanvasRef} theme={theme} overlays={overlays} {...canvasProps}>
      <CanvasGraph kit={kit} graph={graph} canvasTheme={theme} width={narrow ? 350 : 1060} height={narrow ? 320 : 680} textSize={narrow ? 13 : 15} />
    </ChartCanvas>
  );
}

export default DistributionChart;
