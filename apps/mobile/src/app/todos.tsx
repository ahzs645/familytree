import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Button, Field, IconButton, Segmented } from '@/components/controls';
import { Check, ListTodo, Plus } from '@/components/icons';
import { Empty, Row, Sheet, SheetScroll } from '@/components/layout';
import { ListScreen } from '@/components/ListScreen';
import { Text } from '@/components/Text';
import { deleteTodo, saveTodo, setTodoDone } from '@/data/edit';
import type { Todo } from '@/data/family';
import { latinDigits } from '@/features/edit/dates';
import { useFailure } from '@/state/failure';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { HIT, space } from '@/theme/type';

const RANK: Record<string, number> = { high: 0, normal: 1, low: 2 };

/** `open` shows one to-do, `target` starts a new one about a person. */
export default function TodosScreen() {
  const app = useApp();
  const { t, colors } = app;
  const { model } = useTree();
  const router = useRouter();
  const params = useLocalSearchParams<{ open?: string; target?: string }>();
  const { guard, notice } = useFailure();
  const [view, setView] = useState<'open' | 'done'>('open');
  const [editing, setEditing] = useState<{ id?: string } | null>(params.open ? { id: params.open } : params.target ? {} : null);
  const todos = useMemo(() => model.todos
    .filter((todo) => todo.done === (view === 'done'))
    .sort((a, b) => (RANK[a.priority.toLowerCase()] ?? 1) - (RANK[b.priority.toLowerCase()] ?? 1) || app.compare(a.title, b.title)), [model, view, app]);
  const about = (todo: Todo) => todo.targets.map((id) => model.person(id)?.name ?? model.place(id)?.name ?? model.source(id)?.title).find(Boolean);
  const target = model.person(params.target);
  const todo = model.todos.find((entry) => entry.id === editing?.id);

  return (
    <>
      <ListScreen
        title={t('todos.title')}
        actions={<IconButton icon={Plus} label={t('todos.add')} onPress={() => setEditing({})} />}
        top={(
          <View style={styles.top}>
            <Segmented label={t('todos.title')} value={view} onChange={setView} options={[{ value: 'open', label: t('todos.open') }, { value: 'done', label: t('todos.done') }]} />
            {notice}
          </View>
        )}
        data={todos}
        keyExtractor={(entry) => entry.id}
        empty={<Empty icon={ListTodo} title={t(view === 'open' ? 'todos.empty' : 'todos.emptyDone')} body={view === 'open' ? t('todos.emptyBody') : undefined} action={view === 'open' ? <Button label={t('todos.add')} icon={Plus} onPress={() => setEditing({})} /> : undefined} />}
        renderItem={({ item }) => (
          <Row
            leading={(
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: item.done }}
                accessibilityLabel={t('todos.markDone', { title: item.title })}
                onPress={() => guard(() => setTodoDone(item.id, !item.done))}
                style={styles.check}
              >
                <View style={[styles.box, { borderColor: item.done ? colors.accent : colors.secondary, backgroundColor: item.done ? colors.accent : 'transparent' }]}>
                  {item.done ? <Check size={16} color={colors.onAccent} strokeWidth={3} /> : null}
                </View>
              </Pressable>
            )}
            title={item.title || t('todos.untitled')}
            subtitle={[about(item), item.priority.toLowerCase() === 'high' ? t('todos.priority.High') : '', item.dueDate ? t('todos.due', { date: app.date(item.dueDate) }) : ''].filter(Boolean).join(t('list.dot'))}
            chevron={false}
            onPress={() => setEditing({ id: item.id })}
          />
        )}
      />
      {editing ? (
        <TodoSheet
          key={editing.id ?? 'new'}
          todo={todo}
          about={todo ? about(todo) : target?.name}
          targetId={target?.id}
          onAbout={todo && model.person(todo.targets[0]) ? () => router.push({ pathname: '/person/[id]', params: { id: todo.targets[0]! } }) : undefined}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

function TodoSheet({ todo, about, targetId, onAbout, onClose }: { todo?: Todo; about?: string; targetId?: string; onAbout?: () => void; onClose: () => void }) {
  const { t } = useApp();
  const { guard, busy, notice } = useFailure();
  const [title, setTitle] = useState(todo?.title ?? '');
  const [description, setDescription] = useState(todo?.description ?? '');
  const [priority, setPriority] = useState(todo?.priority ?? 'Normal');
  const [dueDate, setDueDate] = useState(todo?.dueDate ?? '');
  const finish = async (work: () => Promise<unknown>) => {
    if (await guard(work)) onClose();
  };
  const priorities = ['Low', 'Normal', 'High'];
  return (
    <Sheet visible onClose={onClose} title={t(todo ? 'todos.edit' : 'todos.add')}>
      <SheetScroll>
        {about ? <Row title={about} subtitle={t('todos.about')} onPress={onAbout ? () => { onClose(); onAbout(); } : undefined} /> : null}
        <Field label={t('todos.name')} value={title} onChangeText={setTitle} autoFocus={!todo} />
        <Field label={t('event.description')} value={description} onChangeText={setDescription} multiline />
        <View style={{ gap: 6 }}>
          <Text variant="label" tone="secondary">{t('todos.priorityLabel')}</Text>
          <Segmented
            label={t('todos.priorityLabel')}
            value={priority}
            onChange={setPriority}
            options={[...priorities.map((value) => ({ value, label: t(`todos.priority.${value}`) })), ...(priorities.includes(priority) ? [] : [{ value: priority, label: priority }])]}
          />
        </View>
        <Field label={t('todos.dueLabel')} value={dueDate} onChangeText={(text) => setDueDate(latinDigits(text))} placeholder="2027-01-31" />
        {notice}
        <View style={{ flexDirection: 'row', gap: space.md }}>
          {todo ? <Button kind="danger" label={t('delete')} disabled={busy} onPress={() => finish(() => deleteTodo(todo.id))} style={{ flex: 1 }} /> : null}
          <Button
            label={t('save')}
            busy={busy}
            disabled={!title.trim()}
            style={{ flex: 2 }}
            onPress={() => finish(() => saveTodo({ id: todo?.id, title, description, priority, dueDate, status: todo?.status ?? 'Open', targetId }))}
          />
        </View>
      </SheetScroll>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: space.lg, paddingBottom: space.sm, gap: space.sm },
  check: { width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center', marginStart: -space.md },
  box: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
