import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { loadSampleTree } from '@core/sampleTree.js';
import { Button, Field, Icon } from '@/components/controls';
import { FileUp, Leaf, Link, Plus } from '@/components/icons';
import { Row, Section, Sheet, SheetScroll } from '@/components/layout';
import { Text } from '@/components/Text';
import { pickFile } from '@/platform/files';
import { downloadsAreRestricted } from '@/platform/system';
import { downloadTreeFile, emptyDataset, ImportError, normalizeTreeUrl, readTreeFile } from '@/data/importTree';
import { createTree, deleteTree } from '@/data/treeLibrary';
import { useApp } from '@/state/preferences';
import { radius, space } from '@/theme/type';

type Stage = 'downloading' | 'reading' | 'saving' | 'sample';

/** Lets the busy message paint before the parser takes the thread. */
const paint = () => new Promise((resolve) => setTimeout(resolve, 60));

/** The four ways to get a tree onto the device. */
export function AddTree({ onDone, initialUrl = '' }: { onDone: () => void; initialUrl?: string }) {
  const { t, colors } = useApp();
  const [stage, setStage] = useState<Stage | null>(null);
  const [error, setError] = useState('');
  const [sheet, setSheet] = useState<'link' | 'empty' | null>(initialUrl ? 'link' : null);
  const [url, setUrl] = useState(initialUrl);
  const [name, setName] = useState('');
  const [linkError, setLinkError] = useState('');

  const describe = (cause: unknown) => {
    if (cause instanceof ImportError) return t(`import.error.${cause.code}`);
    return t('import.error.unknown', { reason: cause instanceof Error ? cause.message : String(cause) });
  };

  const run = async (work: () => Promise<boolean>) => {
    setError('');
    try {
      if (await work()) onDone();
    } catch (cause) {
      setError(describe(cause));
    } finally {
      setStage(null);
    }
  };

  const store = async (bytes: Uint8Array, fileName: string) => {
    setStage('reading');
    await paint();
    const { name: found, dataset } = await readTreeFile(bytes, fileName);
    setStage('saving');
    await paint();
    await createTree(found || t('trees.untitled'), dataset, fileName);
    return true;
  };

  const fromFile = () => run(async () => {
    const file = await pickFile();
    return file ? store(file.bytes, file.name) : false;
  });

  const fromLink = () => {
    const address = normalizeTreeUrl(url);
    if (!address) {
      setLinkError(t('import.error.address'));
      return;
    }
    setSheet(null);
    void run(async () => {
      setStage('downloading');
      const { bytes, fileName } = await downloadTreeFile(address);
      return store(bytes, fileName);
    });
  };

  const startEmpty = () => {
    setSheet(null);
    void run(async () => {
      setStage('saving');
      await createTree(name.trim() || t('trees.untitled'), emptyDataset(), '');
      return true;
    });
  };

  const sample = () => run(async () => {
    setStage('sample');
    await paint();
    const tree = await createTree(t('trees.sample'), emptyDataset(), '');
    try {
      await loadSampleTree();
    } catch (cause) {
      await deleteTree(tree.id);
      throw cause;
    }
    return true;
  });

  const busy = stage != null;
  return (
    <View style={styles.root}>
      <Button icon={FileUp} label={busy ? t(`import.stage.${stage}`) : t('import.file')} onPress={fromFile} busy={busy} />
      {busy ? <Text variant="small" tone="secondary" align="center" accessibilityLiveRegion="polite">{t(`import.stage.${stage}`)}</Text>
        : <Text variant="small" tone="secondary" align="center">{t('import.formats')}</Text>}
      {error ? (
        <View accessibilityRole="alert" style={[styles.error, { backgroundColor: colors.dangerTint }]}>
          <Text tone="danger">{error}</Text>
        </View>
      ) : null}
      <View pointerEvents={busy ? 'none' : 'auto'} style={busy && styles.dim}>
        <Section>
          <Row icon={Link} title={t('import.link')} subtitle={t('import.linkHint')} onPress={() => { setLinkError(''); setSheet('link'); }} />
          <Row icon={Plus} title={t('import.empty')} subtitle={t('import.emptyHint')} onPress={() => setSheet('empty')} />
          <Row icon={Leaf} title={t('import.sample')} subtitle={t('import.sampleHint')} onPress={sample} />
        </Section>
      </View>

      <Sheet visible={sheet === 'link'} onClose={() => setSheet(null)} title={t('import.link')}>
        <SheetScroll>
          <Field
            label={t('import.address')}
            value={url}
            onChangeText={(value) => { setUrl(value); setLinkError(''); }}
            error={linkError}
            hint={downloadsAreRestricted ? t('import.addressHintWeb') : t('import.addressHint')}
            placeholder="https://"
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            onSubmitEditing={fromLink}
            returnKeyType="go"
          />
          <Button label={t('import.download')} onPress={fromLink} disabled={!url.trim()} />
        </SheetScroll>
      </Sheet>

      <Sheet visible={sheet === 'empty'} onClose={() => setSheet(null)} title={t('import.empty')}>
        <SheetScroll>
          <Field label={t('trees.name')} value={name} onChangeText={setName} placeholder={t('trees.namePlaceholder')} autoFocus onSubmitEditing={startEmpty} returnKeyType="done" />
          <Button label={t('trees.create')} onPress={startEmpty} />
        </SheetScroll>
      </Sheet>
    </View>
  );
}

export function AppMark({ size = 72 }: { size?: number }) {
  const { colors } = useApp();
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: size * 0.26, backgroundColor: colors.accent }]}>
      <Icon icon={Leaf} size={size * 0.5} color={colors.onAccent} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.lg },
  error: { padding: space.lg, borderRadius: radius.md },
  dim: { opacity: 0.5 },
  mark: { alignItems: 'center', justifyContent: 'center' },
});
