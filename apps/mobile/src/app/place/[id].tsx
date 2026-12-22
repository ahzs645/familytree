import { useMemo } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { IconButton } from '@/components/controls';
import { Calendar, MapPin, Star } from '@/components/icons';
import { Empty, Loading, Row, Screen, Section } from '@/components/layout';
import { Avatar } from '@/components/person';
import { setBookmarked } from '@/data/edit';
import { PlacesMap } from '@/features/places/PlacesMap';
import { located } from '../places';
import { useFailure } from '@/state/failure';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { radius } from '@/theme/type';

export default function PlaceScreen() {
  const app = useApp();
  const { t, colors } = app;
  const { id } = useLocalSearchParams<{ id: string }>();
  const { model, ready } = useTree();
  const router = useRouter();
  const { guard, notice } = useFailure();
  const place = model.place(id);
  const point = useMemo(() => (place ? located([place]) : []), [place]);
  if (!ready) return <Loading />;
  if (!place) return <Screen title={t('home.places')}><Empty icon={MapPin} title={t('places.missing')} /></Screen>;
  const events = [...place.events].sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999));
  return (
    <Screen
      title={place.name || t('places.unnamed')}
      actions={<IconButton icon={Star} active={place.bookmarked} label={t(place.bookmarked ? 'person.unbookmark' : 'person.bookmark')} onPress={() => guard(() => setBookmarked(id, !place.bookmarked))} />}
    >
      {point.length ? (
        <View style={{ height: 220, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.sunken }}><PlacesMap places={point} /></View>
      ) : null}
      {notice}
      <Section title={t('events.title')}>
        {events.map((event) => {
          const person = model.person(event.personId);
          const family = model.family(event.familyId);
          return (
            <Row
              key={event.id}
              icon={Calendar}
              leading={person ? <Avatar person={person} size={36} /> : undefined}
              title={person?.name ?? (family ? model.familyTitle(family, t('couple'), t('unnamed')) : t('unnamed'))}
              subtitle={[app.typeLabel(event.type, event.typeLabel), person?.masked ? '' : app.date(event.date)].filter(Boolean).join(t('list.dot'))}
              onPress={() => router.push(person ? { pathname: '/person/[id]', params: { id: person.id } } : { pathname: '/family/[id]', params: { id: event.familyId ?? '' } })}
            />
          );
        })}
        {!events.length ? <Row icon={Calendar} title={t('places.noEvents')} /> : null}
      </Section>
    </Screen>
  );
}
