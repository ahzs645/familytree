/**
 * Types of your own for events, facts, names and to-dos. They are offered next
 * to the built-in ones wherever a type is chosen.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { PaneCard, PaneField } from '../components/editors/RecordPane.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Disclosure } from '../components/ui/Disclosure.jsx';
import { Input } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import {
  ADDITIONAL_NAME_TYPES,
  FAMILY_EVENT_TYPES,
  PERSON_EVENT_TYPES,
  PERSON_FACT_TYPES,
  catalogTypeLabel,
} from '../lib/catalogs.js';
import { confirmDelete } from '../lib/confirmDelete.js';
import { CUSTOM_TYPE_CATEGORIES, deleteCustomType, listCustomTypes, reorderCustomTypes, saveCustomType } from '../lib/customTypes.js';

// Event types serve people and families alike, so both catalogs count.
const BUILTIN_CATALOGS = {
  event: [...PERSON_EVENT_TYPES, ...FAMILY_EVENT_TYPES],
  fact: PERSON_FACT_TYPES,
  additionalName: ADDITIONAL_NAME_TYPES,
};
const TODO_LABELS = { todoStatus: 'todosPage.status', todoPriority: 'todosPage.priority' };

const EMPTY_DRAFT = { label: '', hint: '' };

export default function CustomTypes() {
  const { t } = useTranslation();
  const modal = useModal();
  const [category, setCategory] = useState(CUSTOM_TYPE_CATEGORIES[0].id);
  const [entries, setEntries] = useState([]);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(EMPTY_DRAFT);

  const refresh = useCallback(async () => setEntries(await listCustomTypes(category)), [category]);
  useEffect(() => {
    let cancelled = false;
    listCustomTypes(category).then((next) => { if (!cancelled) setEntries(next); });
    return () => { cancelled = true; };
  }, [category]);

  /** Every change is saved as it is made. */
  const change = async (action) => {
    setBusy(true);
    try {
      await action();
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const add = (event) => {
    event.preventDefault();
    if (!draft.label.trim()) return;
    change(async () => {
      await saveCustomType(category, draft);
      setDraft(EMPTY_DRAFT);
    });
  };
  const rename = (entry, label) => {
    if (label && label !== entry.label) change(() => saveCustomType(category, { ...entry, label }));
  };
  const move = (index, delta) => {
    const ids = entries.map((entry) => entry.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    change(() => reorderCustomTypes(category, ids));
  };
  const remove = async (entry) => {
    if (await confirmDelete(modal, t('customTypes.deleteConfirm', { name: entry.label }), { title: t('customTypes.deleteTitle'), okLabel: t('common.delete') })) {
      change(() => deleteCustomType(category, entry.id));
    }
  };

  const builtins = useMemo(() => {
    const list = BUILTIN_CATALOGS[category] || CUSTOM_TYPE_CATEGORIES.find((item) => item.id === category)?.defaults || [];
    const prefix = TODO_LABELS[category];
    const label = (entry) => (prefix ? t(`${prefix}.${entry.id}`, { defaultValue: entry.label }) : catalogTypeLabel(entry));
    return [...new Map(list.map((entry) => [entry.id, label(entry)])).values()];
  }, [category, t]);

  const iconButton = (label, Icon, props) => (
    <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground max-md:h-11 max-md:w-9" aria-label={label} title={label} {...props}>
      <Icon size={17} aria-hidden="true" />
    </Button>
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('nav.customTypes')}>
        <Select
          className="w-full sm:w-72"
          ariaLabel={t('customTypes.kind')}
          value={category}
          onChange={setCategory}
          options={CUSTOM_TYPE_CATEGORIES.map(({ id }) => ({ value: id, label: t(`customTypes.kinds.${id}`) }))}
        />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="flex max-w-3xl flex-col gap-4 px-4 pb-8 pt-1 md:px-6">
          <PaneCard title={t('customTypes.yourTypesHeading')}>
            {entries.length ? (
              <ul className="flex flex-col gap-2">
                {entries.map((entry, index) => (
                  <li key={entry.id}>
                    <div className="flex items-center gap-1">
                      <Input dir="auto" className="min-w-0 flex-1" defaultValue={entry.label} aria-label={t('reports.terms.name')} onBlur={(event) => rename(entry, event.target.value.trim())} />
                      {entries.length > 1 ? (
                        <>
                          {iconButton(t('customTypes.moveUp'), ChevronUp, { disabled: busy || index === 0, onClick: () => move(index, -1) })}
                          {iconButton(t('customTypes.moveDown'), ChevronDown, { disabled: busy || index === entries.length - 1, onClick: () => move(index, 1) })}
                        </>
                      ) : null}
                      {iconButton(t('common.delete'), Trash2, { disabled: busy, onClick: () => remove(entry) })}
                    </div>
                    {entry.hint ? <p className="mt-1 text-xs text-muted-foreground"><bdi>{entry.hint}</bdi></p> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">{t('customTypes.none')}</p>}
            <form onSubmit={add} className="flex flex-wrap items-end gap-3">
              <PaneField label={t('customTypes.newName')} className="flex-[1_1_12rem]">
                <Input dir="auto" value={draft.label} onChange={(event) => setDraft({ ...draft, label: event.target.value })} />
              </PaneField>
              <PaneField label={t('customTypes.newHint')} className="flex-[1_1_12rem]">
                <Input dir="auto" value={draft.hint} onChange={(event) => setDraft({ ...draft, hint: event.target.value })} />
              </PaneField>
              <Button type="submit" variant="primary" size="md" className="max-md:min-h-11" disabled={busy || !draft.label.trim()}>
                <Plus size={16} aria-hidden="true" />{t('common.add')}
              </Button>
            </form>
          </PaneCard>
          {builtins.length ? (
            <Disclosure title={t('customTypes.builtinHeading')}>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
                {builtins.map((label) => <li key={label}><bdi>{label}</bdi></li>)}
              </ul>
            </Disclosure>
          ) : null}
        </div>
      </div>
    </div>
  );
}
