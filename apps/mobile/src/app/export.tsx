import { useState } from 'react';
import { View } from 'react-native';
import { exportBackup, exportFileBaseName } from '@core/backup.js';
import { buildGedcom } from '@core/gedcomExport.js';
import { Button, Segmented } from '@/components/controls';
import { Share } from '@/components/icons';
import { Screen, Section } from '@/components/layout';
import { Text } from '@/components/Text';
import { shareFile } from '@/platform/files';
import { useFailure } from '@/state/failure';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { space } from '@/theme/type';

type Living = 'all' | 'details' | 'omit';

export default function ExportScreen() {
  const { t, preferences } = useApp();
  const { tree } = useTree();
  const { guard, notice } = useFailure();
  const [living, setLiving] = useState<Living>(preferences.hideLiving ? 'details' : 'all');
  const [working, setWorking] = useState<'gedcom' | 'backup' | null>(null);

  const run = async (kind: 'gedcom' | 'backup') => {
    setWorking(kind);
    await new Promise((resolve) => setTimeout(resolve, 50));
    await guard(async () => {
      const base = exportFileBaseName({ treeName: tree?.name ?? '', fallback: 'family-tree' }) as string;
      if (kind === 'gedcom') {
        const text = await buildGedcom({ hideLiving: living !== 'all', hideLivingDetailsOnly: living === 'details' }) as unknown as string;
        await shareFile(`${base}.ged`, text, 'text/plain', t('export.gedcom'));
      } else {
        const backup = await exportBackup();
        await shareFile(`${base}-backup.json`, JSON.stringify({ ...backup, treeName: tree?.name }), 'application/json', t('export.backup'));
      }
    });
    setWorking(null);
  };

  return (
    <Screen title={t('export.title')}>
      <Section title={t('export.gedcom')}>
        <View style={{ padding: space.lg, gap: space.lg }}>
          <Text tone="secondary">{t('export.gedcomBody')}</Text>
          <View style={{ gap: 6 }}>
            <Text variant="label">{t('export.living')}</Text>
            <Segmented label={t('export.living')} value={living} onChange={setLiving} options={(['all', 'details', 'omit'] as const).map((value) => ({ value, label: t(`export.${value}`) }))} />
            <Text variant="small" tone="secondary">{t(`export.${living}Hint`)}</Text>
          </View>
          <Button icon={Share} label={t('export.share')} busy={working === 'gedcom'} disabled={working != null} onPress={() => run('gedcom')} />
        </View>
      </Section>
      <Section title={t('export.backup')}>
        <View style={{ padding: space.lg, gap: space.lg }}>
          <Text tone="secondary">{t('export.backupBody')}</Text>
          <Button icon={Share} label={t('export.share')} busy={working === 'backup'} disabled={working != null} onPress={() => run('backup')} />
        </View>
      </Section>
      {notice}
    </Screen>
  );
}
