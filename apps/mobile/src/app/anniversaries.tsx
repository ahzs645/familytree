import { useMemo } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { CalendarHeart } from '@/components/icons';
import { Empty, Row } from '@/components/layout';
import { ListScreen } from '@/components/ListScreen';
import { Avatar } from '@/components/person';
import { Text } from '@/components/Text';
import { listAnniversaries, type Anniversary } from '@/data/anniversaries';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { space } from '@/theme/type';

type Item = { key: string; month?: string; entry?: Anniversary };

export default function AnniversariesScreen() {
  const app = useApp();
  const { t } = app;
  const { model } = useTree();
  const router = useRouter();
  const items = useMemo(() => {
    const out: Item[] = [];
    let current = '';
    const entries = listAnniversaries(model, new Date(), (id) => model.familyTitle(model.family(id)!, t('couple'), t('unnamed')));
    for (const entry of entries) {
      const key = `${entry.month}`;
      if (key !== current) {
        out.push({ key: `month:${out.length}`, month: app.month(entry.month) });
        current = key;
      }
      out.push({ key: entry.key, entry });
    }
    return out;
  }, [model, app, t]);
  return (
    <ListScreen
      title={t('anniversary.title')}
      data={items}
      keyExtractor={(item) => item.key}
      getItemType={(item) => (item.month ? 'month' : 'entry')}
      empty={<Empty icon={CalendarHeart} title={t('anniversary.empty')} body={t('anniversary.emptyBody')} />}
      renderItem={({ item }) => {
        if (!item.entry) {
          return <View style={{ paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: 4 }}><Text variant="heading" accessibilityRole="header">{item.month}</Text></View>;
        }
        const { entry } = item;
        const person = model.person(entry.personId);
        return (
          <Row
            icon={CalendarHeart}
            leading={person ? <Avatar person={person} size={40} /> : undefined}
            title={entry.title}
            titleLines={1}
            subtitle={t(`anniversary.${entry.type}`, { count: entry.years })}
            detail={entry.inDays === 0 ? t('today') : app.dayMonth(entry.month, entry.day)}
            chevron={false}
            onPress={() => router.push(person ? { pathname: '/person/[id]', params: { id: person.id } } : { pathname: '/family/[id]', params: { id: entry.familyId ?? '' } })}
          />
        );
      }}
    />
  );
}
