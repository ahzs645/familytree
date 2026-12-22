import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '@/components/layout';
import { AddTree } from '@/features/import/AddTree';
import { useApp } from '@/state/preferences';

/** Also the target of familytree://add-tree?url=… links. */
export default function AddTreeScreen() {
  const { t } = useApp();
  const router = useRouter();
  const { url } = useLocalSearchParams<{ url?: string }>();
  return (
    <Screen title={t('trees.add')}>
      <AddTree initialUrl={url} onDone={() => router.dismissTo('/')} />
    </Screen>
  );
}
