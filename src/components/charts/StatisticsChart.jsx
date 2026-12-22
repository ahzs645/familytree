/**
 * Statistics chart — one figure about the whole tree at a time, on the canvas
 * so that it can be zoomed, titled, printed and exported. Pressing a value
 * lists the records behind it.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { loadGenealogyMetricRecords } from '../../lib/genealogyMetrics.js';
import { STATISTICS } from '../../lib/graphs/familyStatistics.js';
import { listTitle } from '../../lib/graphs/statisticGraphs.js';
import { formatInteger } from '../../lib/i18n.js';
import { statisticsDrilldown } from '../../lib/statistics.js';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { CanvasGraph } from '../graphs/CanvasGraph.jsx';
import { useGraphKit } from '../graphs/graphKit.js';
import { useStatisticGraph } from '../graphs/StatisticCard.jsx';
import { Select } from '../ui/Select.jsx';
import { ChartCanvas } from './ChartCanvas.jsx';
import { ChartEmptyState } from './ChartEmptyState.jsx';
import { StatisticsDrilldownSheet } from './StatisticsDrilldownSheet.jsx';
import { DEFAULT_THEME } from './theme.js';

/** Graphs that can be drawn as bars and as a line. */
const EITHER = new Set(['bars', 'lines', 'histogram']);

export function StatisticsChart({ chartCanvasRef, theme = DEFAULT_THEME, ...canvasProps }) {
  const { t, localization } = useTranslation();
  const isMobile = useIsMobile();
  const { kit, failed: kitFailed } = useGraphKit();
  const [records, setRecords] = useState(null);
  const [failed, setFailed] = useState(false);
  const [statistic, setStatistic] = useState('gender');
  const [shape, setShape] = useState('');
  const [drilldown, setDrilldown] = useState(null);

  useEffect(() => {
    let cancelled = false;
    loadGenealogyMetricRecords()
      .then((loaded) => { if (!cancelled) setRecords(loaded); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, []);

  const drawn = useStatisticGraph(statistic, records);
  const graph = useMemo(() => drawn && {
    ...drawn,
    subtitle: [['people', records.persons], ['families', records.families], ['places', records.places]]
      .map(([key, list]) => t(`chartText.${key}`, { count: list.length, formatted: formatInteger(list.length, localization) })).join(' · '),
  }, [drawn, records, t, localization]);

  if (failed || kitFailed) return <ChartEmptyState theme={theme}>{t('statistics.chart.computeError')}</ChartEmptyState>;
  if (!records || !kit) return <ChartEmptyState theme={theme}>{t('statistics.computing')}</ChartEmptyState>;

  const either = graph && EITHER.has(graph.kind);
  const open = (series, index) => setDrilldown({
    title: listTitle(graph, series, index),
    rows: statisticsDrilldown(records, { kind: 'ids', ids: graph.series[series].ids[index] }),
  });

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 gap-2 px-4 pb-2 md:px-6">
        <div className="w-64 min-w-0">
          <Select ariaLabel={t('statistics.chart.statistic')} value={statistic} onChange={(id) => { setStatistic(id); setShape(''); }} options={STATISTICS.map((id) => ({ value: id, label: t(`statistics.chart.sections.${id}`) }))} />
        </div>
        {either ? (
          <div className="w-32">
            <Select ariaLabel={t('statistics.chart.graphType')} value={shape || (graph.kind === 'lines' ? 'lines' : 'bars')} onChange={setShape} options={['bars', 'lines'].map((id) => ({ value: id, label: t(`statistics.chart.${id}`) }))} />
          </div>
        ) : null}
      </div>
      <div className="min-h-0 flex-1">
        {graph ? (
          <ChartCanvas ref={chartCanvasRef} theme={theme} {...canvasProps}>
            <CanvasGraph kit={kit} graph={graph} canvasTheme={theme} shape={either && shape ? shape : undefined} width={isMobile ? 350 : 820} height={isMobile ? 380 : 440} onOpen={open} />
          </ChartCanvas>
        ) : <ChartEmptyState theme={theme}>{t('statistics.chart.noData')}</ChartEmptyState>}
      </div>
      {drilldown ? <StatisticsDrilldownSheet value={drilldown} onClose={() => setDrilldown(null)} /> : null}
    </div>
  );
}

export default StatisticsChart;
