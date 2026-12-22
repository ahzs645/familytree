/**
 * Names over the 3D stage as native text. The stage reports where every name is
 * with each picture; only their places are passed on then, as one shared value.
 * React draws the names anew when others come into view or when the zoom has
 * come to rest, so that letters stay sharp without being laid out all the time.
 */
import { memo, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { makeMutable, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { fontFamily, hasArabic } from '@/theme/type';

export interface StageLabel {
  key: string;
  kind: 'person' | 'title' | 'pin';
  align: 'start' | 'center' | 'end';
  /** The middle of its upper edge, in pixels. */
  x: number;
  y: number;
  width: number;
  opacity: number;
  rows: { text: string; y: number; size: number; weight: number; color: string; opacity?: number }[];
}

interface Place {
  x: number;
  y: number;
  size: number;
  opacity: number;
}
type Places = SharedValue<Record<string, Place>>;

/** Smaller letters are only noise. */
const SMALLEST = 5;
const REST = 140;

const sizeOf = (label: StageLabel) => label.rows[0]!.size;
const edge = (label: StageLabel) => label.x + (label.align === 'start' ? -label.width / 2 : label.align === 'end' ? label.width / 2 : 0);

/** Whether other words are to be shown, wherever they are. */
export const wordsOf = (labels: StageLabel[]) => labels.map((label) => `${label.key}\u0000${label.rows.map((row) => `${row.text}\u0001${row.color}`).join('\u0002')}`).join('\u0003');

export function createStageLabels() {
  const places: Places = makeMutable<Record<string, Place>>({});
  let drawn: StageLabel[] = [];
  let latest: StageLabel[] = [];
  let words = '';
  let rest: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const draw = () => {
    drawn = latest;
    for (const listener of listeners) listener();
  };
  return {
    places,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    drawn: () => drawn,
    show(labels: StageLabel[]) {
      latest = labels.filter((label) => label.rows.length > 0 && sizeOf(label) >= SMALLEST);
      places.set(Object.fromEntries(latest.map((label) => [label.key, { x: edge(label), y: label.y, size: sizeOf(label), opacity: label.opacity }])));
      const now = wordsOf(latest);
      clearTimeout(rest);
      if (now !== words) {
        words = now;
        draw();
      } else if (latest.length && Math.abs(sizeOf(latest[0]!) - sizeOf(drawn[0]!)) > 0.01) {
        rest = setTimeout(draw, REST);
      }
    },
    dispose() {
      clearTimeout(rest);
      listeners.clear();
    },
  };
}

export function StageLabels({ labels }: { labels: ReturnType<typeof createStageLabels> }) {
  const drawn = useSyncExternalStore(labels.subscribe, labels.drawn, labels.drawn);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {drawn.map((label) => <Label key={label.key} label={label} places={labels.places} />)}
    </View>
  );
}

const ORIGIN = { start: 'top left', center: 'top', end: 'top right' } as const;
const ALIGN = { start: 'left', center: 'center', end: 'right' } as const;

const Label = memo(function Label({ label, places }: { label: StageLabel; places: Places }) {
  const { key, align } = label;
  const base = sizeOf(label);
  // Widths are estimates: leave room for wide letters.
  const width = label.width * 1.4 + 24;
  const offset = align === 'start' ? 0 : align === 'end' ? width : width / 2;
  const style = useAnimatedStyle(() => {
    const place = places.get()[key];
    if (!place) return { opacity: 0 };
    return { opacity: place.opacity, transform: [{ translateX: place.x - offset }, { translateY: place.y }, { scale: place.size / base }] };
  });
  return (
    <Animated.View style={[styles.label, { width, transformOrigin: ORIGIN[align] }, style]}>
      {label.rows.map((row, index) => {
        const line = row.size * 1.7;
        return (
          <Text
            key={index}
            allowFontScaling={false}
            numberOfLines={1}
            style={[styles.row, {
              top: row.y - line / 2,
              fontSize: row.size,
              lineHeight: line,
              color: row.color,
              opacity: row.opacity ?? 1,
              textAlign: ALIGN[align],
              fontFamily: fontFamily(row.weight >= 600 ? 'semibold' : row.weight >= 500 ? 'medium' : 'regular', hasArabic(row.text)),
            }]}
          >
            {row.text}
          </Text>
        );
      })}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  label: { position: 'absolute', left: 0, top: 0, height: 1 },
  row: { position: 'absolute', left: 0, right: 0, includeFontPadding: false },
});
