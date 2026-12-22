import type { ErrorBoundaryProps } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { translate } from '@/i18n/messages';
import { light } from '@/theme/colors';

/** Drawn without any provider: it also covers a failure during start-up. */
export function ErrorView({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.page}>
      <Text style={styles.title}>{translate('m.error.title')}</Text>
      <Text style={styles.body}>{error.message}</Text>
      <Pressable accessibilityRole="button" onPress={retry} style={styles.button}>
        <Text style={styles.buttonText}>{translate('m.error.retry')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, backgroundColor: light.bg },
  title: { fontSize: 20, fontWeight: '600', color: light.text, textAlign: 'center' },
  body: { fontSize: 15, color: light.secondary, textAlign: 'center' },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 24, borderRadius: 12, backgroundColor: light.accent },
  buttonText: { color: light.onAccent, fontSize: 16, fontWeight: '600' },
});
