import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '@/components/controls';
import { ChevronDown } from '@/components/icons';
import { Text } from '@/components/Text';
import { useApp } from '@/state/preferences';
import { HIT, radius, space } from '@/theme/type';

/** Looks like an input, opens a picker. */
export function PickerField({ label, value, placeholder, onPress }: { label: string; value: string; placeholder?: string; onPress: () => void }) {
  const { colors, t } = useApp();
  return (
    <View style={styles.field}>
      <Text variant="label" tone="secondary">{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}${t('list.separator')}${value || placeholder || ''}`}
        onPress={onPress}
        style={({ pressed }) => [styles.box, { borderColor: colors.hairline, backgroundColor: pressed ? colors.sunken : colors.surface }]}
      >
        <Text style={{ flex: 1 }} tone={value ? 'text' : 'secondary'} numberOfLines={2}>{value || placeholder}</Text>
        <Icon icon={ChevronDown} size={18} color={colors.secondary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  box: { minHeight: HIT, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
