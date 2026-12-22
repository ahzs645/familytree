import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { IconButton } from '@/components/controls';
import { BookOpen, FileText, Star } from '@/components/icons';
import { Empty, Loading, Row, Screen, Section } from '@/components/layout';
import { PersonRow } from '@/components/person';
import { Text } from '@/components/Text';
import { setBookmarked } from '@/data/edit';
import { useFailure } from '@/state/failure';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { space } from '@/theme/type';

const FIELDS = ['author', 'publication', 'agency', 'place', 'sourceReferenceNumber'] as const;

export default function SourceScreen() {
  const app = useApp();
  const { t } = app;
  const { id } = useLocalSearchParams<{ id: string }>();
  const { model, ready } = useTree();
  const router = useRouter();
  const { guard, notice } = useFailure();
  const source = model.source(id);
  if (!ready) return <Loading />;
  if (!source) return <Screen title={t('sources.title')}><Empty icon={BookOpen} title={t('sources.missing')} /></Screen>;
  const details = FIELDS.map((name) => [name, String(source.record.fields[name]?.value ?? '').trim()] as const).filter(([, value]) => value && !value.includes('---'));
  return (
    <Screen
      title={source.title || t('sources.untitled')}
      actions={<IconButton icon={Star} active={source.bookmarked} label={t(source.bookmarked ? 'person.unbookmark' : 'person.bookmark')} onPress={() => guard(() => setBookmarked(id, !source.bookmarked))} />}
    >
      {notice}
      {source.date || details.length ? (
        <Section>
          {source.date ? <Row title={app.date(source.date)} subtitle={t('event.date')} /> : null}
          {details.map(([name, value]) => <Row key={name} title={value} subtitle={t(`sources.${name}`)} titleLines={4} />)}
        </Section>
      ) : null}
      {source.text ? (
        <Section title={t('sources.text')}><View style={{ padding: space.lg }}><Text selectable>{source.text}</Text></View></Section>
      ) : null}
      <Section title={t('sources.citedBy')}>
        {source.targets.map((target) => {
          const event = model.events.find((entry) => entry.id === target);
          const person = model.person(target) ?? model.person(event?.personId);
          const family = model.family(target) ?? model.family(event?.familyId);
          if (person) return <PersonRow key={target} person={person} trailing="chevron" subtitle={event ? app.typeLabel(event.type, event.typeLabel) : undefined} onPress={(person_) => router.push({ pathname: '/person/[id]', params: { id: person_ } })} />;
          if (family) return <Row key={target} title={model.familyTitle(family, t('couple'), t('unnamed'))} onPress={() => router.push({ pathname: '/family/[id]', params: { id: family.id } })} />;
          return null;
        })}
        {!source.targets.length ? <Row icon={FileText} title={t('sources.notCited')} /> : null}
      </Section>
    </Screen>
  );
}
