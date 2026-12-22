import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAppDataClient } from '@core/data/AppDataClient.js';
import { IconButton } from '@/components/controls';
import { Close, FileText } from '@/components/icons';
import { Row, Section } from '@/components/layout';
import type { TreeAsset, TreeRecord } from '@/data/records';
import { useApp } from '@/state/preferences';
import { radius, space } from '@/theme/type';

const titleOf = (record: TreeRecord) => String(record.fields.title?.value ?? record.fields.name?.value ?? record.fields.filename?.value ?? '');

function usePictures(media: TreeRecord[]) {
  const [uris, setUris] = useState<Record<string, string>>({});
  const key = media.map((record) => record.recordName).join();
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const found: Record<string, string> = {};
      for (const record of media) {
        const assets = await (getAppDataClient().assets as unknown as { listForRecord(id: string): Promise<TreeAsset[]> }).listForRecord(record.recordName);
        const image = assets.find((asset) => asset.mimeType?.startsWith('image/') && asset.dataBase64);
        if (image) found[record.recordName] = `data:${image.mimeType};base64,${image.dataBase64}`;
      }
      if (!cancelled) setUris(found);
    })();
    return () => {
      cancelled = true;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return uris;
}

export function MediaStrip({ media }: { media: TreeRecord[] }) {
  const { t, colors } = useApp();
  const insets = useSafeAreaInsets();
  const uris = usePictures(media);
  const [open, setOpen] = useState<string | null>(null);
  const pictures = media.filter((record) => uris[record.recordName]);
  const others = media.filter((record) => !uris[record.recordName]);
  return (
    <>
      <Section title={t('person.media')} plain={pictures.length > 0}>
        {pictures.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
            {pictures.map((record) => (
              <Pressable key={record.recordName} accessibilityRole="imagebutton" accessibilityLabel={titleOf(record) || t('person.picture')} onPress={() => setOpen(record.recordName)}>
                <Image source={{ uri: uris[record.recordName] }} style={[styles.thumb, { backgroundColor: colors.sunken }]} contentFit="cover" />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {others.map((record) => <Row key={record.recordName} icon={FileText} title={titleOf(record) || t('person.document')} />)}
      </Section>
      <Modal visible={open != null} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <View style={styles.viewer}>
          {open ? <Image source={{ uri: uris[open] }} style={StyleSheet.absoluteFill} contentFit="contain" /> : null}
          <View style={[styles.close, { top: insets.top + space.sm }]}><IconButton filled icon={Close} label={t('close')} onPress={() => setOpen(null)} /></View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  strip: { gap: space.sm },
  thumb: { width: 112, height: 112, borderRadius: radius.md },
  viewer: { flex: 1, backgroundColor: '#000000' },
  close: { position: 'absolute', end: space.md },
});
