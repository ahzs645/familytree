import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import { BookOpen } from '@/components/icons';
import { Empty, Row } from '@/components/layout';
import { ListScreen } from '@/components/ListScreen';
import type { Source } from '@/data/family';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';

export default function SourcesScreen() {
  const app = useApp();
  const { t } = app;
  const { model } = useTree();
  const router = useRouter();
  const sources = useMemo(() => [...model.sources].sort((a, b) => app.compare(a.title, b.title)), [model, app]);
  // Files often hold many sources under one title; whom they are for tells them apart.
  const about = (source: Source) => {
    for (const target of source.targets) {
      const event = model.events.find((entry) => entry.id === target);
      const family = model.family(target) ?? model.family(event?.familyId);
      const name = (model.person(target) ?? model.person(event?.personId))?.name ?? (family && model.familyTitle(family, t('couple'), t('unnamed')));
      if (name) return name;
    }
    return '';
  };
  return (
    <ListScreen
      title={t('sources.title')}
      data={sources}
      keyExtractor={(source) => source.id}
      empty={<Empty icon={BookOpen} title={t('sources.empty')} body={t('sources.emptyBody')} />}
      renderItem={({ item }) => (
        <Row
          icon={BookOpen}
          title={item.title || t('sources.untitled')}
          subtitle={[about(item), app.date(item.date), item.targets.length ? t('sources.cited', { count: item.targets.length }) : ''].filter(Boolean).join(t('list.dot'))}
          onPress={() => router.push({ pathname: '/source/[id]', params: { id: item.id } })}
        />
      )}
    />
  );
}
