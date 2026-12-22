/**
 * Data rules of your own: what a person's record has to hold, and a check of
 * the whole tree against it.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ListChecks, Play, Plus } from 'lucide-react';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PaneCard, PaneField, PaneGrid, PaneRow, PaneRows, RecordPane } from '../components/editors/RecordPane.jsx';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { Disclosure } from '../components/ui/Disclosure.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { Switch } from '../components/ui/Switch.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { confirmDelete } from '../lib/confirmDelete.js';
import { REQUIRED_CHOICES, formToRule, newRuleForm, ruleIssue, ruleToForm } from '../lib/customRuleText.js';
import {
  deleteCustomValidationSchema,
  listCustomValidationSchemas,
  runCustomValidationSchemas,
  saveCustomValidationSchema,
} from '../lib/customValidationSchemas.js';
import { useRecords } from '../lib/data/useRecords.js';
import { formatInteger } from '../lib/i18n.js';
import { localizeNoName } from '../lib/personDisplayName.js';
import { fieldName } from '../lib/recordText.js';
import { readField } from '../lib/schema.js';
import { personSummary } from '../models/index.js';

const SEVERITIES = ['high', 'medium', 'low'];
const SCOPES = ['all', 'group', 'field'];

export default function CustomValidationSchemas() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const [rules, setRules] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [form, setForm] = useState(null);
  const [issues, setIssues] = useState(null);
  const [status, setStatus] = useState('');
  const { records: persons } = useRecords('Person');
  const { records: groups } = useRecords('PersonGroup');

  const active = rules?.find((rule) => rule.id === activeId) || null;
  const saved = useMemo(() => (active ? ruleToForm(active) : null), [active]);
  const dirty = saved ? JSON.stringify(saved) !== JSON.stringify(form) : undefined;
  const personById = useMemo(() => new Map(persons.map((person) => [person.recordName, person])), [persons]);

  const open = (rule) => {
    setActiveId(rule.id);
    setForm(ruleToForm(rule));
    setStatus('');
  };

  const reload = useCallback(async () => {
    const list = await listCustomValidationSchemas();
    setRules(list);
    return list;
  }, []);

  useEffect(() => { reload().then(([first]) => { if (first) open(first); }); }, [reload]);

  const create = () => {
    setActiveId('new');
    setForm(newRuleForm(t('customRules.newName')));
    setStatus('');
  };

  const save = async () => {
    let rule;
    try {
      rule = formToRule(form);
    } catch {
      setStatus(t('customRules.unreadable'));
      return;
    }
    const stored = await saveCustomValidationSchema({ ...rule, name: rule.name || t('customRules.newName'), id: active?.id });
    await reload();
    open(stored);
    setStatus(t('common.saved'));
    // What the rule found before it changed no longer holds.
    setIssues(null);
  };

  const remove = async () => {
    if (!(await confirmDelete(modal, t('customRules.deleteConfirm'), { title: t('customRules.deleteTitle'), okLabel: t('common.delete') }))) return;
    await deleteCustomValidationSchema(active.id);
    setIssues(null);
    const [first] = await reload();
    if (first) open(first);
    else setActiveId(null);
  };

  const check = async () => setIssues(await runCustomValidationSchemas());

  if (!rules) return <div className="p-10 text-muted-foreground">{t('common.loading')}</div>;

  if (!rules.length && activeId !== 'new') {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title={t('nav.customValidation')} />
        <EmptyState
          icon={ListChecks}
          title={t('customRules.emptyTitle')}
          description={t('customRules.emptyBody')}
          action={{ label: t('customRules.newName'), onClick: create, icon: Plus }}
        />
      </div>
    );
  }

  const set = (field) => (value) => setForm((current) => ({ ...current, [field]: value }));
  // Kept in the order of the choices, so ticking a box twice is no change.
  const toggleRequired = (field) => set('required')(REQUIRED_CHOICES.filter((item) => (item === field) !== form.required.includes(item)));
  const issueText = (issue) => {
    const { key, fields } = ruleIssue(issue);
    const [first = '', second = ''] = fields.map((field) => fieldName(t, field));
    return t(`customRules.results.${key}`, { first, second });
  };
  const scopeName = (rule) => (rule.scopeType === 'all' ? t('customRules.scopes.all') : `${t(`customRules.scopes.${rule.scopeType}`)}: ${rule.scopeValue}`);
  const found = (list) => t('customRules.found', { count: list.length, total: formatInteger(list.length, localization) });
  const issuesOf = (rule) => (issues || []).filter((issue) => issue.schemaId === rule?.id);

  return (
    <MasterDetailList
      title={t('nav.customValidation')}
      items={activeId === 'new' ? [{ ...form, id: 'new' }, ...rules] : rules}
      activeId={activeId}
      onPick={(id) => { if (id !== 'new') open(rules.find((rule) => rule.id === id)); }}
      openRequest={activeId === 'new' ? 'new' : null}
      searchText={(rule) => rule.name}
      placeholder={t('customRules.search')}
      primaryAction={{ label: t('customRules.newName'), icon: Plus, onClick: create }}
      menuItems={[{ key: 'run', label: t('customRules.checkAll'), icon: Play, onSelect: check }]}
      renderRow={(rule) => (
        <ListRowText
          title={rule.name}
          meta={rule.enabled === false ? t('customRules.off') : [scopeName(rule), issues ? found(issuesOf(rule)) : null]}
        />
      )}
      detail={form ? (
        <RecordPane
          title={active?.name || t('customRules.newName')}
          meta={active ? null : t('lineages.notSaved')}
          status={status}
          dirty={dirty}
          onSave={save}
          onDelete={active ? remove : null}
          menuItems={[{ label: t('customRules.checkAll'), icon: Play, onClick: check, disabled: !active }]}
        >
          <PaneCard>
            <PaneGrid>
              <PaneField label={t('reports.terms.name')}>
                <Input dir="auto" value={form.name} onChange={(event) => set('name')(event.target.value)} />
              </PaneField>
              <PaneField label={t('customRules.severity')}>
                <Select className="w-full" ariaLabel={t('customRules.severity')} value={form.severity} onChange={set('severity')} options={SEVERITIES.map((id) => ({ value: id, label: t(`customRules.severities.${id}`) }))} />
              </PaneField>
              <PaneField label={t('customRules.appliesTo')}>
                <Select
                  className="w-full"
                  ariaLabel={t('customRules.appliesTo')}
                  value={form.scopeType}
                  onChange={(value) => setForm((current) => ({ ...current, scopeType: value, scopeValue: '' }))}
                  options={SCOPES.map((id) => ({ value: id, label: t(`customRules.scopes.${id}`) }))}
                />
              </PaneField>
              {form.scopeType === 'group' ? (
                <PaneField label={t('customRules.group')}>
                  <Select className="w-full" ariaLabel={t('customRules.group')} value={form.scopeValue} onChange={set('scopeValue')} options={groupOptions(groups, form.scopeValue, t('customRules.chooseGroup'))} />
                </PaneField>
              ) : null}
              {form.scopeType === 'field' ? (
                <PaneField label={t('customRules.condition')} hint={t('customRules.conditionHint')}>
                  <Input dir="ltr" value={form.scopeValue} onChange={(event) => set('scopeValue')(event.target.value)} />
                </PaneField>
              ) : null}
            </PaneGrid>
            <Switch className="border-0 bg-transparent px-0 hover:bg-transparent" label={t('customRules.on')} checked={form.enabled} onChange={set('enabled')} />
          </PaneCard>

          <PaneCard title={t('customRules.mustHave')}>
            <div className="grid grid-cols-1 sm:grid-cols-2">
              {REQUIRED_CHOICES.map((field) => (
                <label key={field} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
                  <input type="checkbox" checked={form.required.includes(field)} onChange={() => toggleRequired(field)} />
                  {fieldName(t, field)}
                </label>
              ))}
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
                <input type="checkbox" checked={form.deathAfterBirth} onChange={(event) => set('deathAfterBirth')(event.target.checked)} />
                {t('customRules.deathAfterBirth')}
              </label>
            </div>
          </PaneCard>

          {issues && active ? (
            <PaneCard title={found(issuesOf(active))}>
              <PaneRows
                items={issuesOf(active)}
                empty={t('customRules.nothingFound')}
                renderItem={(issue) => (
                  <PaneRow
                    key={`${issue.recordName}-${issue.rule}`}
                    to={`/person/${issue.recordName}`}
                    title={localizeNoName(personSummary(personById.get(issue.recordName))?.fullName || '')}
                    meta={issueText(issue)}
                  />
                )}
              />
            </PaneCard>
          ) : null}

          <Disclosure title={t('customRules.advanced')}>
            <div className="flex flex-col gap-4">
              <p className="max-w-prose text-sm text-muted-foreground">{t('customRules.advancedHint')}</p>
              <PaneField label={t('customRules.otherRequired')}>
                <Input dir="ltr" value={form.otherRequired} onChange={(event) => set('otherRequired')(event.target.value)} />
              </PaneField>
              <PaneField label={t('customRules.allowedValues')}>
                <Textarea dir="ltr" rows={6} className="font-mono" value={form.propertiesText} onChange={(event) => set('propertiesText')(event.target.value)} />
              </PaneField>
              <PaneField label={t('customRules.conditions')}>
                <Textarea dir="ltr" rows={6} className="font-mono" value={form.constraintsText} onChange={(event) => set('constraintsText')(event.target.value)} />
              </PaneField>
            </div>
          </Disclosure>
        </RecordPane>
      ) : null}
    />
  );
}

/** A rule names its group; one that has since been renamed still shows. */
function groupOptions(groups, current, chooseLabel) {
  const names = groups.map((group) => readField(group, ['name', 'title'], '')).filter(Boolean);
  if (current && !names.includes(current)) names.push(current);
  return [{ value: '', label: chooseLabel }, ...names.map((name) => ({ value: name, label: name }))];
}
