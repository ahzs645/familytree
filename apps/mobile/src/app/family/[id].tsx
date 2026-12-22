import { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, IconButton } from '@/components/controls';
import { Calendar, Close, Heart, Plus, Star, Trash, UserPlus } from '@/components/icons';
import { Confirm, Empty, Loading, Row, Screen, Section, TextAction, useGoBack } from '@/components/layout';
import { PersonRow } from '@/components/person';
import { deleteFamily, removeFromFamily, setBookmarked } from '@/data/edit';
import type { Person } from '@/data/family';
import { useFailure } from '@/state/failure';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';

export default function FamilyScreen() {
  const app = useApp();
  const { t } = app;
  const { id } = useLocalSearchParams<{ id: string }>();
  const { model, ready } = useTree();
  const router = useRouter();
  const goBack = useGoBack();
  const { guard, notice, busy } = useFailure();
  const [removing, setRemoving] = useState<Person | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);
  const family = model.family(id);

  if (!ready) return <Loading />;
  if (!family) return <Screen title={t('families.one')}><Empty icon={Heart} title={t('families.missing')} /></Screen>;

  const events = model.eventsOf(id);
  const partners = family.partners.map((partner) => model.person(partner)!);
  const anchor = partners[0];
  const open = (person: string) => router.push({ pathname: '/person/[id]', params: { id: person } });
  const addChild = () => anchor && router.push({
    pathname: '/person/edit', params: { relation: 'child', of: anchor.id, ...(partners[1] ? { partner: partners[1].id } : {}) },
  });
  const addPartner = () => {
    if (anchor) router.push({ pathname: '/person/edit', params: { relation: 'spouse', of: anchor.id, gender: anchor.sex === 'male' ? '1' : anchor.sex === 'female' ? '0' : '2' } });
  };
  const member = (person: Person) => (editing
    ? <Row key={person.id} title={person.name} trailing={<IconButton icon={Close} label={t('families.remove', { name: person.name })} onPress={() => setRemoving(person)} />} />
    : <PersonRow key={person.id} person={person} onPress={open} trailing="chevron" />);

  return (
    <Screen
      title={t('families.one')}
      actions={<IconButton icon={Star} active={family.bookmarked} label={t(family.bookmarked ? 'person.unbookmark' : 'person.bookmark')} onPress={() => guard(() => setBookmarked(id, !family.bookmarked))} />}
    >
      <Section title={t('families.partners')} action={<TextAction label={t(editing ? 'done' : 'edit')} onPress={() => setEditing(!editing)} />}>
        {partners.map(member)}
        {partners.length === 1 ? <Row icon={UserPlus} title={t('families.addPartner')} chevron={false} onPress={addPartner} /> : null}
        {!partners.length ? <Row icon={Heart} title={t('families.noParents')} /> : null}
      </Section>
      <Section title={t('families.childrenTitle')}>
        {family.children.map((child) => member(model.person(child)!))}
        {anchor ? <Row icon={UserPlus} title={t('families.addChild')} chevron={false} onPress={addChild} /> : null}
      </Section>
      <Section title={t('events.title')}>
        {events.map((event) => (
          <Row
            key={event.id}
            icon={Calendar}
            title={app.typeLabel(event.type, event.typeLabel)}
            subtitle={[app.date(event.date), model.place(event.placeId)?.name].filter(Boolean).join(t('list.dot'))}
            onPress={() => router.push({ pathname: '/event/edit', params: { id: event.id } })}
          />
        ))}
        {!events.length && family.marriage ? <Row icon={Heart} title={app.typeLabel('Marriage')} subtitle={app.date(family.marriage)} /> : null}
        <Row icon={Plus} title={t('event.add')} chevron={false} onPress={() => router.push({ pathname: '/event/edit', params: { kind: 'family', subject: id } })} />
      </Section>
      {notice}
      {editing ? <Button kind="danger" icon={Trash} label={t('families.delete')} onPress={() => setDeleting(true)} /> : null}

      <Confirm
        visible={removing != null}
        onClose={() => setRemoving(null)}
        title={t('families.removeTitle', { name: removing?.name })}
        body={t('families.removeBody')}
        action={t('families.removeAction')}
        danger
        busy={busy}
        onConfirm={async () => {
          await guard(() => removeFromFamily(id, removing!.id));
          setRemoving(null);
        }}
      />
      <Confirm
        visible={deleting}
        onClose={() => setDeleting(false)}
        title={t('families.deleteTitle')}
        body={t('families.deleteBody')}
        action={t('delete')}
        danger
        busy={busy}
        onConfirm={async () => {
          const done = await guard(() => deleteFamily(id));
          setDeleting(false);
          if (done) goBack();
        }}
      />
    </Screen>
  );
}
