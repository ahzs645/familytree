import { useState } from 'react';
import { View } from 'react-native';
import { Button, Field } from '@/components/controls';
import { Sheet, SheetScroll } from '@/components/layout';
import { deleteRecord, saveFact, saveNote } from '@/data/edit';
import { useFailure } from '@/state/failure';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { latinDigits } from './dates';
import { PickerField } from './PickerField';
import { TypePicker } from './pickers';

function Actions({ onSave, onDelete, disabled, busy }: { onSave: () => void; onDelete?: () => void; disabled?: boolean; busy: boolean }) {
  const { t } = useApp();
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      {onDelete ? <Button kind="danger" label={t('delete')} onPress={onDelete} disabled={busy} style={{ flex: 1 }} /> : null}
      <Button label={t('save')} onPress={onSave} disabled={disabled} busy={busy} style={{ flex: 2 }} />
    </View>
  );
}

export function FactSheet({ personId, factId, visible, onClose }: { personId: string; factId?: string; visible: boolean; onClose: () => void }) {
  const app = useApp();
  const { t } = app;
  const { model } = useTree();
  const fact = model.factsOf(personId).find((entry) => entry.id === factId);
  const { guard, busy, notice } = useFailure();
  const [type, setType] = useState(fact?.type || 'Clan');
  const [value, setValue] = useState(fact?.value ?? '');
  const [date, setDate] = useState(fact?.date ?? '');
  const [picking, setPicking] = useState(false);
  const finish = async (work: () => Promise<unknown>) => {
    if (await guard(work)) onClose();
  };
  return (
    <>
      <Sheet visible={visible && !picking} onClose={onClose} title={t(fact ? 'person.editFact' : 'person.addFact')}>
        <SheetScroll>
          <PickerField label={t('event.type')} value={app.typeLabel(type, fact?.typeLabel)} onPress={() => setPicking(true)} />
          <Field label={t('person.factValue')} value={value} onChangeText={setValue} />
          <Field label={t('event.date')} value={date} onChangeText={(text) => setDate(latinDigits(text))} hint={date && app.date(date) !== date ? app.date(date) : t('date.example')} />
          {notice}
          <Actions
            busy={busy}
            disabled={!value.trim()}
            onSave={() => finish(() => saveFact(personId, { id: fact?.id, type, value, date }))}
            onDelete={fact ? () => finish(() => deleteRecord(fact.id)) : undefined}
          />
        </SheetScroll>
      </Sheet>
      <TypePicker visible={visible && picking} catalog="fact" value={type} onClose={() => setPicking(false)} onPick={setType} />
    </>
  );
}

export function NoteSheet({ personId, noteId, visible, onClose }: { personId: string; noteId?: string; visible: boolean; onClose: () => void }) {
  const { t } = useApp();
  const { model } = useTree();
  const note = model.notesOf(personId).find((entry) => entry.recordName === noteId);
  const { guard, busy, notice } = useFailure();
  const [text, setText] = useState(String(note?.fields.text?.value ?? ''));
  const finish = async (work: () => Promise<unknown>) => {
    if (await guard(work)) onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={t(note ? 'person.editNote' : 'person.addNote')}>
      <SheetScroll>
        <Field label={t('person.note')} value={text} onChangeText={setText} multiline autoFocus />
        {notice}
        <Actions
          busy={busy}
          disabled={!text.trim()}
          onSave={() => finish(() => saveNote(personId, { id: note?.recordName, text }))}
          onDelete={note ? () => finish(() => deleteRecord(note.recordName)) : undefined}
        />
      </SheetScroll>
    </Sheet>
  );
}
