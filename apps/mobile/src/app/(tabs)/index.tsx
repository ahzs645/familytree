import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Icon, IconButton } from '@/components/controls';
import { CalendarHeart, ChevronDown, Heart, ListTodo, MapPin, Search, Settings, Tree, UserPlus, Users } from '@/components/icons';
import { CONTENT_WIDTH, Empty, Loading, Row, Section, TextAction } from '@/components/layout';
import { Avatar, PersonRow, personSpan } from '@/components/person';
import { Text } from '@/components/Text';
import { listAnniversaries } from '@/data/anniversaries';
import { useRecentPeople } from '@/data/recents';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { HIT, radius, space } from '@/theme/type';

export default function HomeScreen() {
  const app = useApp();
  const { t, colors, number } = app;
  const { tree, model, ready } = useTree();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const recents = useRecentPeople(tree?.id);

  const root = model.person(model.defaultPersonId());
  const upcoming = useMemo(
    () => listAnniversaries(model, new Date(), (id) => {
      const family = model.family(id);
      return family ? model.familyTitle(family, t('couple'), t('unnamed')) : '';
    }).slice(0, 4),
    [model, t],
  );
  const descendants = root ? model.descendantCount(root.id) : 0;
  const bookmarks = model.people.filter((person) => person.bookmarked).slice(0, 4);
  const openTodos = model.todos.filter((todo) => !todo.done).length;
  const recent = recents.map((id) => model.person(id)).filter((person) => person != null).slice(0, 8);
  const openPerson = (id: string) => router.push({ pathname: '/person/[id]', params: { id } });

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + space.sm }]}
    >
      <View style={styles.head}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('trees.switch', { name: tree?.name })}
          onPress={() => router.push('/trees')}
          style={({ pressed }) => [styles.treeName, pressed && { opacity: 0.6 }]}
        >
          <Text variant="title" numberOfLines={1} style={{ flexShrink: 1 }}>{tree?.name}</Text>
          <Icon icon={ChevronDown} size={22} color={colors.secondary} />
        </Pressable>
        <IconButton icon={Settings} label={t('settings.title')} onPress={() => router.push('/settings')} />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('search.placeholder')}
        onPress={() => router.navigate('/search')}
        style={[styles.search, { backgroundColor: colors.sunken }]}
      >
        <Icon icon={Search} size={20} color={colors.secondary} />
        <Text tone="secondary">{t('search.placeholder')}</Text>
      </Pressable>

      {!ready ? <Loading /> : !root ? (
        <Empty
          icon={UserPlus}
          title={t('home.emptyTitle')}
          body={t('home.emptyBody')}
          action={<Button icon={UserPlus} label={t('home.addFirst')} onPress={() => router.push('/person/edit')} />}
        />
      ) : (
        <>
          <View style={[styles.hero, { backgroundColor: colors.surface }]}>
            <Pressable accessibilityRole="button" onPress={() => openPerson(root.id)} style={styles.heroPerson}>
              <Avatar person={root} size={64} />
              <View style={{ flex: 1 }}>
                <Text variant="heading" numberOfLines={2}>{root.name}</Text>
                <Text variant="small" tone="secondary">
                  {[personSpan(root, app), descendants ? t('home.descendants', { count: descendants }) : t('home.ancestors', { count: model.ancestorCount(root.id) })].filter(Boolean).join(t('list.dot'))}
                </Text>
              </View>
            </Pressable>
            <Button icon={Tree} label={t('home.openTree')} onPress={() => router.navigate({ pathname: '/tree', params: { focus: root.id } })} />
          </View>

          <View style={styles.numbers}>
            {([
              ['people', Users, model.people.length, '/people'],
              ['families', Heart, model.families.length, '/families'],
              ['places', MapPin, model.places.length, '/places'],
            ] as const).map(([key, icon, count, href]) => (
              <Pressable
                key={key}
                accessibilityRole="button"
                onPress={() => router.navigate(href)}
                style={({ pressed }) => [styles.number, { backgroundColor: colors.surface }, pressed && { backgroundColor: colors.sunken }]}
              >
                <Icon icon={icon} size={20} color={colors.secondary} />
                <Text variant="heading">{number(count)}</Text>
                <Text variant="small" tone="secondary" numberOfLines={1}>{t(`home.${key}`)}</Text>
              </Pressable>
            ))}
          </View>

          {upcoming.length ? (
            <Section title={t('home.upcoming')} action={<TextAction label={t('seeAll')} onPress={() => router.push('/anniversaries')} />}>
              {upcoming.map((entry) => (
                <Row
                  key={entry.key}
                  icon={CalendarHeart}
                  title={entry.title}
                  subtitle={t(`anniversary.${entry.type}`, { count: entry.years })}
                  detail={entry.inDays === 0 ? t('today') : app.dayMonth(entry.month, entry.day)}
                  chevron={false}
                  titleLines={1}
                  onPress={() => (entry.personId ? openPerson(entry.personId) : router.push({ pathname: '/family/[id]', params: { id: entry.familyId! } }))}
                />
              ))}
            </Section>
          ) : null}

          {recent.length ? (
            <Section title={t('home.recent')} plain>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.recents}>
                {recent.map((person) => (
                  <Pressable key={person.id} accessibilityRole="button" accessibilityLabel={person.name} onPress={() => openPerson(person.id)} style={styles.recent}>
                    <Avatar person={person} size={56} />
                    <Text variant="small" align="center" numberOfLines={2}>{person.shortName}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </Section>
          ) : null}

          {bookmarks.length ? (
            <Section title={t('favourites.title')} action={<TextAction label={t('seeAll')} onPress={() => router.push('/favourites')} />}>
              {bookmarks.map((person) => <PersonRow key={person.id} person={person} onPress={openPerson} />)}
            </Section>
          ) : null}

          {openTodos ? (
            <Section>
              <Row icon={ListTodo} title={t('home.todos', { count: openTodos })} onPress={() => router.push('/todos')} />
            </Section>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.xl, flexGrow: 1 },
  head: { flexDirection: 'row', alignItems: 'center', marginEnd: -space.sm },
  treeName: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: HIT },
  search: { minHeight: HIT, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, marginTop: -space.md },
  hero: { borderRadius: radius.lg, padding: space.lg, gap: space.lg },
  heroPerson: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  numbers: { flexDirection: 'row', gap: space.sm },
  number: { flex: 1, borderRadius: radius.lg, padding: space.md, gap: 2, alignItems: 'flex-start' },
  bleed: { marginHorizontal: -space.lg },
  recents: { paddingHorizontal: space.lg, gap: space.md },
  recent: { width: 72, alignItems: 'center', gap: 6 },
});
