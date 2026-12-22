import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ChartColumn } from '@/components/icons';
import { Empty, Loading, Screen, Section } from '@/components/layout';
import { Text } from '@/components/Text';
import { loadStatistics, type Statistic, type StatisticsOverview } from '@/data/statistics';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import type { Palette } from '@/theme/colors';
import { radius, space } from '@/theme/type';

export default function StatisticsScreen() {
  const app = useApp();
  const { t, number, percent, localization } = app;
  const { model, ready } = useTree();
  const [stats, setStats] = useState<StatisticsOverview | null>(null);

  useEffect(() => {
    if (!ready) return undefined;
    let cancelled = false;
    loadStatistics(localization).then(
      (next) => {
        if (!cancelled) setStats(next);
      },
      (error: unknown) => {
        // Thrown while drawing, so the screen's error view shows it instead of waiting for ever.
        if (!cancelled) setStats(() => { throw error; });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [model, ready, localization]);

  if (!stats) return <Screen title={t('statistics.title')}><Loading /></Screen>;
  if (!stats.people) return <Screen title={t('statistics.title')}><Empty icon={ChartColumn} title={t('statistics.empty')} body={t('home.emptyBody')} /></Screen>;

  const { averageOf } = stats;
  return (
    <Screen title={t('statistics.title')}>
      <View style={styles.tiles}>
        <Tile value={number(stats.people)} label={t('home.people')} />
        <Tile value={number(model.families.length)} label={t('home.families')} />
        <Tile value={percent(stats.withBirth / stats.people)} label={t('statistics.withBirth')} />
        <Tile
          value={stats.averageAge == null ? '–' : t('statistics.years', { count: stats.averageAge })}
          label={t('statistics.lifespan')}
          note={averageOf ? t('statistics.basis', { sample: averageOf.sample, total: averageOf.total }) : undefined}
        />
      </View>
      {stats.graphs.map((graph) => <Bars key={graph.id} graph={graph} />)}
    </Screen>
  );
}

function Tile({ value, label, note }: { value: string; label: string; note?: string }) {
  const { colors } = useApp();
  return (
    <View style={[styles.tile, { backgroundColor: colors.surface }]}>
      <Text variant="title">{value}</Text>
      <Text variant="small" tone="secondary">{label}</Text>
      {note ? <Text variant="small" tone="secondary" style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const partColor = (colors: Palette, name: string, provisional: boolean) => {
  if (name === 'male' || name === 'female' || name === 'unknown') return colors[name];
  if (name === 'intersex') return colors.bands[0];
  return provisional ? colors.secondary : colors.accent;
};

/** Horizontal bars with the figure beside each: long names stay readable on a phone. */
function Bars({ graph }: { graph: Statistic }) {
  const { colors, number, percent, t } = useApp();
  const { rows, legend, note, provisional } = graph;
  const show = (value: number) => (graph.percent ? percent(value / 100) : number(value));
  const most = graph.percent ? 100 : Math.max(...rows.map((row) => row.total), 1);
  return (
    <Section title={graph.title}>
      <View style={styles.bars}>
        {legend.length ? (
          <View style={styles.legend}>
            {legend.map((entry) => (
              <View key={entry.label} style={styles.legendEntry}>
                <View style={[styles.swatch, { backgroundColor: partColor(colors, entry.color, provisional) }]} />
                <Text variant="small" tone="secondary">{entry.label}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {rows.map((row, index) => {
          const said = legend.length ? row.parts.map((part) => `${part.label} ${show(part.value)}`) : [show(row.total)];
          return (
            <View key={index} accessible accessibilityLabel={[row.label, ...said, row.detail].filter(Boolean).join(t('list.separator'))} style={styles.bar}>
              <View style={styles.barHead}>
                <Text variant="label" weight="regular" numberOfLines={1} style={{ flex: 1 }}>{row.label}</Text>
                <Text variant="label">{show(row.total)}</Text>
              </View>
              <View style={[styles.track, { backgroundColor: colors.sunken }]}>
                {row.parts.map((part) => (
                  <View key={part.label} style={[styles.fill, { width: `${Math.max(1, (part.value / most) * 100)}%`, backgroundColor: partColor(colors, part.color, provisional) }]} />
                ))}
              </View>
              {row.detail ? <Text variant="small" tone="secondary">{row.detail}</Text> : null}
            </View>
          );
        })}
        {note ? <Text variant="small" tone="secondary">{note}</Text> : null}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { flexGrow: 1, flexBasis: '45%', borderRadius: radius.lg, padding: space.lg },
  note: { fontSize: 12, lineHeight: 17 },
  bars: { padding: space.lg, gap: space.md },
  bar: { gap: 4 },
  barHead: { flexDirection: 'row', gap: space.md },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: space.xs },
  legendEntry: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  track: { flexDirection: 'row', gap: 2, height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
