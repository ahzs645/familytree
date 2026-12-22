import { describe, expect, it } from 'vitest';
import en from '../../locales/en.json';
import { CHART_GROUPS, CHART_TYPES, chartTypeInfo, mirrorsChart, opensChart } from './chartCatalog.js';
import { THUMBNAIL_TYPES } from './ChartThumbnail.jsx';

describe('chart gallery', () => {
  it('has a drawing, a group, a name and a description for every chart', () => {
    for (const { id, group } of CHART_TYPES) {
      expect(THUMBNAIL_TYPES, id).toContain(id);
      expect(CHART_GROUPS, id).toContain(group);
      expect(en.charts.chartType[id], id).toBeTruthy();
      expect(en.charts.about[id], id).toBeTruthy();
    }
  });

  it('opens a chart only when the address names one', () => {
    expect(opensChart(new URLSearchParams('person=p1'))).toBe(false);
    expect(opensChart(new URLSearchParams('type=fan&person=p1'))).toBe(true);
    expect(opensChart(new URLSearchParams('document=d1'))).toBe(true);
    expect(chartTypeInfo('gone').id).toBe('ancestor');
  });
});

describe('direction of a chart', () => {
  const arabic = { direction: 'rtl' };
  it('follows the language for new charts', () => {
    expect(mirrorsChart({ compact: true }, arabic)).toBe(true);
    expect(mirrorsChart({ compact: true }, { direction: 'ltr' })).toBe(false);
  });
  it('keeps the direction a saved chart was drawn in', () => {
    expect(mirrorsChart({}, arabic)).toBe(false);
    expect(mirrorsChart({ compact: true, direction: 'ltr' }, arabic)).toBe(false);
    expect(mirrorsChart({ direction: 'rtl' }, { direction: 'ltr' })).toBe(true);
  });
});
