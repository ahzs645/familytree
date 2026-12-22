import { Tabs } from 'expo-router/js-tabs';
import { useWide } from '@/components/layout';
import { BottomBar } from '@/components/navigation';
import { useApp } from '@/state/preferences';

export default function TabsLayout() {
  const { colors, rtl } = useApp();
  const wide = useWide();
  return (
    <Tabs
      tabBar={(props) => (wide ? null : <BottomBar {...props} />)}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg, direction: rtl ? 'rtl' : 'ltr' } }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="people" />
      <Tabs.Screen name="tree" />
      <Tabs.Screen name="search" />
      <Tabs.Screen name="more" />
    </Tabs>
  );
}
