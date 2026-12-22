import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Chip, ChipRow, Field } from '@/components/controls';
import { Row, Sheet, SheetScroll } from '@/components/layout';
import { Text } from '@/components/Text';
import { useApp } from '@/state/preferences';
import { space } from '@/theme/type';
import { dateProblem, EMPTY_PARTS, latinDigits, readDate, writeDate, type DateParts, type DateValue, type Precision } from './dates';

const PRECISIONS: Precision[] = ['', 'ABT', 'BEF', 'AFT', 'BET'];

/** Day, month and year with how certain they are; works the same in every language. */
export function DateField({ label, value, onChange, onProblem }: {
  label: string; value: string; onChange: (raw: string) => void; onProblem?: (problem: boolean) => void;
}) {
  const app = useApp();
  const { t } = app;
  const [parts, setParts] = useState<DateValue | null>(() => readDate(value));
  const [picking, setPicking] = useState<'first' | 'second' | null>(null);

  if (!parts) {
    return (
      <View style={styles.block}>
        <Field label={label} value={value} onChangeText={(text) => onChange(latinDigits(text))} hint={app.date(value) !== value ? app.date(value) : t('date.freeHint')} />
        <Button kind="secondary" label={t('date.useFields')} onPress={() => { setParts({ precision: '', first: EMPTY_PARTS, second: EMPTY_PARTS }); onChange(''); }} />
      </View>
    );
  }

  const update = (next: DateValue) => {
    setParts(next);
    const problem = dateProblem(next);
    onProblem?.(problem != null);
    if (!problem) onChange(writeDate(next));
  };
  const setPart = (which: 'first' | 'second', changes: Partial<DateParts>) => update({ ...parts, [which]: { ...parts[which], ...changes } });
  const problem = dateProblem(parts);

  const row = (which: 'first' | 'second') => {
    const current = parts[which];
    return (
      <View style={styles.row}>
        <View style={styles.day}>
          <Field label={t('date.day')} value={current.day} maxLength={2} keyboardType="number-pad" onChangeText={(text) => setPart(which, { day: latinDigits(text).replace(/\D/g, '') })} />
        </View>
        <View style={styles.month}>
          <Text variant="label" tone="secondary">{t('date.month')}</Text>
          <Chip label={current.month ? app.month(current.month) : t('date.none')} active={current.month != null} onPress={() => setPicking(which)} />
        </View>
        <View style={styles.year}>
          <Field label={t('date.year')} value={current.year} maxLength={4} keyboardType="number-pad" onChangeText={(text) => setPart(which, { year: latinDigits(text).replace(/\D/g, '') })} />
        </View>
      </View>
    );
  };

  return (
    <View style={styles.block}>
      <Text variant="label" weight="semibold">{label}</Text>
      <ChipRow style={styles.bleed}>
        {PRECISIONS.map((precision) => (
          <Chip key={precision} label={t(`date.precision.${precision || 'exact'}`)} active={parts.precision === precision} onPress={() => update({ ...parts, precision })} />
        ))}
      </ChipRow>
      {row('first')}
      {parts.precision === 'BET' ? row('second') : null}
      {problem ? <Text variant="small" tone="danger" accessibilityLiveRegion="polite">{t(`date.problem.${problem}`)}</Text>
        : parts.first.year ? <Text variant="small" tone="secondary">{app.date(writeDate(parts))}</Text> : null}

      <Sheet visible={picking != null} onClose={() => setPicking(null)} title={t('date.month')} tall>
        <SheetScroll style={{ paddingHorizontal: 8 }}>
          <View>
            {[null, ...Array.from({ length: 12 }, (_, i) => i + 1)].map((month) => (
              <Row
                key={month ?? 0}
                title={month ? app.month(month) : t('date.none')}
                detail={month ? app.number(month) : undefined}
                chevron={false}
                selected={picking ? parts[picking].month === month : false}
                onPress={() => {
                  if (picking) setPart(picking, month ? { month } : { month: null, day: '' });
                  setPicking(null);
                }}
              />
            ))}
          </View>
        </SheetScroll>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space.sm },
  bleed: { marginHorizontal: -space.lg },
  row: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  day: { width: 72 },
  month: { minWidth: 110, gap: 11, alignItems: 'flex-start' },
  year: { width: 96 },
});
