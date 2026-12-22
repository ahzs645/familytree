import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { computeStatistics } from '@core/statistics.js';
import { ChartColumn } from '@/components/icons';
import { Empty, Loading, Screen, Section } from '@/components/layout';
import { Text } from '@/components/Text';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { radius, space } from '@/theme/type';

type Named = { name: string; count: number }[];
interface Coverage { sample: number; population: number; provisional: boolean }
interface Statistics {
  persons: number;
  genderCounts: Record<string, number>;
  avgLifespan: number | null;
  probablyLiving: number;
  withDeath: number;
  noBirthDate: number;
  coverage: Record<string, Coverage>;
  rich: {
    totals: { remarriagePersons: number };
    birthsByCentury: { century: number; count: number }[];
    topSurnames: Named;
    topFirstNamesBySex: Record<'male' | 'female', Named>;
    childrenPerFamily: { children: number; count: number }[];
    topOccupations: Named;
  };
}

export default function StatisticsScreen() {
  const app = useApp();
  const { t, number, percent, colors } = app;
  const { model, ready } = useTree();
  const [stats, setStats] = useState<Statistics | null>(null);

  useEffect(() => {
    if (!ready) return undefined;
    let cancelled = false;
    void (computeStatistics() as unknown as Promise<Statistics>).then((next) => {
      if (!cancelled) setStats(next);
    });
    return () => {
      cancelled = true;
    };
  }, [model, ready]);

  if (!stats) return <Screen title={t('statistics.title')}><Loading /></Screen>;
  if (!stats.persons) return <Screen title={t('statistics.title')}><Empty icon={ChartColumn} title={t('statistics.empty')} body={t('home.emptyBody')} /></Screen>;

  const { rich, coverage } = stats;
  const covered = (key: string) => {
    const entry = coverage[key];
    return entry && entry.sample < entry.population ? t('statistics.basis', { sample: entry.sample, total: entry.population }) : undefined;
  };
  const sexes = (['male', 'female', 'unknown'] as const).map((sex) => ({
    label: t(`sex.${sex}`), value: sex === 'unknown' ? model.people.filter((person) => person.sex === 'unknown').length : model.people.filter((person) => person.sex === sex).length, color: colors[sex],
  })).filter((row) => row.value);
  const total = stats.persons;
  const named = (rows: Named, limit = 8) => rows.slice(0, limit).map((row) => ({ label: row.name, value: row.count }));

  return (
    <Screen title={t('statistics.title')}>
      <View style={styles.tiles}>
        <Tile value={number(total)} label={t('home.people')} />
        <Tile value={number(model.families.length)} label={t('home.families')} />
        <Tile value={percent(1 - stats.noBirthDate / total)} label={t('statistics.withBirth')} />
        <Tile value={stats.avgLifespan == null ? '–' : t('statistics.years', { count: stats.avgLifespan })} label={t('statistics.lifespan')} note={covered('lifespan')} />
      </View>
      <Bars title={t('person.sex')} rows={sexes} total={total} />
      <Bars
        title={t('statistics.births')}
        note={covered('birthsByCentury')}
        rows={rich.birthsByCentury.map((row) => ({ label: t('statistics.century', { from: app.year((row.century - 1) * 100), to: app.year(row.century * 100 - 1) }), value: row.count }))}
      />
      <Bars title={t('statistics.familyNames')} note={covered('surnames')} rows={named(rich.topSurnames)} />
      <Bars title={t('statistics.maleNames')} rows={named(rich.topFirstNamesBySex.male)} color={colors.male} />
      <Bars title={t('statistics.femaleNames')} rows={named(rich.topFirstNamesBySex.female)} color={colors.female} />
      <Bars title={t('statistics.familySize')} rows={rich.childrenPerFamily.map((row) => ({ label: t('families.children', { count: Number(row.children) }), value: row.count }))} />
      <Bars title={t('statistics.occupations')} rows={named(rich.topOccupations)} />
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

/** Horizontal bars with the figure beside each: long names stay readable on a phone. */
function Bars({ title, rows, note, color, total }: {
  title: string; rows: { label: string; value: number; color?: string }[]; note?: string; color?: string; total?: number;
}) {
  const { colors, number, percent, t } = useApp();
  if (!rows.length) return null;
  const most = Math.max(...rows.map((row) => row.value));
  return (
    <Section title={title}>
      <View style={styles.bars}>
        {rows.map((row) => (
          <View key={row.label} accessible accessibilityLabel={`${row.label}${t('list.separator')}${number(row.value)}`} style={styles.bar}>
            <View style={styles.barHead}>
              <Text variant="label" weight="regular" numberOfLines={1} style={{ flex: 1 }}>{row.label}</Text>
              <Text variant="label">{number(row.value)}{total ? ` (${percent(row.value / total)})` : ''}</Text>
            </View>
            <View style={[styles.track, { backgroundColor: colors.sunken }]}>
              <View style={[styles.fill, { width: `${Math.max(1, (row.value / most) * 100)}%`, backgroundColor: row.color ?? color ?? colors.accent }]} />
            </View>
          </View>
        ))}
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
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
