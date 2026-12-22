import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { findRelationshipPaths } from '@core/relationshipPath.js';
import { Button, IconButton } from '@/components/controls';
import { ArrowDown, ArrowUpDown, Plus, Route } from '@/components/icons';
import { Empty, Loading, Screen, Section } from '@/components/layout';
import { Avatar, personSpan } from '@/components/person';
import { Text } from '@/components/Text';
import type { Person } from '@/data/family';
import { PersonPicker } from '@/features/edit/pickers';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { radius, space } from '@/theme/type';

interface Path {
  id: string;
  label: string;
  bloodlineOnly: boolean;
  steps: { recordName: string; edgeFromPrev: 'parent' | 'child' | 'spouse' | 'self' | null }[];
}

export default function RelationshipScreen() {
  const app = useApp();
  const { t, localization } = app;
  const { model, ready } = useTree();
  const router = useRouter();
  const params = useLocalSearchParams<{ from?: string; to?: string }>();
  const [from, setFrom] = useState(params.from ?? model.defaultPersonId());
  const [to, setTo] = useState<string | null>(params.to ?? null);
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const [result, setResult] = useState<{ key: string; paths: Path[] } | null>(null);
  const [index, setIndex] = useState(0);

  const a = model.person(from ?? model.defaultPersonId());
  const b = model.person(to);
  const key = a && b ? `${a.id}|${b.id}|${localization.locale}` : '';

  useEffect(() => {
    if (!a || !b) return undefined;
    let cancelled = false;
    // Long chains exist in tribal trees; a blood line is looked for first
    // because it is what people mean by "how are we related".
    void (async () => {
      const options = { maxPaths: 4, maxDepth: 24, localization };
      const blood = await findRelationshipPaths(a.id, b.id, { ...options, bloodlineOnly: true } as never) as unknown as { paths: Path[] };
      const any = await findRelationshipPaths(a.id, b.id, options as never) as unknown as { paths: Path[] };
      const paths = [...blood.paths, ...any.paths].filter((path, i, all) => all.findIndex((other) => other.id === path.id) === i);
      if (cancelled) return;
      setIndex(0);
      setResult({ key, paths: paths.sort((p, q) => p.steps.length - q.steps.length).slice(0, 4) });
    })();
    return () => {
      cancelled = true;
    };
  }, [key, model]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = result?.key === key ? result : null;
  const path = current?.paths[index];
  if (!ready) return <Loading />;

  return (
    <Screen title={t('relationship.title')}>
      <View style={styles.pair}>
        <Slot person={a} placeholder={t('relationship.first')} onPress={() => setPicking('from')} />
        <IconButton icon={ArrowUpDown} label={t('relationship.swap')} disabled={!a || !b} onPress={() => { setFrom(b?.id ?? null); setTo(a?.id ?? null); }} />
        <Slot person={b} placeholder={t('relationship.second')} onPress={() => setPicking('to')} />
      </View>

      {!a || !b ? <Empty icon={Route} title={t('relationship.choose')} body={t('relationship.chooseBody')} />
        : !current ? <Loading label={t('relationship.searching')} />
          : !path ? <Empty icon={Route} title={t('relationship.none')} body={t('relationship.noneBody')} />
            : (
              <>
                <Answer path={path} first={a} second={b} />
                {current.paths.length > 1 ? (
                  <Button kind="secondary" icon={Route} label={t('relationship.other', { at: index + 1, total: current.paths.length })} onPress={() => setIndex((index + 1) % current.paths.length)} />
                ) : null}
                <Section title={t('relationship.path')}>
                  <View style={styles.path}>
                    {path.steps.map((step, i) => {
                      const person = model.person(step.recordName);
                      if (!person) return null;
                      return (
                        <View key={step.recordName}>
                          {i ? <Step edge={step.edgeFromPrev as 'parent'} person={person} /> : null}
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => router.push({ pathname: '/person/[id]', params: { id: person.id } })}
                            style={({ pressed }) => [styles.person, pressed && { opacity: 0.6 }]}
                          >
                            <Avatar person={person} size={44} />
                            <View style={styles.text}>
                              <Text weight="medium" numberOfLines={2}>{person.name}</Text>
                              {personSpan(person, app) ? <Text variant="small" tone="secondary">{personSpan(person, app)}</Text> : null}
                            </View>
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                </Section>
              </>
            )}

      <PersonPicker
        visible={picking != null}
        onClose={() => setPicking(null)}
        title={t(picking === 'from' ? 'relationship.first' : 'relationship.second')}
        onPick={(person) => (picking === 'from' ? setFrom(person.id) : setTo(person.id))}
      />
    </Screen>
  );
}

function Answer({ path, first, second }: { path: Path; first: Person; second: Person }) {
  const { t, colors } = useApp();
  return (
    <View style={[styles.answer, { backgroundColor: colors.accentTint }]}>
      <Text variant="title" align="center">{path.label}</Text>
      <Text tone="secondary" align="center">{t('relationship.sentence', { second: second.shortName, first: first.shortName })}</Text>
      <Text variant="small" tone="secondary" align="center">
        {[t(path.bloodlineOnly ? 'relationship.blood' : 'relationship.marriage'), t('relationship.steps', { count: path.steps.length - 1 })].join(t('list.dot'))}
      </Text>
    </View>
  );
}

function Step({ edge, person }: { edge: 'parent' | 'child' | 'spouse'; person: Person }) {
  const { t, colors } = useApp();
  const role = edge === 'parent'
    ? `role.${person.sex === 'male' ? 'father' : person.sex === 'female' ? 'mother' : 'parent'}`
    : `role.${edge === 'spouse' ? 'partner' : 'child'}.${person.sex}`;
  return (
    <View style={styles.step}>
      <View style={styles.stepIcon}><ArrowDown size={16} color={colors.secondary} /></View>
      <Text variant="small" tone="secondary">{t(role)}</Text>
    </View>
  );
}

function Slot({ person, placeholder, onPress }: { person?: Person; placeholder: string; onPress: () => void }) {
  const { colors } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[placeholder, person?.name].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.slot, { backgroundColor: pressed ? colors.sunken : colors.surface }]}
    >
      {person ? <Avatar person={person} size={56} /> : <View style={[styles.blank, { backgroundColor: colors.sunken }]}><Plus size={24} color={colors.secondary} /></View>}
      <Text variant="label" align="center" numberOfLines={2} tone={person ? 'text' : 'secondary'}>{person?.name ?? placeholder}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  slot: { flex: 1, minHeight: 132, borderRadius: radius.lg, padding: space.md, alignItems: 'center', justifyContent: 'center', gap: space.sm },
  blank: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  answer: { borderRadius: radius.lg, padding: space.xl, gap: 4 },
  path: { padding: space.lg },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  text: { flex: 1 },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 4 },
  stepIcon: { width: 44, alignItems: 'center' },
});
