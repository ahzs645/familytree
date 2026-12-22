import { useDeferredValue, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { matchesSearchText } from '@core/i18n.js';
import { SearchField } from '@/components/controls';
import { BookOpen, Calendar, Heart, MapPin, Search } from '@/components/icons';
import { CONTENT_WIDTH, Empty, Header, Loading, Row, Section, TextAction } from '@/components/layout';
import { PersonRow } from '@/components/person';
import { useRecentPeople } from '@/data/recents';
import { searchPeople } from '@/data/search';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { space } from '@/theme/type';

const FEW = 8;

export default function SearchScreen() {
  const app = useApp();
  const { t, colors, localization } = app;
  const { model, ready, tree } = useTree();
  const router = useRouter();
  const recents = useRecentPeople(tree?.id);
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const wanted = useDeferredValue(query.trim());

  const found = useMemo(() => {
    if (!wanted) return null;
    const matches = (text: string) => Boolean(text) && matchesSearchText(text, wanted, localization as never);
    return {
      people: searchPeople(model, wanted, localization),
      families: model.families.filter((family) => family.partners.length && matches(model.familyTitle(family, ' ', ''))).slice(0, FEW),
      places: model.places.filter((place) => matches(place.name)).slice(0, FEW),
      sources: model.sources.filter((source) => matches(source.title)).slice(0, FEW),
      events: model.events.filter((event) => matches([event.description, app.typeLabel(event.type, event.typeLabel)].join(' '))).slice(0, FEW),
    };
  }, [model, wanted, localization, app]);

  const openPerson = (id: string) => router.push({ pathname: '/person/[id]', params: { id } });
  const recent = recents.map((id) => model.person(id)).filter((person) => person != null);
  const nothing = found && !Object.values(found).some((list) => list.length);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header title={t('tabs.search')} back={false} large />
      <View style={styles.field}>
        <SearchField value={query} onChange={(value) => { setQuery(value); setAll(false); }} placeholder={t('search.placeholder')} />
      </View>
      {!ready ? <Loading /> : (
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.page}>
          {!found ? (recent.length ? (
            <Section title={t('home.recent')}>
              {recent.map((person) => <PersonRow key={person.id} person={person} onPress={openPerson} />)}
            </Section>
          ) : <Empty icon={Search} title={t('search.title')} body={t('search.body')} />) : null}
          {nothing ? <Empty icon={Search} title={t('search.nothing', { query: wanted })} body={t('search.nothingHint')} /> : null}
          {found?.people.length ? (
            <Section
              title={t('home.people')}
              action={found.people.length > FEW && !all ? <TextAction label={t('search.all', { count: found.people.length })} onPress={() => setAll(true)} /> : null}
            >
              {found.people.slice(0, all ? 200 : FEW).map((person) => <PersonRow key={person.id} person={person} onPress={openPerson} />)}
            </Section>
          ) : null}
          {found?.families.length ? (
            <Section title={t('home.families')}>
              {found.families.map((family) => (
                <Row key={family.id} icon={Heart} title={model.familyTitle(family, t('couple'), t('unnamed'))} subtitle={t('families.children', { count: family.children.length })} onPress={() => router.push({ pathname: '/family/[id]', params: { id: family.id } })} />
              ))}
            </Section>
          ) : null}
          {found?.places.length ? (
            <Section title={t('home.places')}>
              {found.places.map((place) => (
                <Row key={place.id} icon={MapPin} title={place.name} subtitle={t('places.events', { count: place.events.length })} onPress={() => router.push({ pathname: '/place/[id]', params: { id: place.id } })} />
              ))}
            </Section>
          ) : null}
          {found?.sources.length ? (
            <Section title={t('sources.title')}>
              {found.sources.map((source) => <Row key={source.id} icon={BookOpen} title={source.title} onPress={() => router.push({ pathname: '/source/[id]', params: { id: source.id } })} />)}
            </Section>
          ) : null}
          {found?.events.length ? (
            <Section title={t('events.title')}>
              {found.events.map((event) => (
                <Row
                  key={event.id}
                  icon={Calendar}
                  title={app.typeLabel(event.type, event.typeLabel)}
                  subtitle={[model.person(event.personId)?.name, app.date(event.date), event.description].filter(Boolean).join(t('list.dot'))}
                  onPress={() => router.push({ pathname: '/event/edit', params: { id: event.id } })}
                />
              ))}
            </Section>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: space.lg, paddingBottom: space.sm },
  page: { width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xxl, gap: space.xl, flexGrow: 1 },
});
