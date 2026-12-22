import '@/i18n/polyfills';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFonts } from 'expo-font';
import { LocaleProvider, Stack, ThemeProvider, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ErrorView } from '@/components/ErrorView';
import { useRail } from '@/components/layout';
import { NavigationRail } from '@/components/navigation';
import { restoreActiveTree } from '@/data/treeLibrary';
import { useShortcuts } from '@/platform/shortcuts';
import { rootProps } from '@/platform/system';
import { loadPreferences, PreferencesProvider, useApp, type Preferences } from '@/state/preferences';
import { TreeProvider, useTree } from '@/state/tree';
import { fontFiles } from '@/theme/type';

export { ErrorView as ErrorBoundary };

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const [fontsReady, fontError] = useFonts(fontFiles);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [failure, setFailure] = useState<unknown>(null);

  useEffect(() => {
    (async () => {
      const loaded = await loadPreferences();
      // A tree that cannot be opened must not lock people out of the others.
      await restoreActiveTree().catch(() => undefined);
      setPreferences(loaded);
    })().catch(setFailure);
  }, []);

  if (failure) throw failure;
  if (!preferences || !(fontsReady || fontError)) return null;
  return (
    <GestureHandlerRootView style={styles.fill}>
      <SafeAreaProvider>
        <PreferencesProvider initial={preferences}>
          <TreeProvider>
            <Shell />
          </TreeProvider>
        </PreferencesProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Shell() {
  const { rtl, colors, dark } = useApp();
  const { tree } = useTree();
  const rail = useRail();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  useShortcuts({ 'Mod+k': () => router.navigate('/search'), 'Mod+f': () => router.navigate('/search') }, { enabled: Boolean(tree) });

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  return (
    <LocaleProvider direction={rtl ? 'rtl' : 'ltr'}>
      <ThemeProvider value={{
        dark,
        colors: { primary: colors.accent, background: colors.bg, card: colors.bg, text: colors.text, border: colors.hairline, notification: colors.accent },
        fonts: FONTS,
      }}
      >
        <StatusBar style={dark ? 'light' : 'dark'} />
        <View {...rootProps(rtl)} style={[styles.shell, { paddingLeft: insets.left, paddingRight: insets.right, direction: rtl ? 'rtl' : 'ltr', backgroundColor: colors.bg }]}>
          {rail && tree ? <NavigationRail /> : null}
          <View style={styles.fill}>
            <Stack screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.bg, direction: rtl ? 'rtl' : 'ltr' },
              animation: rail ? 'fade' : 'default',
              animationDuration: 200,
            }}
            >
              <Stack.Protected guard={tree != null}>
                <Stack.Screen name="(tabs)" />
                {TREE_SCREENS.map((name) => <Stack.Screen key={name} name={name} />)}
              </Stack.Protected>
              <Stack.Protected guard={tree == null}>
                <Stack.Screen name="welcome" />
              </Stack.Protected>
              <Stack.Screen name="add-tree" />
              <Stack.Screen name="settings" />
            </Stack>
          </View>
        </View>
      </ThemeProvider>
    </LocaleProvider>
  );
}

const TREE_SCREENS = [
  'person/[id]', 'person/edit', 'event/edit', 'family/[id]', 'families', 'places', 'place/[id]', 'sources', 'source/[id]',
  'events', 'anniversaries', 'statistics', 'favourites', 'todos', 'relationship', 'export', 'trees',
];

const face = { fontFamily: 'IBMPlexSans_400Regular', fontWeight: '400' as const };
const FONTS = { regular: face, medium: face, bold: face, heavy: face };

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shell: { flex: 1, flexDirection: 'row' },
});
