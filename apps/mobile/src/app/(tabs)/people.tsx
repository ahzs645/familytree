import { useDeferredValue, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Button, Chip, ChipRow, IconButton, SearchField, Segmented, SwitchRow } from '@/components/controls';
import { ArrowUpDown, Close, Filter, UserPlus, Users } from '@/components/icons';
import { Empty, Header, Loading, Sheet, SheetScroll, useWide } from '@/components/layout';
import { Text } from '@/components/Text';
import { searchPeople } from '@/data/search';
import { buildPeopleList, countFilters, NO_FILTER, type ListItem, type PeopleFilter, type PeopleSort } from '@/features/people/listing';
import { PeopleList } from '@/features/people/PeopleList';
import { PersonView } from '@/features/people/PersonView';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { space } from '@/theme/type';

const SORTS: PeopleSort[] = ['given', 'family', 'oldest', 'youngest'];

export default function PeopleScreen() {
  const app = useApp();
  const { t, colors } = app;
  const { model, ready, tree } = useTree();
  const router = useRouter();
  const wide = useWide();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<PeopleSort>('given');
  const [filter, setFilter] = useState<PeopleFilter>(NO_FILTER);
  const [sheet, setSheet] = useState(false);
  const [selected, setSelected] = useState<{ tree?: string; id: string } | null>(null);
  const deferred = useDeferredValue(query);

  const items = useMemo<ListItem[]>(() => {
    const listed = buildPeopleList(model.people, sort, filter, app);
    if (!deferred.trim()) return listed;
    const kept = new Set(listed.flatMap((item) => (item.kind === 'person' ? [item.person.id] : [])));
    return searchPeople(model, deferred, app.localization)
      .filter((person) => kept.has(person.id))
      .map((person) => ({ kind: 'person', key: person.id, person }));
  }, [model, sort, filter, deferred, app]);

  const count = items.reduce((sum, item) => sum + (item.kind === 'person' ? 1 : 0), 0);
  const filters = countFilters(filter);
  const update = (changes: Partial<PeopleFilter>) => setFilter((current) => ({ ...current, ...changes }));
  const shownId = selected?.tree === tree?.id && model.person(selected?.id) ? selected!.id : model.defaultPersonId();
  const open = (id: string) => {
    if (wide) setSelected({ tree: tree?.id, id });
    else router.push({ pathname: '/person/[id]', params: { id } });
  };

  const active: { key: string; label: string; clear: Partial<PeopleFilter> }[] = [
    ...(filter.sex ? [{ key: 'sex', label: t(`sex.${filter.sex}`), clear: { sex: null } }] : []),
    ...(filter.life ? [{ key: 'life', label: t(`people.${filter.life}`), clear: { life: null } }] : []),
    ...(filter.bookmarked ? [{ key: 'bookmarked', label: t('people.bookmarked'), clear: { bookmarked: false } }] : []),
    ...(filter.noBirth ? [{ key: 'noBirth', label: t('people.noBirth'), clear: { noBirth: false } }] : []),
    ...(filter.noParents ? [{ key: 'noParents', label: t('people.noParents'), clear: { noParents: false } }] : []),
  ];

  const list = (
    <View style={[styles.list, wide && styles.pane]}>
      <Header
        title={t('tabs.people')}
        back={false}
        large
        actions={(
          <>
            <IconButton icon={Filter} label={t('people.sortFilter')} active={filters > 0} onPress={() => setSheet(true)} />
            <IconButton icon={UserPlus} label={t('person.add')} onPress={() => router.push('/person/edit')} />
          </>
        )}
      />
      <View style={styles.search}>
        <SearchField value={query} onChange={setQuery} placeholder={t('people.search')} />
      </View>
      <ChipRow>
        <Chip icon={ArrowUpDown} label={t(`people.sort.${sort}`)} onPress={() => setSheet(true)} />
        {active.map((entry) => <Chip key={entry.key} active icon={Close} label={entry.label} onPress={() => update(entry.clear)} />)}
        <Text variant="small" tone="secondary">{t('people.count', { count })}</Text>
      </ChipRow>
      {!ready ? <Loading /> : count ? (
        <PeopleList
          items={items}
          onOpen={open}
          selectedId={wide ? shownId : null}
          showIndex={!deferred.trim() && (sort === 'given' || sort === 'family')}
        />
      ) : model.people.length ? (
        <Empty
          icon={Users}
          title={t('people.noMatch')}
          body={t('people.noMatchHint')}
          action={<Button kind="secondary" label={t('people.clear')} onPress={() => { setQuery(''); setFilter(NO_FILTER); }} />}
        />
      ) : (
        <Empty
          icon={UserPlus}
          title={t('home.emptyTitle')}
          body={t('home.emptyBody')}
          action={<Button icon={UserPlus} label={t('home.addFirst')} onPress={() => router.push('/person/edit')} />}
        />
      )}
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      {list}
      {wide && shownId ? (
        <View style={[styles.detail, { backgroundColor: colors.bg }]}>
          <PersonView key={shownId} id={shownId} onOpenPerson={open} embedded />
        </View>
      ) : null}

      <Sheet visible={sheet} onClose={() => setSheet(false)} title={t('people.sortFilter')}>
        <SheetScroll>
          <View style={styles.group}>
            <Text variant="label" tone="secondary">{t('people.sortBy')}</Text>
            <View style={styles.wrap}>
              {SORTS.map((value) => <Chip key={value} label={t(`people.sort.${value}`)} active={sort === value} onPress={() => setSort(value)} />)}
            </View>
          </View>
          <View style={styles.group}>
            <Text variant="label" tone="secondary">{t('person.sex')}</Text>
            <Segmented
              label={t('person.sex')}
              value={filter.sex ?? 'any'}
              onChange={(value) => update({ sex: value === 'any' ? null : value })}
              options={(['any', 'male', 'female', 'unknown'] as const).map((value) => ({ value, label: value === 'any' ? t('any') : t(`sex.${value}`) }))}
            />
          </View>
          <View style={styles.group}>
            <Text variant="label" tone="secondary">{t('people.life')}</Text>
            <Segmented
              label={t('people.life')}
              value={filter.life ?? 'any'}
              onChange={(value) => update({ life: value === 'any' ? null : value })}
              options={(['any', 'living', 'deceased'] as const).map((value) => ({ value, label: value === 'any' ? t('any') : t(`people.${value}`) }))}
            />
          </View>
          <View style={styles.switches}>
            <SwitchRow label={t('people.bookmarked')} value={filter.bookmarked} onChange={(bookmarked) => update({ bookmarked })} />
            <SwitchRow label={t('people.noBirth')} value={filter.noBirth} onChange={(noBirth) => update({ noBirth })} />
            <SwitchRow label={t('people.noParents')} value={filter.noParents} onChange={(noParents) => update({ noParents })} />
          </View>
          <Button label={t('people.show', { count })} onPress={() => setSheet(false)} />
        </SheetScroll>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row' },
  list: { flex: 1 },
  pane: { flex: 0, width: 400 },
  detail: { flex: 1 },
  search: { paddingHorizontal: space.lg, paddingBottom: 4 },
  group: { gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  switches: { marginHorizontal: -space.lg },
});
