import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { Chip, ChipRow } from '@/components/controls';
import { Calendar } from '@/components/icons';
import { Empty, Row } from '@/components/layout';
import { ListScreen } from '@/components/ListScreen';
import { Avatar } from '@/components/person';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';

export default function EventsScreen() {
  const app = useApp();
  const { t, number } = app;
  const { model } = useTree();
  const router = useRouter();
  const [type, setType] = useState<string | null>(null);
  const types = useMemo(() => {
    const counts = new Map<string, { count: number; label: string }>();
    for (const event of model.events) {
      const entry = counts.get(event.type) ?? { count: 0, label: app.typeLabel(event.type, event.typeLabel) };
      entry.count += 1;
      counts.set(event.type, entry);
    }
    return [...counts].sort((a, b) => b[1].count - a[1].count);
  }, [model, app]);
  const events = useMemo(() => model.events
    .filter((event) => (!type || event.type === type) && !model.person(event.personId)?.masked)
    .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999)), [model, type]);

  return (
    <ListScreen
      title={t('events.title')}
      top={types.length > 1 ? (
        <ChipRow>
          <Chip label={t('events.all')} active={!type} onPress={() => setType(null)} />
          {types.map(([id, { label, count }]) => <Chip key={id} label={`${label} ${number(count)}`} active={type === id} onPress={() => setType(type === id ? null : id)} />)}
        </ChipRow>
      ) : null}
      data={events}
      keyExtractor={(event) => event.id}
      empty={<Empty icon={Calendar} title={t('events.empty')} body={t('events.emptyBody')} />}
      renderItem={({ item }) => {
        const person = model.person(item.personId);
        const family = model.family(item.familyId);
        return (
          <Row
            icon={Calendar}
            leading={person ? <Avatar person={person} size={40} /> : undefined}
            title={person?.name ?? (family ? model.familyTitle(family, t('couple'), t('unnamed')) : t('unnamed'))}
            titleLines={1}
            subtitle={[app.typeLabel(item.type, item.typeLabel), app.date(item.date), model.place(item.placeId)?.name].filter(Boolean).join(t('list.dot'))}
            onPress={() => router.push({ pathname: '/event/edit', params: { id: item.id } })}
          />
        );
      }}
    />
  );
}
