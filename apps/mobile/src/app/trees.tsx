import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Button, Field, IconButton } from '@/components/controls';
import { Check, Ellipsis, FolderTree, Pencil, Plus, Trash } from '@/components/icons';
import { Confirm, Row, Screen, Section, Sheet, SheetScroll } from '@/components/layout';
import { deleteTree, listTrees, openTree, renameTree, type TreeEntry } from '@/data/treeLibrary';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';

export default function Trees() {
  const { t, colors } = useApp();
  const router = useRouter();
  const { tree: current } = useTree();
  const [trees, setTrees] = useState<TreeEntry[]>([]);
  const [menu, setMenu] = useState<TreeEntry | null>(null);
  const [mode, setMode] = useState<'menu' | 'rename' | 'delete'>('menu');
  const [name, setName] = useState('');

  const refresh = useCallback(() => void listTrees().then(setTrees), []);
  useFocusEffect(refresh);

  const choose = async (entry: TreeEntry) => {
    await openTree(entry.id);
    router.dismissTo('/');
  };
  const close = () => setMenu(null);
  const rename = async () => {
    if (!menu || !name.trim()) return;
    await renameTree(menu.id, name);
    close();
    refresh();
  };
  const remove = async () => {
    if (!menu) return;
    const id = menu.id;
    close();
    await deleteTree(id);
    refresh();
  };

  return (
    <Screen title={t('trees.title')} actions={<IconButton icon={Plus} label={t('trees.add')} onPress={() => router.push('/add-tree')} />}>
      <Section>
        {trees.map((entry) => (
          <View key={entry.id}>
            <Row
              icon={entry.id === current?.id ? Check : FolderTree}
              iconColor={entry.id === current?.id ? colors.accent : undefined}
              title={entry.name}
              subtitle={t('trees.counts', { count: entry.people })}
              selected={entry.id === current?.id}
              onPress={() => choose(entry)}
              chevron={false}
              trailing={(
                <IconButton
                  icon={Ellipsis}
                  label={t('trees.options', { name: entry.name })}
                  color={colors.secondary}
                  onPress={() => { setMode('menu'); setName(entry.name); setMenu(entry); }}
                />
              )}
            />
          </View>
        ))}
      </Section>
      <Button kind="secondary" icon={Plus} label={t('trees.add')} onPress={() => router.push('/add-tree')} />

      <Sheet visible={menu != null && mode === 'menu'} onClose={close} title={menu?.name ?? ''}>
        <SheetScroll style={{ paddingHorizontal: 8 }}>
          <View>
            <Row icon={Pencil} title={t('trees.rename')} chevron={false} onPress={() => setMode('rename')} />
            <Row icon={Trash} tone="danger" title={t('trees.delete')} chevron={false} onPress={() => setMode('delete')} />
          </View>
        </SheetScroll>
      </Sheet>
      <Sheet visible={menu != null && mode === 'rename'} onClose={close} title={t('trees.rename')}>
        <SheetScroll>
          <Field label={t('trees.name')} value={name} onChangeText={setName} autoFocus onSubmitEditing={rename} />
          <Button label={t('save')} onPress={rename} disabled={!name.trim()} />
        </SheetScroll>
      </Sheet>
      <Confirm
        visible={menu != null && mode === 'delete'}
        onClose={close}
        title={t('trees.deleteTitle', { name: menu?.name })}
        body={t('trees.deleteBody')}
        action={t('delete')}
        danger
        onConfirm={remove}
      />
    </Screen>
  );
}
