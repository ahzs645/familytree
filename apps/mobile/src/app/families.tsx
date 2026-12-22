import { useDeferredValue, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { matchesSearchText } from '@core/i18n.js';
import { SearchField } from '@/components/controls';
import { Heart } from '@/components/icons';
import { Empty, Row } from '@/components/layout';
import { ListScreen } from '@/components/ListScreen';
import { Avatar } from '@/components/person';
import type { Family } from '@/data/family';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { space } from '@/theme/type';

export default function FamiliesScreen() {
  const app = useApp();
  const { t } = app;
  const { model } = useTree();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const wanted = useDeferredValue(query.trim());
  const families = useMemo(() => model.families
    .map((family) => ({ family, title: model.familyTitle(family, t('couple'), t('families.noParents')) }))
    .filter(({ title }) => !wanted || matchesSearchText(title, wanted, app.localization as never))
    .sort((a, b) => Number(b.family.partners.length > 0) - Number(a.family.partners.length > 0) || app.compare(a.title, b.title)), [model, wanted, app, t]);

  return (
    <ListScreen
      title={t('home.families')}
      top={<View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}><SearchField value={query} onChange={setQuery} placeholder={t('people.search')} /></View>}
      data={families}
      keyExtractor={({ family }) => family.id}
      empty={<Empty icon={Heart} title={wanted ? t('people.noMatch') : t('families.empty')} body={wanted ? undefined : t('families.emptyBody')} />}
      renderItem={({ item: { family, title } }) => (
        <Row
          leading={<Partners family={family} />}
          title={title}
          subtitle={[t('families.children', { count: family.children.length }), family.marriage && app.date(family.marriage)].filter(Boolean).join(t('list.dot'))}
          onPress={() => router.push({ pathname: '/family/[id]', params: { id: family.id } })}
        />
      )}
    />
  );
}

function Partners({ family }: { family: Family }) {
  const { model } = useTree();
  return (
    <View style={{ width: 60, flexDirection: 'row', justifyContent: 'center' }}>
      {family.partners.slice(0, 2).map((id, index) => (
        <View key={id} style={index ? { marginStart: -8 } : undefined}><Avatar person={model.person(id)!} size={34} /></View>
      ))}
    </View>
  );
}
