import { useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { PersonRow } from '@/components/person';
import { Text } from '@/components/Text';
import { useApp } from '@/state/preferences';
import { space } from '@/theme/type';
import type { ListItem } from './listing';

const INDEX_WIDTH = 28;

export function PeopleList({ items, onOpen, selectedId, showIndex, bottomInset = 0 }: {
  items: ListItem[]; onOpen: (id: string) => void; selectedId?: string | null; showIndex: boolean; bottomInset?: number;
}) {
  const { colors } = useApp();
  const list = useRef<FlashListRef<ListItem>>(null);
  const sticky = useMemo(() => items.flatMap((item, index) => (item.kind === 'letter' ? [index] : [])), [items]);
  const letters = useMemo(
    () => (showIndex ? items.flatMap((item, index) => (item.kind === 'letter' && item.label.length <= 2 ? [{ label: item.label, index }] : [])) : []),
    [items, showIndex],
  );
  const jump = useCallback((index: number) => {
    void list.current?.scrollToIndex({ index, animated: false });
  }, []);
  const withIndex = letters.length > 3;

  return (
    <View style={styles.fill}>
      <FlashList
        ref={list}
        data={items}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.kind}
        stickyHeaderIndices={sticky}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: bottomInset + space.xl }}
        extraData={selectedId}
        renderItem={({ item }) => (item.kind === 'letter' ? (
          <View style={[styles.letter, { backgroundColor: colors.bg }]}>
            <Text variant="label" weight="semibold" tone="accent" accessibilityRole="header">{item.label}</Text>
          </View>
        ) : (
          <View style={withIndex && { paddingEnd: INDEX_WIDTH - space.md }}>
            <PersonRow person={item.person} onPress={onOpen} selected={item.person.id === selectedId} />
          </View>
        ))}
      />
      {withIndex ? <LetterIndex letters={letters} onJump={jump} /> : null}
    </View>
  );
}

/** Slide along the letters to move through the list. */
function LetterIndex({ letters, onJump }: { letters: { label: string; index: number }[]; onJump: (index: number) => void }) {
  const { colors, t } = useApp();
  const [height, setHeight] = useState(0);
  const [current, setCurrent] = useState<string | null>(null);
  const last = useRef(-1);

  const slot = height / letters.length;
  const move = (y: number) => {
    const at = Math.max(0, Math.min(letters.length - 1, Math.floor(y / slot)));
    if (at === last.current) return;
    last.current = at;
    setCurrent(letters[at]!.label);
    onJump(letters[at]!.index);
    void Haptics.selectionAsync().catch(() => undefined);
  };
  const end = () => {
    last.current = -1;
    setCurrent(null);
  };
  const gesture = Gesture.Pan().runOnJS(true).minDistance(0).onBegin((event) => move(event.y)).onUpdate((event) => move(event.y)).onFinalize(end);

  return (
    <View style={styles.index} pointerEvents="box-none">
      <GestureDetector gesture={gesture}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={t('people.index')}
          onLayout={(event: LayoutChangeEvent) => setHeight(event.nativeEvent.layout.height)}
          style={styles.letters}
        >
          {letters.map((letter) => (
            <Text
              key={letter.index}
              align="center"
              variant="small"
              weight="semibold"
              tone={current === letter.label ? 'accent' : 'secondary'}
              style={styles.indexLetter}
            >
              {letter.label}
            </Text>
          ))}
        </View>
      </GestureDetector>
      {current ? (
        <View pointerEvents="none" style={[styles.bubble, { backgroundColor: colors.accent }]}>
          <Text variant="title" align="center" tone="onAccent">{current}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  letter: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: 4 },
  index: { position: 'absolute', end: 0, top: 0, bottom: 0, width: INDEX_WIDTH, justifyContent: 'center' },
  letters: { maxHeight: '100%', flexShrink: 1, paddingVertical: 4 },
  indexLetter: { fontSize: 11, lineHeight: 17, width: INDEX_WIDTH },
  bubble: { position: 'absolute', end: INDEX_WIDTH + 12, top: '42%', width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
});
