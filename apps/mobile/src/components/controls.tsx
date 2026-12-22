/** The small set of controls every screen is built from. */
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch as NativeSwitch, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { useApp } from '@/state/preferences';
import { fontFamily, hasArabic, HIT, radius, space, type } from '@/theme/type';
import { Close, Search, type LucideIcon } from './icons';
import { Text } from './Text';

/** `hovered` is only ever set where there is a pointer. */
export interface Touch {
  pressed: boolean;
  hovered?: boolean;
}

export function Icon({ icon: Glyph, size = 22, color, directional = false }: {
  icon: LucideIcon; size?: number; color?: string; directional?: boolean;
}) {
  const { colors, rtl } = useApp();
  // Chevrons and arrows point along the reading direction.
  return (
    <View style={directional && rtl ? styles.mirrored : undefined} pointerEvents="none">
      <Glyph size={size} color={color ?? colors.text} strokeWidth={1.8} />
    </View>
  );
}

export function IconButton({ icon, label, onPress, color, directional, active, disabled, filled }: {
  icon: LucideIcon; label: string; onPress: () => void; color?: string; directional?: boolean;
  active?: boolean; disabled?: boolean; filled?: boolean;
}) {
  const { colors } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed, hovered }: Touch) => [
        styles.iconButton,
        hovered && { backgroundColor: colors.hover },
        (filled || active) && { backgroundColor: active ? colors.accentTint : colors.surface },
        pressed && { backgroundColor: colors.sunken },
        disabled && styles.disabled,
      ]}
    >
      <Icon icon={icon} directional={directional} color={active ? colors.accent : color ?? colors.text} />
    </Pressable>
  );
}

export function Button({ label, onPress, icon, kind = 'primary', disabled, busy, style }: {
  label: string; onPress: () => void; icon?: LucideIcon;
  kind?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; busy?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useApp();
  const background = kind === 'primary' ? colors.accent : kind === 'danger' ? colors.dangerTint : colors.sunken;
  const color = kind === 'primary' ? colors.onAccent : kind === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed, hovered }: Touch) => [
        styles.button, { backgroundColor: background }, hovered && styles.hovered, pressed && styles.pressed, disabled && styles.disabled, style,
      ]}
    >
      {busy ? <ActivityIndicator color={color} /> : icon ? <Icon icon={icon} size={20} color={color} /> : null}
      <Text variant="label" weight="semibold" style={{ color, fontSize: 15, flexShrink: 1 }} align="center">{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress: () => void; icon?: LucideIcon }) {
  const { colors } = useApp();
  const color = active ? colors.accent : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.chip, { backgroundColor: active ? colors.accentTint : colors.sunken }, pressed && styles.pressed]}
    >
      {icon ? <Icon icon={icon} size={16} color={color} /> : null}
      <Text variant="label" style={{ color }}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={[styles.chipScroll, style]} contentContainerStyle={styles.chips}>
      {children}
    </ScrollView>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (value: T) => void; label: string;
}) {
  const { colors } = useApp();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.segments, { backgroundColor: colors.sunken }]}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, selected: active }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, active && { backgroundColor: colors.surface }]}
          >
            <Text variant="label" align="center" numberOfLines={1} style={{ color: active ? colors.text : colors.secondary }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function useInputStyle(value = ''): TextStyle {
  const { colors, localization } = useApp();
  return {
    color: colors.text,
    fontSize: type.body.fontSize,
    fontFamily: fontFamily('regular', localization.locale === 'ar' || hasArabic(value)),
    textAlign: 'start' as TextStyle['textAlign'],
  };
}

export function Field({ label, hint, error, value, multiline, style, ...rest }: TextInputProps & {
  label: string; hint?: string; error?: string; value: string;
}) {
  const { colors } = useApp();
  const [focused, setFocused] = useState(false);
  const input = useInputStyle(value);
  return (
    <View style={styles.field}>
      <Text variant="label" tone="secondary">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.secondary}
        {...rest}
        value={value}
        multiline={multiline}
        onFocus={(event) => { setFocused(true); rest.onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); rest.onBlur?.(event); }}
        style={[
          styles.input, input,
          { backgroundColor: colors.surface, borderColor: error ? colors.danger : focused ? colors.accent : colors.hairline },
          multiline && styles.multiline, style,
        ]}
      />
      {error || hint ? <Text variant="small" tone={error ? 'danger' : 'secondary'} accessibilityLiveRegion={error ? 'polite' : 'none'}>{error || hint}</Text> : null}
    </View>
  );
}

export function SearchField({ value, onChange, placeholder, autoFocus }: {
  value: string; onChange: (value: string) => void; placeholder: string; autoFocus?: boolean;
}) {
  const { colors, t } = useApp();
  const input = useInputStyle(value);
  return (
    <View style={[styles.search, { backgroundColor: colors.sunken }]}>
      <Icon icon={Search} size={20} color={colors.secondary} />
      <TextInput
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.secondary}
        autoCorrect={false}
        autoFocus={autoFocus}
        returnKeyType="search"
        style={[styles.searchInput, input]}
      />
      {value ? <IconButton icon={Close} label={t('clear')} color={colors.secondary} onPress={() => onChange('')} /> : null}
    </View>
  );
}

export function SwitchRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (value: boolean) => void }) {
  const { colors } = useApp();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      onPress={() => onChange(!value)}
      style={styles.switchRow}
    >
      <View style={styles.grow}>
        <Text>{label}</Text>
        {hint ? <Text variant="small" tone="secondary">{hint}</Text> : null}
      </View>
      <NativeSwitch
        value={value}
        onValueChange={onChange}
        accessible={false}
        trackColor={{ false: colors.hairline, true: colors.accent }}
        thumbColor={colors.surface}
        {...({ activeThumbColor: colors.surface } as object)}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hovered: { opacity: 0.9 },
  mirrored: { transform: [{ scaleX: -1 }] },
  iconButton: { width: HIT, height: HIT, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  button: {
    minHeight: HIT, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: space.sm,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm,
  },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.45 },
  chipScroll: { flexGrow: 0 },
  chips: { gap: space.sm, paddingHorizontal: space.lg, paddingVertical: 6, alignItems: 'center' },
  chip: { minHeight: 38, borderRadius: radius.full, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
  segments: { flexDirection: 'row', borderRadius: radius.md, padding: 3 },
  segment: { flex: 1, minHeight: 42, borderRadius: radius.md - 3, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  field: { gap: 6 },
  input: { minHeight: HIT, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10 },
  multiline: { minHeight: 110, textAlignVertical: 'top' },
  search: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, paddingStart: space.md, minHeight: HIT, gap: space.sm },
  searchInput: { flex: 1, minHeight: HIT, minWidth: 0, ...({ outlineStyle: 'none' } as object) },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.lg, minHeight: 60, paddingVertical: space.sm, paddingHorizontal: space.lg },
  grow: { flex: 1 },
});
