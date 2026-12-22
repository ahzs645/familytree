/**
 * Lineages: a person and everyone descended from them, through either parent or
 * only through fathers or mothers. Saved as a definition, so it can be worked
 * out again as the tree grows, and turned into a person group when wanted.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { GitFork, Plus, UsersRound } from 'lucide-react';
import { PersonPicker } from '../components/charts/PersonPicker.jsx';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PaneCard, PaneField, PaneGrid, PaneRow, PaneRows, RecordPane } from '../components/editors/RecordPane.jsx';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Input } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useActivePerson } from '../contexts/ActivePersonContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { confirmDelete } from '../lib/confirmDelete.js';
import { defaultPersonId } from '../lib/defaultPerson.js';
import { formatInteger } from '../lib/i18n.js';
import {
  applyLineageAsPersonGroup,
  calculateLineageAssignments,
  deleteLineageDefinition,
  listLineageDefinitions,
  saveLineageDefinition,
} from '../lib/lineageTracking.js';
import { localizeNoName } from '../lib/personDisplayName.js';
import { findStartPerson, listAllPersons } from '../lib/treeQuery.js';

const TYPES = ['all', 'patrilineal', 'matrilineal'];
const FORM_FIELDS = ['name', 'rootPersonId', 'type', 'description'];

const toForm = (definition) => Object.fromEntries(FORM_FIELDS.map((field) => [field, definition[field] || '']));

export default function Lineages() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const { recordName: activePersonId } = useActivePerson();
  const [persons, setPersons] = useState([]);
  const [startPersonId, setStartPersonId] = useState('');
  const [definitions, setDefinitions] = useState(null);
  // A saved definition's id, 'new' for one not saved yet, or null.
  const [activeId, setActiveId] = useState(null);
  const [form, setForm] = useState(null);
  const [people, setPeople] = useState(null);
  const [status, setStatus] = useState('');

  const active = definitions?.find((item) => item.id === activeId) || null;
  const dirty = active ? FORM_FIELDS.some((field) => (active[field] || '') !== form?.[field]) : undefined;

  useEffect(() => {
    let cancelled = false;
    Promise.all([listAllPersons(), listLineageDefinitions(), findStartPerson()]).then(([list, saved, start]) => {
      if (cancelled) return;
      setPersons(list);
      setStartPersonId(start?.recordName || '');
      setDefinitions(saved);
      if (saved[0]) open(saved[0]);
    });
    return () => { cancelled = true; };
  }, []);

  const rootPersonId = form?.rootPersonId;
  const type = form?.type;
  useEffect(() => {
    if (!rootPersonId) { setPeople([]); return undefined; }
    let cancelled = false;
    calculateLineageAssignments({ rootPersonId, type }).then((next) => { if (!cancelled) setPeople(next); });
    return () => { cancelled = true; };
  }, [rootPersonId, type]);

  function open(definition) {
    setActiveId(definition.id);
    setForm(toForm(definition));
    setStatus('');
  }

  const create = () => {
    setActiveId('new');
    setForm({ name: '', rootPersonId: defaultPersonId(persons, activePersonId, startPersonId), type: 'all', description: '' });
    setStatus('');
  };

  const personName = useCallback((id) => {
    const person = persons.find((item) => item.recordName === id);
    return person ? localizeNoName(person.fullName) : '';
  }, [persons]);

  const save = async () => {
    const name = form.name.trim() || t('lineages.descendantsOf', { name: personName(form.rootPersonId) });
    const saved = await saveLineageDefinition({ ...form, name, id: active?.id });
    setDefinitions(await listLineageDefinitions());
    setActiveId(saved.id);
    setForm(toForm(saved));
    setStatus(t('common.saved'));
    return saved;
  };

  const makeGroup = async () => {
    const saved = await save();
    const result = await applyLineageAsPersonGroup({
      ...saved,
      description: saved.description || t('lineages.groupDescription', { name: personName(saved.rootPersonId) }),
    });
    setStatus(t('lineages.groupMade', { count: result.assignments.length, name: saved.name }));
  };

  const remove = async () => {
    if (!(await confirmDelete(modal, t('lineages.deleteConfirm'), { title: t('lineages.deleteTitle'), okLabel: t('common.delete') }))) return;
    await deleteLineageDefinition(active.id);
    const rest = await listLineageDefinitions();
    setDefinitions(rest);
    if (rest[0]) open(rest[0]);
    else setActiveId(null);
  };

  const typeOptions = useMemo(() => TYPES.map((value) => ({ value, label: t(`lineages.types.${value}`) })), [t]);

  if (!definitions) return <p className="p-10 text-muted-foreground">{t('common.loading')}</p>;

  if (!definitions.length && activeId !== 'new') {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title={t('nav.lineages')} />
        <EmptyState
          icon={GitFork}
          title={t('lineages.emptyTitle')}
          description={t('lineages.emptyBody')}
          action={{ label: t('lineages.new'), onClick: create, icon: Plus, disabled: persons.length === 0 }}
        />
      </div>
    );
  }

  const set = (field) => (value) => setForm((current) => ({ ...current, [field]: value }));

  return (
    <MasterDetailList
      title={t('nav.lineages')}
      items={activeId === 'new' ? [{ ...form, id: 'new', name: form.name || t('lineages.new') }, ...definitions] : definitions}
      activeId={activeId}
      onPick={(id) => { if (id !== 'new') open(definitions.find((item) => item.id === id)); }}
      openRequest={activeId === 'new' ? 'new' : null}
      searchText={(item) => `${item.name} ${item.description || ''} ${personName(item.rootPersonId)}`}
      placeholder={t('lineages.search')}
      primaryAction={{ label: t('lineages.new'), icon: Plus, onClick: create }}
      renderRow={(item) => <ListRowText title={item.name} meta={[personName(item.rootPersonId), t(`lineages.types.${item.type}`)]} />}
      detail={form ? (
        <RecordPane
          title={active?.name || t('lineages.new')}
          meta={active ? null : t('lineages.notSaved')}
          status={status}
          dirty={dirty}
          onSave={save}
          canSave={Boolean(form.rootPersonId)}
          onDelete={active ? remove : null}
          menuItems={[{ label: t('lineages.makeGroup'), icon: UsersRound, onClick: makeGroup, disabled: !people?.length }]}
        >
          <PaneCard>
            <PaneGrid>
              <PaneField label={t('lineages.startsWith')}>
                <PersonPicker className="max-w-none" ariaLabel={t('lineages.startsWith')} persons={persons} value={form.rootPersonId} onChange={set('rootPersonId')} />
              </PaneField>
              <PaneField label={t('lineages.through')}>
                <Select className="w-full" ariaLabel={t('lineages.through')} value={form.type} onChange={set('type')} options={typeOptions} />
              </PaneField>
              <PaneField label={t('reports.terms.name')}>
                <Input
                  dir="auto"
                  value={form.name}
                  placeholder={form.rootPersonId ? t('lineages.descendantsOf', { name: personName(form.rootPersonId) }) : undefined}
                  onChange={(event) => set('name')(event.target.value)}
                />
              </PaneField>
              <PaneField label={t('reports.terms.description')}>
                <Input dir="auto" value={form.description} onChange={(event) => set('description')(event.target.value)} />
              </PaneField>
            </PaneGrid>
          </PaneCard>
          <PaneCard title={t('lineages.people', { count: people?.length || 0, total: formatInteger(people?.length || 0, localization) })}>
            <PaneRows
              key={`${rootPersonId}-${type}`}
              items={people || []}
              empty={people ? t('lineages.nobody') : t('common.loading')}
              renderItem={(item) => (
                <PaneRow
                  key={item.personId}
                  to={`/person/${item.personId}`}
                  title={localizeNoName(item.name)}
                  meta={item.generation ? t('lineages.generation', { number: formatInteger(item.generation, localization) }) : t('lineages.first')}
                />
              )}
            />
          </PaneCard>
        </RecordPane>
      ) : null}
    />
  );
}
