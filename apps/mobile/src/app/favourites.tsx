import { useRouter } from 'expo-router';
import { BookOpen, Heart, MapPin, Star } from '@/components/icons';
import { Empty, Loading, Row, Screen, Section } from '@/components/layout';
import { PersonRow } from '@/components/person';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';

export default function FavouritesScreen() {
  const { t } = useApp();
  const { model, ready } = useTree();
  const router = useRouter();
  const people = model.people.filter((entry) => entry.bookmarked);
  const families = model.families.filter((entry) => entry.bookmarked);
  const places = model.places.filter((entry) => entry.bookmarked);
  const sources = model.sources.filter((entry) => entry.bookmarked);
  const none = !people.length && !families.length && !places.length && !sources.length;
  return (
    <Screen title={t('favourites.title')}>
      {!ready ? <Loading /> : none ? <Empty icon={Star} title={t('favourites.empty')} body={t('favourites.emptyBody')} /> : null}
      {people.length ? (
        <Section title={t('home.people')}>
          {people.map((person) => <PersonRow key={person.id} person={person} onPress={(id) => router.push({ pathname: '/person/[id]', params: { id } })} />)}
        </Section>
      ) : null}
      {families.length ? (
        <Section title={t('home.families')}>
          {families.map((family) => <Row key={family.id} icon={Heart} title={model.familyTitle(family, t('couple'), t('unnamed'))} onPress={() => router.push({ pathname: '/family/[id]', params: { id: family.id } })} />)}
        </Section>
      ) : null}
      {places.length ? (
        <Section title={t('home.places')}>
          {places.map((place) => <Row key={place.id} icon={MapPin} title={place.name || t('places.unnamed')} onPress={() => router.push({ pathname: '/place/[id]', params: { id: place.id } })} />)}
        </Section>
      ) : null}
      {sources.length ? (
        <Section title={t('sources.title')}>
          {sources.map((source) => <Row key={source.id} icon={BookOpen} title={source.title || t('sources.untitled')} onPress={() => router.push({ pathname: '/source/[id]', params: { id: source.id } })} />)}
        </Section>
      ) : null}
    </Screen>
  );
}
