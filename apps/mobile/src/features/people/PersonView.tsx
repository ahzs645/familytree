import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Icon, IconButton } from '@/components/controls';
import { BookOpen, Calendar, FileText, ListTodo, Pencil, Plus, Route, Star, Tree, User, UserPlus } from '@/components/icons';
import { CONTENT_WIDTH, Empty, Header, Row, Section, Sheet, SheetScroll, TextAction } from '@/components/layout';
import { Avatar, PersonRow, personSpan } from '@/components/person';
import { Text } from '@/components/Text';
import { setBookmarked } from '@/data/edit';
import type { Family, LifeEvent, Person } from '@/data/family';
import { rememberPerson } from '@/data/recents';
import { FactSheet, NoteSheet } from '@/features/edit/DetailSheets';
import { MediaStrip } from '@/features/people/MediaStrip';
import { useFailure } from '@/state/failure';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { radius, space } from '@/theme/type';

type EditTarget = { kind: 'fact' | 'note'; id?: string } | null;

export function PersonView({ id, onOpenPerson, embedded }: { id: string; onOpenPerson: (id: string) => void; embedded?: boolean }) {
  const app = useApp();
  const { t, colors } = app;
  const { model } = useTree();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { guard, notice } = useFailure();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<EditTarget>(null);
  const person = model.person(id);
  const known = person != null;

  useEffect(() => {
    if (known) void rememberPerson(id);
  }, [id, known]);

  if (!person) {
    return (
      <View style={{ flex: 1 }}>
        {embedded ? null : <Header title="" />}
        <Empty icon={User} title={t('person.missing')} />
      </View>
    );
  }

  const parents = model.parentFamilies(id);
  const unions = model.ownFamilies(id);
  const siblings = model.siblings(id);
  const events = lifeOf(person, unions, model.eventsOf.bind(model));
  const facts = person.masked ? [] : model.factsOf(id);
  const notes = person.masked ? [] : model.notesOf(id);
  const names = model.alternateNamesOf(id);
  const sources = model.sourcesOf(id);
  const todos = model.todosOf(id);
  const media = person.masked ? [] : model.mediaOf(id);
  const span = personSpan(person, app);

  const openFamily = (family: Family) => router.push({ pathname: '/family/[id]', params: { id: family.id } });
  const openEvent = (event: LifeEvent) => router.push({
    pathname: '/event/edit',
    params: { id: event.id, kind: event.kind, subject: event.personId ?? event.familyId ?? '' },
  });
  const addEvent = () => router.push({ pathname: '/event/edit', params: { kind: 'person', subject: id } });

  const actions = (
    <>
      <IconButton
        icon={Star}
        label={t(person.bookmarked ? 'person.unbookmark' : 'person.bookmark')}
        active={person.bookmarked}
        onPress={() => guard(() => setBookmarked(id, !person.bookmarked))}
      />
      <IconButton icon={Pencil} label={t('edit')} onPress={() => router.push({ pathname: '/person/edit', params: { id } })} />
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Header title="" back={!embedded} actions={actions} />
      <ScrollView contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + space.xxl }]}>
        <View style={styles.hero}>
          <Avatar person={person} size={88} />
          <View style={styles.heroText}>
            <Text variant="title" align="center" accessibilityRole="header" selectable>{person.name}</Text>
            {person.lineage && person.named && person.lineage !== person.name ? (
              <Text variant="label" weight="regular" tone="secondary" align="center" numberOfLines={3}>{person.lineage}</Text>
            ) : null}
            <Text variant="label" weight="regular" tone="secondary" align="center">
              {[t(`sex.${person.sex}`), span].filter(Boolean).join(t('list.dot'))}
            </Text>
          </View>
          <View style={styles.actions}>
            <Button
              icon={Tree}
              label={t('person.inTree')}
              onPress={() => router.navigate({ pathname: '/tree', params: { focus: id } })}
              style={styles.action}
            />
            <Button
              kind="secondary"
              icon={Route}
              label={t('person.relationship')}
              onPress={() => router.push({ pathname: '/relationship', params: { from: id } })}
              style={styles.action}
            />
          </View>
        </View>
        {notice}

        <Section title={t('person.family')} action={<TextAction label={t('person.addRelative')} onPress={() => setAdding(true)} />}>
          {parents.map((family) => family.partners.map((parent) => (
            <Relative key={`${family.id}:${parent}`} person={model.person(parent)!} role={parentRole(model.person(parent)!)} onOpen={onOpenPerson} />
          )))}
          {unions.map((family) => {
            const partner = model.partnerIn(family, id);
            return (
              <View key={family.id} style={unions.length > 1 && styles.union}>
                {partner
                  ? <Relative person={partner} role="partner" onOpen={onOpenPerson} note={family.marriage ? t('person.married', { date: app.date(family.marriage) }) : undefined} />
                  : unions.length > 1 ? <Row icon={User} title={t('person.unknownPartner')} /> : null}
                {family.children.map((child) => (
                  <Relative
                    key={child}
                    person={model.person(child)!}
                    role={family.otherChildren.has(child) ? 'otherChild' : 'child'}
                    onOpen={onOpenPerson}
                    indent={Boolean(partner) || unions.length > 1}
                  />
                ))}
                {unions.length > 1 || partner ? (
                  <Pressable accessibilityRole="button" onPress={() => openFamily(family)} style={({ pressed }) => [styles.familyLink, pressed && { opacity: 0.6 }]}>
                    <Text variant="label" tone="accent">{t('person.openFamily')}</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
          {siblings.map((sibling) => <Relative key={sibling.id} person={sibling} role="sibling" onOpen={onOpenPerson} />)}
          {!parents.length && !unions.length && !siblings.length ? (
            <Row icon={UserPlus} title={t('person.noFamily')} onPress={() => setAdding(true)} chevron={false} />
          ) : null}
        </Section>

        <Section title={t('person.life')} action={<TextAction label={t('add')} onPress={addEvent} />}>
          {person.masked ? <Row icon={Calendar} title={t('person.masked')} /> : events.length ? (
            <Timeline events={events} onOpen={openEvent} />
          ) : <Row icon={Plus} title={t('person.addEvent')} chevron={false} onPress={addEvent} />}
        </Section>

        {!person.masked ? (
          <Section title={t('person.facts')} action={<TextAction label={t('add')} onPress={() => setEditing({ kind: 'fact' })} />}>
            {names.map((name) => (
              <Row key={name.recordName} title={String(name.fields.name?.value ?? '')} subtitle={app.typeLabel(String(name.fields.conclusionType?.value ?? 'Other'))} />
            ))}
            {facts.map((fact) => (
              <Row
                key={fact.id}
                title={fact.value || app.typeLabel(fact.type, fact.typeLabel)}
                subtitle={[fact.value ? app.typeLabel(fact.type, fact.typeLabel) : '', app.date(fact.date)].filter(Boolean).join(t('list.dot'))}
                onPress={() => setEditing({ kind: 'fact', id: fact.id })}
              />
            ))}
            {!names.length && !facts.length ? <Row icon={Plus} title={t('person.addFact')} chevron={false} onPress={() => setEditing({ kind: 'fact' })} /> : null}
          </Section>
        ) : null}

        {!person.masked ? (
          <Section title={t('person.notes')} action={<TextAction label={t('add')} onPress={() => setEditing({ kind: 'note' })} />}>
            {notes.map((note) => (
              <Row
                key={note.recordName}
                titleLines={12}
                title={String(note.fields.text?.value ?? note.fields.note?.value ?? '')}
                onPress={() => setEditing({ kind: 'note', id: note.recordName })}
              />
            ))}
            {!notes.length ? <Row icon={FileText} title={t('person.addNote')} chevron={false} onPress={() => setEditing({ kind: 'note' })} /> : null}
          </Section>
        ) : null}

        {media.length ? <MediaStrip media={media} /> : null}

        {sources.length ? (
          <Section title={t('sources.title')}>
            {sources.map((source) => (
              <Row
                key={source.id}
                icon={BookOpen}
                title={source.title || t('sources.untitled')}
                subtitle={app.date(source.date)}
                onPress={() => router.push({ pathname: '/source/[id]', params: { id: source.id } })}
              />
            ))}
          </Section>
        ) : null}

        <Section title={t('todos.title')} action={<TextAction label={t('add')} onPress={() => router.push({ pathname: '/todos', params: { target: id } })} />}>
          {todos.length ? todos.map((todo) => (
            <Row
              key={todo.id}
              icon={ListTodo}
              title={todo.title || t('todos.untitled')}
              subtitle={todo.done ? t('todos.done') : undefined}
              onPress={() => router.push({ pathname: '/todos', params: { open: todo.id } })}
            />
          )) : <Row icon={ListTodo} title={t('todos.addFor')} chevron={false} onPress={() => router.push({ pathname: '/todos', params: { target: id } })} />}
        </Section>
      </ScrollView>

      <AddRelative person={person} unions={unions} visible={adding} onClose={() => setAdding(false)} />
      <FactSheet key={`fact:${editing?.id ?? 'new'}:${editing?.kind}`} personId={id} factId={editing?.id} visible={editing?.kind === 'fact'} onClose={() => setEditing(null)} />
      <NoteSheet key={`note:${editing?.id ?? 'new'}:${editing?.kind}`} personId={id} noteId={editing?.id} visible={editing?.kind === 'note'} onClose={() => setEditing(null)} />
    </View>
  );
}

const parentRole = (person: Person) => (person.sex === 'male' ? 'father' : person.sex === 'female' ? 'mother' : 'parent');

function Relative({ person, role, onOpen, indent, note }: { person: Person; role: string; onOpen: (id: string) => void; indent?: boolean; note?: string }) {
  const app = useApp();
  const gendered = person.sex === 'unknown' ? role : `${role}.${person.sex}`;
  const label = role === 'father' || role === 'mother' || role === 'parent' ? app.t(`role.${role}`) : app.t(`role.${gendered.includes('.') ? gendered : `${role}.unknown`}`);
  return (
    <View style={indent && styles.indent}>
      <PersonRow person={person} onPress={onOpen} subtitle={[label, note ?? personSpan(person, app)].filter(Boolean).join(app.t('list.dot'))} trailing="chevron" />
    </View>
  );
}

/** A person's own events together with those of their marriages, by date. */
function lifeOf(person: Person, unions: Family[], eventsOf: (id: string) => LifeEvent[]): LifeEvent[] {
  const events = [...eventsOf(person.id), ...unions.flatMap((family) => eventsOf(family.id))];
  const place = (event: LifeEvent) => (event.type === 'Birth' ? -1 : ['Death', 'Burial', 'Funeral', 'Cremation'].includes(event.type) ? 1 : 0);
  return events
    .map((event, index) => ({ event, index }))
    .sort((a, b) => (
      place(a.event) - place(b.event) || (a.event.year ?? 9999) - (b.event.year ?? 9999) || a.index - b.index
    ))
    .map(({ event }) => event);
}

function Timeline({ events, onOpen }: { events: LifeEvent[]; onOpen: (event: LifeEvent) => void }) {
  const app = useApp();
  const { colors } = app;
  const { model } = useTree();
  return (
    <View style={styles.timeline}>
      {events.map((event, index) => {
        const label = app.typeLabel(event.type, event.typeLabel);
        const detail = [app.date(event.date), model.place(event.placeId)?.name].filter(Boolean).join(app.t('list.dot'));
        return (
          <Pressable
            key={event.id}
            accessibilityRole="button"
            onPress={() => onOpen(event)}
            style={({ pressed }) => [styles.event, pressed && { backgroundColor: colors.sunken }]}
          >
            <View style={styles.rail}>
              <View style={[styles.line, { backgroundColor: index === 0 ? 'transparent' : colors.hairline }]} />
              <View style={[styles.dot, { backgroundColor: event.kind === 'family' ? colors.bands[1] : colors.accent }]} />
              <View style={[styles.line, styles.lineRest, { backgroundColor: index === events.length - 1 ? 'transparent' : colors.hairline }]} />
            </View>
            <View style={styles.eventText}>
              <Text weight="medium">{label}</Text>
              {detail ? <Text variant="small" tone="secondary">{detail}</Text> : null}
              {event.description ? <Text variant="small" tone="secondary" numberOfLines={3}>{event.description}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function AddRelative({ person, unions, visible, onClose }: { person: Person; unions: Family[]; visible: boolean; onClose: () => void }) {
  const { t } = useApp();
  const { model } = useTree();
  const router = useRouter();
  const go = (relation: string, gender: number, partnerId?: string) => {
    onClose();
    router.push({ pathname: '/person/edit', params: { relation, of: person.id, gender: String(gender), ...(partnerId ? { partner: partnerId } : {}) } });
  };
  const partners = unions.map((family) => model.partnerIn(family, person.id)).filter((partner) => partner != null);
  const spouseGender = person.sex === 'male' ? 1 : person.sex === 'female' ? 0 : 2;
  return (
    <Sheet visible={visible} onClose={onClose} title={t('person.addRelative')}>
      <SheetScroll style={{ paddingHorizontal: 8 }}>
        <View>
          {!person.fatherId ? <Row icon={UserPlus} title={t('role.father')} onPress={() => go('parent', 0)} /> : null}
          {!person.motherId ? <Row icon={UserPlus} title={t('role.mother')} onPress={() => go('parent', 1)} /> : null}
          <Row icon={UserPlus} title={t(spouseGender === 1 ? 'role.partner.female' : spouseGender === 0 ? 'role.partner.male' : 'role.partner.unknown')} onPress={() => go('spouse', spouseGender)} />
          {partners.length > 1 ? partners.flatMap((partner) => [
            <Row key={`s${partner.id}`} icon={UserPlus} title={t('role.child.male')} subtitle={t('person.withPartner', { name: partner.name })} onPress={() => go('child', 0, partner.id)} />,
            <Row key={`d${partner.id}`} icon={UserPlus} title={t('role.child.female')} subtitle={t('person.withPartner', { name: partner.name })} onPress={() => go('child', 1, partner.id)} />,
          ]) : (
            <>
              <Row icon={UserPlus} title={t('role.child.male')} onPress={() => go('child', 0, partners[0]?.id)} />
              <Row icon={UserPlus} title={t('role.child.female')} onPress={() => go('child', 1, partners[0]?.id)} />
            </>
          )}
          <Row icon={UserPlus} title={t('role.sibling.male')} onPress={() => go('sibling', 0)} />
          <Row icon={UserPlus} title={t('role.sibling.female')} onPress={() => go('sibling', 1)} />
        </View>
      </SheetScroll>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: space.lg, gap: space.xl },
  hero: { alignItems: 'center', gap: space.md },
  heroText: { alignItems: 'center', gap: 2, maxWidth: 520 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm, width: '100%', maxWidth: 480 },
  action: { flex: 1, paddingHorizontal: space.md },
  union: { paddingBottom: space.xs },
  indent: { paddingStart: space.xl },
  familyLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.lg },
  timeline: { paddingVertical: space.sm },
  event: { flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg },
  rail: { width: 16, alignItems: 'center' },
  line: { width: 2, height: 18 },
  lineRest: { flex: 1, height: undefined },
  dot: { width: 10, height: 10, borderRadius: radius.full },
  eventText: { flex: 1, paddingVertical: 10, minHeight: 52 },
});
