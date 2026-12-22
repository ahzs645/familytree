import { StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { Check } from '@/components/icons';
import { SwitchRow } from '@/components/controls';
import { Row, Screen, Section } from '@/components/layout';
import { Text } from '@/components/Text';
import { LANGUAGES, type Language } from '@/i18n/messages';
import { useApp, type Preferences } from '@/state/preferences';
import { space } from '@/theme/type';

export default function SettingsScreen() {
  const app = useApp();
  const { t, preferences, setPreferences, colors } = app;

  const choices = <K extends keyof Preferences>(key: K, options: { value: Preferences[K]; label: string; hint?: string }[]) => (
    <View accessibilityRole="radiogroup">
      {options.map((option) => {
        const active = preferences[key] === option.value;
        return (
          <Row
            key={String(option.value)}
            title={option.label}
            subtitle={option.hint}
            chevron={false}
            selected={active}
            trailing={active ? <Check size={20} color={colors.accent} /> : null}
            onPress={() => setPreferences({ [key]: option.value } as Partial<Preferences>)}
          />
        );
      })}
    </View>
  );
  const today = new Date();
  const iso = [today.getFullYear(), today.getMonth() + 1, today.getDate()].join('-');

  return (
    <Screen title={t('settings.title')}>
      <Section title={t('settings.language')}>
        {choices('language', [
          { value: 'system', label: t('settings.system') },
          ...LANGUAGES.map((language) => ({ value: language.code as Language, label: language.label })),
        ])}
      </Section>
      <Section title={t('settings.theme')}>
        {choices('theme', (['system', 'light', 'dark'] as const).map((value) => ({ value, label: t(value === 'system' ? 'settings.system' : `settings.${value}`) })))}
      </Section>
      <Section title={t('settings.names')}>
        {choices('nameStyle', (['recorded', 'father', 'lineage'] as const).map((value) => ({ value, label: t(`settings.name.${value}`), hint: t(`settings.name.${value}Hint`) })))}
      </Section>
      <Section title={t('settings.calendar')}>
        {choices('calendar', [
          { value: 'gregory', label: t('settings.gregorian') },
          { value: 'islamic-umalqura', label: t('settings.hijri') },
        ])}
        <View style={styles.sample}><Text variant="small" tone="secondary">{t('settings.today', { date: app.date(iso) })}</Text></View>
      </Section>
      <Section title={t('settings.digits')}>
        {choices('digits', [
          { value: 'auto', label: t('settings.digitsAuto') },
          { value: 'latn', label: '0123456789' },
          { value: 'arab', label: '٠١٢٣٤٥٦٧٨٩' },
        ])}
      </Section>
      <Section title={t('settings.privacy')}>
        <SwitchRow label={t('settings.hideLiving')} hint={t('settings.hideLivingHint')} value={preferences.hideLiving} onChange={(hideLiving) => setPreferences({ hideLiving })} />
      </Section>
      <Text variant="small" tone="secondary" align="center">{t('settings.version', { version: Constants.expoConfig?.version ?? '' })}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sample: { paddingHorizontal: space.lg, paddingBottom: space.md },
});
