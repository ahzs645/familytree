/** One statistic of the tree as a card: name, how much of the tree it speaks for, graph. */
import React, { useMemo } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { familyStatistic } from '../../lib/graphs/familyStatistics.js';
import { graphFromStatistic, listTitle } from '../../lib/graphs/statisticGraphs.js';
import { cn } from '../../lib/utils.js';
import { Graph } from './Graph.jsx';

/** Not an error: the figure is right for the records it covers. The title says so. */
export function ProvisionalBadge() {
  const { t } = useTranslation();
  return (
    <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground" title={t('statistics.provisionalTitle')}>
      {t('statistics.provisional')}
    </span>
  );
}

/** The graph of a statistic in the reader's language, or null when there is nothing to draw. */
export function useStatisticGraph(id, records) {
  const { localization } = useTranslation();
  return useMemo(() => {
    const model = records && familyStatistic(id, records, localization);
    return model ? graphFromStatistic(model, localization) : null;
  }, [id, records, localization]);
}

export function StatisticCard({ id, records, onOpen, className }) {
  const graph = useStatisticGraph(id, records);
  if (!graph) return null;
  return (
    <section className={cn('min-w-0 rounded-xl bg-card p-4', className)}>
      <Graph
        graph={graph}
        onOpen={(series, index) => onOpen(listTitle(graph, series, index), { kind: 'ids', ids: graph.series[series].ids[index] })}
        heading={(
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">{graph.title}</h3>
            {graph.provisional ? <ProvisionalBadge /> : null}
          </div>
        )}
      />
    </section>
  );
}
