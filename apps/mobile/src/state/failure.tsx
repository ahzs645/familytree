import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import { LockedError } from '@/data/edit';
import { radius, space } from '@/theme/type';
import { useApp } from './preferences';

/** Runs a change and shows, in place, why it could not be made. */
export function useFailure(): { guard: (work: () => Promise<unknown>) => Promise<boolean>; busy: boolean; notice: ReactNode } {
  const { t, colors } = useApp();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const guard = useCallback(async (work: () => Promise<unknown>) => {
    setMessage('');
    setBusy(true);
    try {
      await work();
      return true;
    } catch (error) {
      setMessage(error instanceof LockedError
        ? t('error.locked')
        : t('error.save', { reason: error instanceof Error ? error.message : String(error) }));
      return false;
    } finally {
      setBusy(false);
    }
  }, [t]);

  return {
    guard,
    busy,
    notice: message ? (
      <View accessibilityRole="alert" style={[styles.notice, { backgroundColor: colors.dangerTint }]}><Text tone="danger">{message}</Text></View>
    ) : null,
  };
}

const styles = StyleSheet.create({ notice: { padding: space.lg, borderRadius: radius.md } });
