import { useRouter } from 'expo-router';
import {
  BookOpen, Calendar, CalendarHeart, ChartColumn, FolderTree, Heart, ListTodo, MapPin, Route, Settings, Share, Star, type LucideIcon,
} from '@/components/icons';
import { Row, Screen, Section } from '@/components/layout';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';

export default function MoreScreen() {
  const { t, number } = useApp();
  const { model, tree } = useTree();
  const router = useRouter();
  const groups: { title: string; items: { icon: LucideIcon; label: string; href: string; count?: number; subtitle?: string }[] }[] = [
    {
      title: t('more.records'),
      items: [
        { icon: Heart, label: t('home.families'), href: '/families', count: model.families.length },
        { icon: Calendar, label: t('events.title'), href: '/events', count: model.events.length },
        { icon: MapPin, label: t('home.places'), href: '/places', count: model.places.length },
        { icon: BookOpen, label: t('sources.title'), href: '/sources', count: model.sources.length },
      ],
    },
    {
      title: t('more.explore'),
      items: [
        { icon: Route, label: t('relationship.title'), href: '/relationship' },
        { icon: CalendarHeart, label: t('anniversary.title'), href: '/anniversaries' },
        { icon: ChartColumn, label: t('statistics.title'), href: '/statistics' },
      ],
    },
    {
      title: t('more.yours'),
      items: [
        { icon: Star, label: t('favourites.title'), href: '/favourites' },
        { icon: ListTodo, label: t('todos.title'), href: '/todos', count: model.todos.filter((todo) => !todo.done).length || undefined },
      ],
    },
    {
      title: t('more.tree'),
      items: [
        { icon: FolderTree, label: t('trees.title'), href: '/trees', subtitle: tree?.name },
        { icon: Share, label: t('export.title'), href: '/export' },
        { icon: Settings, label: t('settings.title'), href: '/settings' },
      ],
    },
  ];
  return (
    <Screen title={t('tabs.more')} back={false} large>
      {groups.map((group) => (
        <Section key={group.title} title={group.title}>
          {group.items.map((item) => (
            <Row key={item.href} icon={item.icon} title={item.label} subtitle={item.subtitle} detail={item.count != null ? number(item.count) : undefined} onPress={() => router.push(item.href as never)} />
          ))}
        </Section>
      ))}
    </Screen>
  );
}
