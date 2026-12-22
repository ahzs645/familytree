/**
 * The web app's statistics as rows: each graph of `lib/graphs` that is made of
 * bars. Numbers, titles and the sentence about what a figure rests on are the
 * core's; the screen only draws them.
 */
import { loadGenealogyMetricRecords } from '@core/genealogyMetrics.js';
import { familyStatistic } from '@core/graphs/familyStatistics.js';
import { graphFromStatistic } from '@core/graphs/statisticGraphs.js';
import { computeStatistics } from '@core/statistics.js';

/** In reading order. The core's lines, boxes and heat maps need more room than a phone has. */
const SHOWN = [
  'gender', 'completeness', 'birthsByCentury', 'deathsByCentury', 'ageAtDeath', 'givenNames', 'surnames',
  'ageAtMarriage', 'childrenPerFamily', 'birthMonths', 'marriageMonths', 'countries', 'occupations',
];

export interface StatisticPart {
  label: string;
  /** 'male' | 'female' | 'intersex' | 'unknown' | 'accent' */
  color: string;
  value: number;
}

export interface Statistic {
  id: string;
  title: string;
  note: string;
  /** Too few records to say much about the family. */
  provisional: boolean;
  /** Values are shares from 0 to 100. */
  percent: boolean;
  legend: { label: string; color: string }[];
  rows: { label: string; total: number; parts: StatisticPart[]; detail?: string }[];
}

export interface StatisticsOverview {
  people: number;
  averageAge: number | null;
  /** How many people the average rests on. */
  averageOf: { sample: number; total: number } | null;
  withBirth: number;
  graphs: Statistic[];
}

interface Graph {
  title: string;
  note: string;
  provisional: boolean;
  percent: boolean;
  legend: boolean;
  categories: { full: string }[];
  series: { label: string; color: string; colors?: string[]; values: number[] }[];
  details?: string[];
}

export async function loadStatistics(localization: object): Promise<StatisticsOverview> {
  const records = await loadGenealogyMetricRecords();
  const summary = await computeStatistics(records as never);
  const { lifespan, birthDate } = summary.coverage as unknown as Record<string, { sample: number; population: number; complete: boolean } | undefined>;
  const graphs = SHOWN.flatMap((id): Statistic[] => {
    const model = familyStatistic(id, records, localization as never);
    if (!model) return [];
    const graph = graphFromStatistic(model, localization) as unknown as Graph;
    const rows = graph.categories.map(({ full }, index) => {
      const parts = graph.series
        .map((row) => ({ label: row.label, color: row.colors?.[index] ?? row.color, value: row.values[index] ?? 0 }))
        .filter((part) => part.value > 0);
      return { label: full, total: parts.reduce((sum, part) => sum + part.value, 0), parts, detail: graph.details?.[index] };
    });
    return [{
      id,
      title: graph.title,
      note: graph.note,
      provisional: graph.provisional,
      percent: graph.percent,
      legend: graph.legend ? graph.series.map(({ label, color }) => ({ label, color })) : [],
      rows,
    }];
  });
  return {
    people: summary.persons,
    averageAge: summary.avgLifespan,
    averageOf: lifespan && !lifespan.complete ? { sample: lifespan.sample, total: lifespan.population } : null,
    withBirth: birthDate ? birthDate.sample : 0,
    graphs,
  };
}
