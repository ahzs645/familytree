import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { graphemes } from '@core/i18n.js';
import type { Person, Sex } from '@/data/family';
import { useApp } from '@/state/preferences';
import type { Formatter } from '@/i18n/format';
import type { Palette } from '@/theme/colors';
import { space } from '@/theme/type';
import { ChevronForward, Star } from './icons';
import { Icon, type Touch } from './controls';
import { Text } from './Text';

export const sexColor = (colors: Palette, sex: Sex) => colors[sex];
export const sexTint = (colors: Palette, sex: Sex) => colors[`${sex}Tint`];

/** Squarer for men, round for women, as in printed pedigrees, so sex never rests on colour alone. */
export const portraitRadius = (sex: Sex, size: number) => (sex === 'male' ? size * 0.28 : sex === 'female' ? size / 2 : size * 0.4);

export function portraitUri(thumbnail: string | null): string | null {
  if (!thumbnail) return null;
  return /^(data:|https?:|file:|blob:)/.test(thumbnail) ? thumbnail : null;
}

export function Avatar({ person, size = 44 }: { person: Pick<Person, 'sex' | 'shortName' | 'thumbnail' | 'named'>; size?: number }) {
  const { colors } = useApp();
  const uri = portraitUri(person.thumbnail);
  const box = { width: size, height: size, borderRadius: portraitRadius(person.sex, size), backgroundColor: sexTint(colors, person.sex) };
  if (uri) return <Image source={{ uri }} style={box} contentFit="cover" accessibilityIgnoresInvertColors />;
  return (
    <View style={[styles.avatar, box]}>
      <Text weight="semibold" align="center" style={{ color: sexColor(colors, person.sex), fontSize: size * 0.42, lineHeight: size * 0.72 }}>
        {person.named ? (graphemes(person.shortName) as string[])[0] ?? '' : '؟?'[person.shortName.charCodeAt(0) > 0x5ff ? 0 : 1]}
      </Text>
    </View>
  );
}

export function personSpan(person: Person, app: Formatter) {
  if (person.masked) return app.t('life.private');
  return app.lifeSpan(person.birthYear, person.deathYear, person.deceased);
}

export const PersonRow = memo(function PersonRow({ person, onPress, subtitle, selected, trailing }: {
  person: Person; onPress: (id: string) => void; subtitle?: string; selected?: boolean; trailing?: 'chevron' | 'none';
}) {
  const app = useApp();
  const { colors, t } = app;
  const span = personSpan(person, app);
  const detail = subtitle ?? span;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[person.name, t(`sex.${person.sex}`), subtitle, span].filter(Boolean).join(t('list.separator'))}
      accessibilityState={{ selected }}
      onPress={() => onPress(person.id)}
      style={({ pressed, hovered }: Touch) => [styles.row, hovered && { backgroundColor: colors.hover }, selected && { backgroundColor: colors.accentTint }, pressed && { backgroundColor: colors.sunken }]}
    >
      <Avatar person={person} />
      <View style={styles.text}>
        <Text numberOfLines={1} weight="medium" tone={person.named ? 'text' : 'secondary'}>{person.name}</Text>
        {detail ? <Text variant="small" tone="secondary" numberOfLines={1}>{detail}</Text> : null}
      </View>
      {person.bookmarked ? <Star size={16} color={colors.bands[3]} fill={colors.bands[3]} /> : null}
      {trailing === 'chevron' ? <Icon icon={ChevronForward} size={18} color={colors.secondary} directional /> : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: 8, paddingHorizontal: space.lg },
  text: { flex: 1, minWidth: 0 },
});
