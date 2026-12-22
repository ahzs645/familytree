import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chip } from '@/components/controls';
import { Text } from '@/components/Text';
import { AddTree, AppMark } from '@/features/import/AddTree';
import { LANGUAGES } from '@/i18n/messages';
import { useApp } from '@/state/preferences';
import { space } from '@/theme/type';

export default function Welcome() {
  const { t, colors, localization, setPreferences } = useApp();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xxl }]}
    >
      <View accessibilityRole="radiogroup" accessibilityLabel={t('settings.language')} style={styles.languages}>
        {LANGUAGES.map((language) => (
          <Chip
            key={language.code}
            label={language.label}
            active={localization.locale === language.code}
            onPress={() => setPreferences({ language: language.code })}
          />
        ))}
      </View>
      <View style={styles.hero}>
        <AppMark />
        <Text variant="title" align="center" accessibilityRole="header">{t('welcome.title')}</Text>
        <Text tone="secondary" align="center" style={styles.intro}>{t('welcome.body')}</Text>
      </View>
      <AddTree onDone={() => router.replace('/')} />
      <Text variant="small" tone="secondary" align="center">{t('welcome.privacy')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: space.xl, gap: space.xxl, justifyContent: 'center' },
  languages: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: space.sm },
  hero: { alignItems: 'center', gap: space.md },
  intro: { maxWidth: 360 },
});
