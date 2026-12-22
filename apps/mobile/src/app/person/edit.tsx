import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Field, Segmented, SwitchRow } from '@/components/controls';
import { Trash, User } from '@/components/icons';
import { Confirm, Empty, Loading, Row, Screen, Section, useGoBack } from '@/components/layout';
import { Text } from '@/components/Text';
import { createPerson, deletePerson, linkRelative, updatePerson, type PersonLink, type PersonValues, type Relation } from '@/data/edit';
import type { FamilyModel } from '@/data/family';
import { DateField } from '@/features/edit/DateField';
import { PersonPicker } from '@/features/edit/pickers';
import { useFailure } from '@/state/failure';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { space } from '@/theme/type';

type Params = { id?: string; relation?: Relation; of?: string; partner?: string; gender?: string };

export default function EditPersonScreen() {
  const params = useLocalSearchParams<Params>();
  const { ready, model } = useTree();
  if (!ready) return <Loading />;
  return <Form key={params.id ?? 'new'} params={params} model={model} />;
}

function initialValues(model: FamilyModel, params: Params): PersonValues {
  const record = params.id ? model.records.get(params.id) : undefined;
  const text = (name: string) => String(record?.fields[name]?.value ?? '');
  let lastName = text('lastName');
  if (!record && params.of && (params.relation === 'child' || params.relation === 'sibling')) {
    // A family name usually passes down; it stays editable.
    const relative = model.person(params.of);
    const from = params.relation === 'child' && relative?.sex === 'female' && params.partner ? model.person(params.partner) : relative;
    lastName = String(from?.record.fields.lastName?.value ?? '');
  }
  return {
    namePrefix: text('namePrefix'),
    firstName: text('firstName') || (!text('lastName') ? text('cached_fullName') : ''),
    nameMiddle: text('nameMiddle'),
    lastName,
    nameSuffix: text('nameSuffix'),
    gender: Number(record?.fields.gender?.value ?? params.gender ?? 2),
    isDeceased: Boolean(record?.fields.isDeceased?.value),
    isPrivate: Boolean(record?.fields.isPrivate?.value),
    isStartPerson: record ? Boolean(record.fields.isStartPerson?.value) : model.people.length === 0,
  };
}

function Form({ params, model }: { params: Params; model: FamilyModel }) {
  const { t } = useApp();
  const router = useRouter();
  const goBack = useGoBack();
  const { guard, busy, notice } = useFailure();
  const [values, setValues] = useState(() => initialValues(model, params));
  const [birth, setBirth] = useState('');
  const [death, setDeath] = useState('');
  const [problems, setProblems] = useState({ birth: false, death: false });
  const [more, setMore] = useState(Boolean(values.namePrefix || values.nameMiddle || values.nameSuffix));
  const [confirming, setConfirming] = useState(false);
  const [picking, setPicking] = useState(false);
  const person = model.person(params.id);
  const relative = model.person(params.of);
  const set = (changes: Partial<PersonValues>) => setValues((current) => ({ ...current, ...changes }));
  const exclude = useMemo(() => (params.of ? [params.of] : []), [params.of]);

  if (params.id && !person) return <Screen title=""><Empty icon={User} title={t('person.missing')} /></Screen>;

  const link: PersonLink | undefined = relative && params.relation
    ? { relation: params.relation, personId: relative.id, partnerId: params.partner } : undefined;
  const named = Boolean(values.firstName.trim() || values.lastName.trim());

  const save = async () => {
    let created = '';
    const done = await guard(async () => {
      if (person) await updatePerson(person.id, values);
      else created = await createPerson({ ...values, isDeceased: values.isDeceased || Boolean(death) }, link, { birth, death });
    });
    if (!done) return;
    if (created && !link) router.replace({ pathname: '/person/[id]', params: { id: created } });
    else goBack();
  };

  const role = params.relation === 'parent' ? 'parent' : params.relation === 'spouse' ? 'partner' : params.relation;
  const title = person ? t('person.edit') : link ? t(`person.new.${role}`, { name: relative!.name }) : t('person.add');

  const blocked = !named || problems.birth || problems.death;

  return (
    <Screen title={title} onSubmit={blocked || busy ? undefined : save} footer={<Button label={t('save')} onPress={save} busy={busy} disabled={blocked} />}>
      {link ? (
        <Section>
          <Row icon={User} title={t('person.pickExisting')} onPress={() => setPicking(true)} />
        </Section>
      ) : null}
      <View style={styles.group}>
        <Field label={t('person.firstName')} value={values.firstName} onChangeText={(firstName) => set({ firstName })} autoFocus={!person && !link} autoCapitalize="words" />
        <Field label={t('person.lastName')} value={values.lastName} onChangeText={(lastName) => set({ lastName })} autoCapitalize="words" />
        {more ? (
          <>
            <Field label={t('person.middleName')} value={values.nameMiddle} onChangeText={(nameMiddle) => set({ nameMiddle })} autoCapitalize="words" />
            <Field label={t('person.prefix')} value={values.namePrefix} onChangeText={(namePrefix) => set({ namePrefix })} />
            <Field label={t('person.suffix')} value={values.nameSuffix} onChangeText={(nameSuffix) => set({ nameSuffix })} />
          </>
        ) : <Button kind="secondary" label={t('person.moreNames')} onPress={() => setMore(true)} />}
      </View>
      <View style={styles.label}>
        <Text variant="label" tone="secondary">{t('person.sex')}</Text>
        <Segmented
          label={t('person.sex')}
          value={String(values.gender)}
          onChange={(gender) => set({ gender: Number(gender) })}
          options={[
            { value: '0', label: t('sex.male') },
            { value: '1', label: t('sex.female') },
            ...(values.gender === 3 ? [{ value: '3', label: t('sex.intersex') }] : []),
            { value: '2', label: t('sex.unknown') },
          ]}
        />
      </View>
      {!person ? (
        <View style={styles.group}>
          <DateField label={t('types.Birth')} value={birth} onChange={setBirth} onProblem={(problem) => setProblems((current) => ({ ...current, birth: problem }))} />
          {values.isDeceased ? (
            <DateField label={t('types.Death')} value={death} onChange={setDeath} onProblem={(problem) => setProblems((current) => ({ ...current, death: problem }))} />
          ) : null}
        </View>
      ) : null}
      <Section>
        <SwitchRow label={t('person.deceased')} value={values.isDeceased} onChange={(isDeceased) => set({ isDeceased })} />
        <SwitchRow label={t('person.private')} hint={t('person.privateHint')} value={values.isPrivate} onChange={(isPrivate) => set({ isPrivate })} />
        <SwitchRow label={t('person.start')} hint={t('person.startHint')} value={values.isStartPerson} onChange={(isStartPerson) => set({ isStartPerson })} />
      </Section>
      {person ? <Text variant="small" tone="secondary">{t('person.datesHint')}</Text> : null}
      {notice}
      {person ? <Button kind="danger" icon={Trash} label={t('person.delete')} onPress={() => setConfirming(true)} /> : null}

      <Confirm
        visible={confirming}
        onClose={() => setConfirming(false)}
        title={t('person.deleteTitle', { name: person?.name })}
        body={t('person.deleteBody')}
        action={t('delete')}
        danger
        busy={busy}
        onConfirm={async () => {
          const done = await guard(() => deletePerson(person!.id));
          setConfirming(false);
          if (done) router.dismissTo('/people');
        }}
      />
      {link ? (
        <PersonPicker
          visible={picking}
          onClose={() => setPicking(false)}
          title={title}
          exclude={exclude}
          onPick={async (choice) => {
            if (await guard(() => linkRelative(link.personId, choice.id, link.relation, link.partnerId))) goBack();
          }}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.lg },
  label: { gap: 6 },
});
