import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SearchField, Segmented } from '@/components/controls';
import { matchesSearchText } from '@core/i18n.js';
import { MapPin } from '@/components/icons';
import { Empty, Row, Screen } from '@/components/layout';
import { ListScreen } from '@/components/ListScreen';
import { Text } from '@/components/Text';
import type { Place } from '@/data/family';
import type { MapPlace } from '@/features/places/mapStyle';
import { PlacesMap } from '@/features/places/PlacesMap';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { radius, space } from '@/theme/type';

export const located = (places: Place[]): MapPlace[] => places.flatMap((place) => (
  place.latitude != null && place.longitude != null
    ? [{ id: place.id, name: place.name, latitude: place.latitude, longitude: place.longitude, count: place.events.length }] : []
));

export default function PlacesScreen() {
  const app = useApp();
  const { t, colors } = app;
  const { model } = useTree();
  const router = useRouter();
  const [view, setView] = useState<'list' | 'map'>('list');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const places = useMemo(() => [...model.places]
    .filter((place) => !query.trim() || matchesSearchText(place.name, query, app.localization as never))
    .sort((a, b) => app.compare(a.name, b.name)), [model, query, app]);
  const mapped = useMemo(() => located(model.places), [model]);
  const place = model.place(selected);

  const row = (item: Place) => (
    <Row
      icon={MapPin}
      title={item.name || t('places.unnamed')}
      subtitle={t('places.events', { count: item.events.length })}
      onPress={() => router.push({ pathname: '/place/[id]', params: { id: item.id } })}
    />
  );
  const toggle = (
    <View style={styles.toggle}>
      <Segmented label={t('places.view')} value={view} onChange={setView} options={(['list', 'map'] as const).map((value) => ({ value, label: t(`places.${value}`) }))} />
      {view === 'list' && model.places.length > 6 ? <SearchField value={query} onChange={setQuery} placeholder={t('event.placeSearch')} /> : null}
    </View>
  );

  if (view === 'list') {
    return <ListScreen title={t('home.places')} top={toggle} data={places} keyExtractor={(item) => item.id} renderItem={({ item }) => row(item)} empty={<Empty icon={MapPin} title={t('places.empty')} body={t('places.emptyBody')} />} />;
  }
  return (
    <Screen title={t('home.places')} scroll={false}>
      {toggle}
      {mapped.length ? (
        <View style={{ flex: 1, backgroundColor: colors.sunken }}>
          <PlacesMap places={mapped} selectedId={selected} onSelect={setSelected} />
          <View pointerEvents="box-none" style={styles.overlay}>
            {place ? <View style={[styles.card, { backgroundColor: colors.surface }]}>{row(place)}</View>
              : mapped.length < model.places.length ? (
                <View style={[styles.card, styles.note, { backgroundColor: colors.surface }]}>
                  <Text variant="small" tone="secondary">{t('places.located', { count: mapped.length, total: model.places.length })}</Text>
                </View>
              ) : null}
          </View>
        </View>
      ) : <Empty icon={MapPin} title={t('places.noCoordinates')} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  toggle: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md, width: '100%', maxWidth: 760, alignSelf: 'center' },
  overlay: { position: 'absolute', top: space.md, start: space.md, end: space.md, alignItems: 'center' },
  card: { width: '100%', maxWidth: 480, borderRadius: radius.lg, overflow: 'hidden' },
  note: { padding: space.md, width: 'auto' },
});
