import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { matchesSearchText } from '@core/i18n.js';
import { FAMILY_EVENT_TYPES, PERSON_EVENT_TYPES, PERSON_FACT_TYPES } from '@core/catalogs.js';
import { SearchField } from '@/components/controls';
import { Check, MapPin, Plus, User } from '@/components/icons';
import { Empty, Row, Sheet } from '@/components/layout';
import { PersonRow } from '@/components/person';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { searchPeople } from '@/data/search';
import type { Person } from '@/data/family';
import { space } from '@/theme/type';

function PickerShell({ visible, onClose, title, query, setQuery, placeholder, children }: {
  visible: boolean; onClose: () => void; title: string; query: string; setQuery: (value: string) => void; placeholder: string; children: React.ReactNode;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title} tall>
      <View style={styles.search}><SearchField value={query} onChange={setQuery} placeholder={placeholder} /></View>
      <View style={styles.list}>{children}</View>
    </Sheet>
  );
}

export function PersonPicker({ visible, onClose, onPick, title, exclude }: {
  visible: boolean; onClose: () => void; onPick: (person: Person) => void; title: string; exclude?: readonly string[];
}) {
  const app = useApp();
  const { model } = useTree();
  const [query, setQuery] = useState('');
  const people = useMemo(() => {
    if (!visible) return [];
    const found = searchPeople(model, query, app.localization).filter((person) => !exclude?.includes(person.id));
    return query.trim() ? found : [...found].sort((a, b) => Number(b.named) - Number(a.named) || app.compare(a.sortName, b.sortName));
  }, [visible, model, query, exclude, app]);
  return (
    <PickerShell visible={visible} onClose={onClose} title={title} query={query} setQuery={setQuery} placeholder={app.t('people.search')}>
      <FlashList
        data={people}
        keyExtractor={(person) => person.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => <PersonRow person={item} onPress={() => { onPick(item); setQuery(''); onClose(); }} />}
        ListEmptyComponent={<Empty icon={User} title={app.t('people.noMatch')} />}
      />
    </PickerShell>
  );
}

export function PlacePicker({ visible, onClose, onPick }: {
  visible: boolean; onClose: () => void; onPick: (choice: { placeId: string | null; newPlace: string }) => void;
}) {
  const app = useApp();
  const { t } = app;
  const { model } = useTree();
  const [query, setQuery] = useState('');
  const wanted = query.trim();
  const places = useMemo(() => [...model.places]
    .filter((place) => !wanted || matchesSearchText(place.name, wanted, app.localization as never))
    .sort((a, b) => b.events.length - a.events.length || app.compare(a.name, b.name)), [model, wanted, app]);
  const pick = (choice: { placeId: string | null; newPlace: string }) => {
    onPick(choice);
    setQuery('');
    onClose();
  };
  return (
    <PickerShell visible={visible} onClose={onClose} title={t('event.place')} query={query} setQuery={setQuery} placeholder={t('event.placeSearch')}>
      <FlashList
        data={places}
        keyExtractor={(place) => place.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={wanted
          ? <Row icon={Plus} title={t('event.placeCreate', { name: wanted })} chevron={false} onPress={() => pick({ placeId: null, newPlace: wanted })} />
          : <Row title={t('event.placeNone')} chevron={false} onPress={() => pick({ placeId: null, newPlace: '' })} />}
        renderItem={({ item }) => (
          <Row icon={MapPin} title={item.name || t('places.unnamed')} subtitle={item.events.length ? t('places.events', { count: item.events.length }) : undefined} chevron={false} onPress={() => pick({ placeId: item.id, newPlace: '' })} />
        )}
      />
    </PickerShell>
  );
}

const CATALOG = { person: PERSON_EVENT_TYPES, family: FAMILY_EVENT_TYPES, fact: PERSON_FACT_TYPES } as const;

export function TypePicker({ visible, onClose, onPick, catalog, value }: {
  visible: boolean; onClose: () => void; onPick: (type: string) => void; catalog: keyof typeof CATALOG; value: string;
}) {
  const app = useApp();
  const { t } = app;
  const [query, setQuery] = useState('');
  const types = useMemo(() => {
    const all = (CATALOG[catalog] as { id: string; label: string; common?: boolean }[]).map((type) => ({ ...type, name: app.typeLabel(type.id, type.label) }));
    return all
      .filter((type) => !query.trim() || matchesSearchText(`${type.name} ${type.label}`, query, app.localization as never))
      .sort((a, b) => Number(Boolean(b.common)) - Number(Boolean(a.common)) || app.compare(a.name, b.name));
  }, [catalog, query, app]);
  return (
    <PickerShell visible={visible} onClose={onClose} title={t('event.type')} query={query} setQuery={setQuery} placeholder={t('event.typeSearch')}>
      <FlashList
        data={types}
        keyExtractor={(type) => type.id}
        extraData={value}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <Row
            title={item.name}
            icon={item.id === value ? Check : undefined}
            selected={item.id === value}
            chevron={false}
            onPress={() => { onPick(item.id); setQuery(''); onClose(); }}
          />
        )}
      />
    </PickerShell>
  );
}

const styles = StyleSheet.create({
  search: { paddingHorizontal: space.xl, paddingBottom: space.sm },
  list: { flex: 1, paddingHorizontal: space.sm },
});
