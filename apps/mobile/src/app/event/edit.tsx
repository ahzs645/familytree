import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Button, Field } from '@/components/controls';
import { Trash } from '@/components/icons';
import { Loading, Row, Screen, Section, useGoBack } from '@/components/layout';
import { Avatar } from '@/components/person';
import { deleteEvent, EMPTY_EVENT, saveEvent } from '@/data/edit';
import type { FamilyModel } from '@/data/family';
import { DateField } from '@/features/edit/DateField';
import { PickerField } from '@/features/edit/PickerField';
import { PlacePicker, TypePicker } from '@/features/edit/pickers';
import { useFailure } from '@/state/failure';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { space } from '@/theme/type';

type Params = { id?: string; kind?: 'person' | 'family'; subject?: string; type?: string };

export default function EditEventScreen() {
  const params = useLocalSearchParams<Params>();
  const { ready, model } = useTree();
  if (!ready) return <Loading />;
  return <Form key={params.id ?? 'new'} params={params} model={model} />;
}

function Form({ params, model }: { params: Params; model: FamilyModel }) {
  const app = useApp();
  const { t } = app;
  const goBack = useGoBack();
  const { guard, busy, notice } = useFailure();
  const [event] = useState(() => model.events.find((entry) => entry.id === params.id));
  const kind = event?.kind ?? (params.kind === 'family' ? 'family' : 'person');
  const subjectId = event?.personId ?? event?.familyId ?? params.subject ?? '';
  const [values, setValues] = useState(() => (event ? {
    ...EMPTY_EVENT, type: event.type, date: event.date, placeId: event.placeId, description: event.description, cause: event.cause,
  } : {
    ...EMPTY_EVENT,
    type: params.type ?? (kind === 'family' ? 'Marriage' : model.eventsOf(subjectId).some((entry) => entry.type === 'Birth') ? 'Residence' : 'Birth'),
  }));
  const [problem, setProblem] = useState(false);
  const [picking, setPicking] = useState<'type' | 'place' | null>(null);
  const set = (changes: Partial<typeof values>) => setValues((current) => ({ ...current, ...changes }));
  const person = kind === 'person' ? model.person(subjectId) : undefined;
  const family = kind === 'family' ? model.family(subjectId) : undefined;

  const finish = async (work: () => Promise<unknown>) => {
    if (await guard(work)) goBack();
  };

  const save = () => finish(() => saveEvent({ ...values, id: event?.id, kind, subjectId }));

  return (
    <Screen
      title={t(event ? 'event.edit' : 'event.add')}
      footer={<Button label={t('save')} busy={busy} disabled={problem || !subjectId} onPress={save} />}
      onSubmit={problem || !subjectId || busy ? undefined : save}
    >
      <Section>
        <Row
          leading={person ? <Avatar person={person} size={36} /> : undefined}
          title={person?.name ?? (family ? model.familyTitle(family, t('couple'), t('unnamed')) : t('unnamed'))}
        />
      </Section>
      <View style={{ gap: space.lg }}>
        <PickerField label={t('event.type')} value={app.typeLabel(values.type, event?.typeLabel)} onPress={() => setPicking('type')} />
        <DateField label={t('event.date')} value={values.date} onChange={(date) => set({ date })} onProblem={setProblem} />
        <PickerField
          label={t('event.place')}
          value={values.newPlace || model.place(values.placeId)?.name || ''}
          placeholder={t('event.placeNone')}
          onPress={() => setPicking('place')}
        />
        <Field label={t('event.description')} value={values.description} onChangeText={(description) => set({ description })} multiline />
        {values.type === 'Death' || values.cause ? <Field label={t('event.cause')} value={values.cause} onChangeText={(cause) => set({ cause })} /> : null}
      </View>
      {notice}
      {event ? <Button kind="danger" icon={Trash} label={t('event.delete')} disabled={busy} onPress={() => finish(() => deleteEvent(event.id))} /> : null}

      <TypePicker visible={picking === 'type'} onClose={() => setPicking(null)} catalog={kind} value={values.type} onPick={(type) => set({ type })} />
      <PlacePicker visible={picking === 'place'} onClose={() => setPicking(null)} onPick={(choice) => set(choice)} />
    </Screen>
  );
}
