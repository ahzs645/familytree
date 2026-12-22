import { describe, expect, it } from 'vitest';
import { figureArtwork } from '@ahzs645/graph-kit/report';
import { graphSpec } from '../../lib/graphs/spec.js';
import { graphThemeOnCanvas } from '../../lib/graphs/theme.js';
import { translate } from '../../lib/translate.js';
import { distributionGraph } from './DistributionChart.jsx';
import { DEFAULT_THEME } from './theme.js';

const localization = { locale: 'ar', direction: 'rtl' };
const t = (key, params) => translate(key, params, { localization });
const data = (config, items) => ({ config, items, total: items.reduce((sum, item) => sum + item.count, 0) });

describe('distributionGraph', () => {
  it('words the buckets of the builder in the language of the reader', () => {
    const graph = distributionGraph(data({ distributionType: 'gender' }, [{ label: 'Male', count: 2 }, { label: 'Unknown', count: 5 }]), 'gender', { t, localization });
    expect(graph.categories.map(({ label }) => label).join()).not.toMatch(/[A-Za-z]/);
    expect(graph.series[0].values).toEqual([5, 2]);
    expect(graph.series[0].colors).toEqual(['unknown', 'male']);
  });

  it('keeps centuries in order of time, with the unknown last', () => {
    const items = [{ label: 'Unknown', count: 50 }, { label: '20th century', count: 9 }, { label: '18th century', count: 1 }, { label: '19th century', count: 4 }];
    expect(distributionGraph(data({ distributionType: 'birthCentury' }, items), '', { t, localization }).series[0].values).toEqual([1, 4, 9, 50]);
  });

  it('draws shares, a line and no value labels as the options ask', () => {
    const items = [{ label: 'Town', count: 3 }, { label: 'Port', count: 1 }];
    const graph = distributionGraph(data({ distributionType: 'birthPlace', relativeValues: true, graphType: 'line', showValueLabels: false, fromYear: 1800 }, items), '', { t, localization });
    expect(graph.subtitle).toContain('1800–…');
    const spec = graphSpec(graph, { theme: graphThemeOnCanvas(DEFAULT_THEME), localization, width: 1060, height: 680, heading: true });
    expect(spec.options).toMatchObject({ view: 'line', yFormat: 'percent' });
    expect(spec.options.dataLabels).toBeUndefined();
    expect(spec.series[0].points).toEqual([[0, 75], [1, 25]]);
    expect(figureArtwork(spec).marks).toHaveLength(2);
  });
});
