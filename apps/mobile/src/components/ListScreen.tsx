import type { ReactElement, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CONTENT_WIDTH, Loading, Screen } from '@/components/layout';
import { useTree } from '@/state/tree';
import { space } from '@/theme/type';

/** A page that is one long, virtualised list, with an optional fixed part on top. */
export function ListScreen<T>({ title, actions, top, data, renderItem, keyExtractor, empty, getItemType, stickyHeaderIndices, onBack }: {
  title: string; actions?: ReactNode; top?: ReactNode; data: T[]; renderItem: ListRenderItem<T>; keyExtractor: (item: T) => string;
  empty: ReactElement; getItemType?: (item: T) => string; stickyHeaderIndices?: number[]; onBack?: () => void;
}) {
  const { ready } = useTree();
  const insets = useSafeAreaInsets();
  return (
    <Screen title={title} actions={actions} scroll={false} onBack={onBack}>
      <View style={styles.column}>
        {top}
        {!ready ? <Loading /> : data.length ? (
          <FlashList
            data={data}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            getItemType={getItemType}
            stickyHeaderIndices={stickyHeaderIndices}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: insets.bottom + space.xl }}
          />
        ) : empty}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1, width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center' },
});
