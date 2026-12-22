/** The five main places: a bottom bar on phones, a rail beside wide windows. */
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/state/preferences';
import { radius, space } from '@/theme/type';
import { Icon, type Touch } from './controls';
import { Home, Menu, Search, Tree, Users, type LucideIcon } from './icons';
import { Text } from './Text';

const TABS: { name: string; href: string; label: string; icon: LucideIcon }[] = [
  { name: 'index', href: '/', label: 'tabs.home', icon: Home },
  { name: 'people', href: '/people', label: 'tabs.people', icon: Users },
  { name: 'tree', href: '/tree', label: 'tabs.tree', icon: Tree },
  { name: 'search', href: '/search', label: 'tabs.search', icon: Search },
  { name: 'more', href: '/more', label: 'tabs.more', icon: Menu },
];

function Tab({ tab, active, onPress, rail }: { tab: (typeof TABS)[number]; active: boolean; onPress: () => void; rail?: boolean }) {
  const { colors, t } = useApp();
  const color = active ? colors.accent : colors.secondary;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={t(tab.label)}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed, hovered }: Touch) => [rail ? styles.railTab : styles.tab, (pressed || (hovered && !active)) && styles.pressed]}
    >
      <View style={[styles.pill, active && { backgroundColor: colors.accentTint }]}><Icon icon={tab.icon} color={color} /></View>
      <Text variant="small" weight={active ? 'semibold' : 'medium'} align="center" numberOfLines={1} style={[styles.tabLabel, { color }]}>
        {t(tab.label)}
      </Text>
    </Pressable>
  );
}

export function BottomBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { colors } = useApp();
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, 6) }]}>
      {TABS.map((tab) => {
        const index = state.routes.findIndex((route) => route.name === tab.name);
        const route = state.routes[index];
        if (!route) return null;
        const active = state.index === index;
        return (
          <Tab
            key={tab.name}
            tab={tab}
            active={active}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!active && !event.defaultPrevented) navigateToTab(route.key);
            }}
          />
        );
      })}
    </View>
  );
}

export function NavigationRail() {
  const { colors } = useApp();
  const router = useRouter();
  const segments = useSegments() as string[];
  const insets = useSafeAreaInsets();
  const current = segments[0] === '(tabs)' ? segments[1] ?? 'index' : SECTION[segments[0] ?? ''] ?? 'more';
  return (
    <ScrollView
      accessibilityRole="tablist"
      showsVerticalScrollIndicator={false}
      style={[styles.rail, { backgroundColor: colors.surface }]}
      contentContainerStyle={{ gap: space.xs, paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.md }}
    >
      {TABS.map((tab) => (
        <Tab key={tab.name} tab={tab} rail active={tab.name === current} onPress={() => router.navigate(tab.href as never)} />
      ))}
    </ScrollView>
  );
}

const SECTION: Record<string, string> = { person: 'people', event: 'people', family: 'people' };

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', gap: 2, minHeight: 54, justifyContent: 'center' },
  pill: { paddingHorizontal: 16, paddingVertical: 4, borderRadius: radius.full },
  tabLabel: { fontSize: 12, lineHeight: 18 },
  pressed: { opacity: 0.6 },
  rail: { width: 92, flexGrow: 0, flexShrink: 0 },
  railTab: { alignItems: 'center', gap: 2, minHeight: 64, justifyContent: 'center' },
});
