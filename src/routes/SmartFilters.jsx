/**
 * Smart filters: conditions kept under a name, offered on the lists and in
 * Search. The built-in ones live in `smartScopes.js` and are not shown here.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ListFilter, Plus } from 'lucide-react';
import { MasterDetailList } from '../components/editors/MasterDetailList.jsx';
import { PaneCard, PaneField, PaneGrid, PaneRow, PaneRows, RecordPane } from '../components/editors/RecordPane.jsx';
import { ListRowText } from '../components/lists/ListHeader.jsx';
import { describeRecord, recordLink } from '../components/search/SearchResults.jsx';
import { MatchSwitch, RuleList, SMART_FILTER_FIELDS, newRule } from '../components/search/SmartFilterRules.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Input } from '../components/ui/Input.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { confirmDelete } from '../lib/confirmDelete.js';
import { deleteCustomFilter, listCustomFilters, newBlankFilter, runCustomFilter, saveCustomFilter } from '../lib/customScopes.js';
import { useRecords } from '../lib/data/useRecords.js';
import { formatInteger } from '../lib/i18n.js';

/** Earlier versions named kinds of record that no tree has, so nothing matched. */
const RENAMED_KINDS = { Media: 'MediaPicture', Repository: 'SourceRepository', Research: 'ResearchAssistantQuestionInfo' };
const withKnownKind = (filter) => ({ ...filter, entityType: RENAMED_KINDS[filter.entityType] || filter.entityType });

const kindName = (t, type) => t(`search.entityType.${type}`);
const countRules = (rules = []) => rules.reduce((sum, rule) => sum + (Array.isArray(rule.rules) ? countRules(rule.rules) : 1), 0);

export default function SmartFilters() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const location = useLocation();
  const navigate = useNavigate();
  const [filters, setFilters] = useState([]);
  const [selected, setSelected] = useState(null);
  const [matches, setMatches] = useState(null);
  const [busy, setBusy] = useState(false);
  const [openRequest, setOpenRequest] = useState(null);
  const { records: persons } = useRecords('Person');
  const people = useMemo(() => new Map(persons.map((person) => [person.recordName, person])), [persons]);

  const stored = selected && filters.find((filter) => filter.id === selected.id);
  const dirty = Boolean(selected) && JSON.stringify(stored) !== JSON.stringify(selected);

  const refresh = useCallback(async () => setFilters((await listCustomFilters()).map(withKnownKind)), []);
  useEffect(() => { refresh(); }, [refresh]);

  const show = useCallback((filter) => {
    setSelected(filter);
    setMatches(null);
  }, []);

  // A search handed over by the Search page, ready to be named and saved.
  useEffect(() => {
    const draft = location.state?.draftFilter;
    if (!draft) return;
    const filter = { ...newBlankFilter(draft.entityType), ...draft };
    show(filter);
    setOpenRequest(filter.id);
    navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate, show]);

  const mayLeave = async () => !dirty || modal.confirm(t('smartFilters.discardConfirm', { name: selected.name }), {
    title: t('editor.unsavedChanges'), okLabel: t('smartFilters.discard'), destructive: true,
  });
  const pick = async (id) => {
    if (id !== selected?.id && await mayLeave()) show(filters.find((filter) => filter.id === id));
  };
  const create = async () => {
    if (!(await mayLeave())) return false;
    const filter = { ...newBlankFilter('Person'), name: t('smartFilters.newName'), rules: [newRule()] };
    show(filter);
    setOpenRequest(filter.id);
    return true;
  };
  const change = (patch) => {
    setSelected((current) => ({ ...current, ...patch }));
    setMatches(null);
  };
  const save = async () => {
    setBusy(true);
    try {
      const saved = await saveCustomFilter({ ...selected, name: selected.name.trim() });
      await refresh();
      setSelected(saved);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (stored) {
      if (!(await confirmDelete(modal, t('smartFilters.deleteConfirm', { name: selected.name }), { title: t('smartFilters.deleteTitle'), okLabel: t('common.delete') }))) return;
      await deleteCustomFilter(selected.id);
    }
    show(null);
    await refresh();
  };
  const run = async () => {
    setBusy(true);
    try {
      setMatches((await runCustomFilter(selected)).records);
    } finally {
      setBusy(false);
    }
  };

  // One that has not been saved yet still belongs in the list it was added to.
  const items = selected && !stored ? [selected, ...filters] : filters;

  return (
    <MasterDetailList
      title={t('nav.smartFilters')}
      items={items}
      activeId={selected?.id}
      onPick={pick}
      openRequest={openRequest}
      searchText={(filter) => filter.name}
      placeholder={t('smartFilters.searchPlaceholder')}
      primaryAction={{ label: t('smartFilters.newName'), icon: Plus, onClick: create }}
      emptyIcon={ListFilter}
      emptyTitle={t('smartFilters.emptyTitle')}
      emptyHint={t('smartFilters.emptyHint')}
      emptyAction={{ label: t('smartFilters.newName'), onClick: create }}
      renderRow={(filter) => (
        <ListRowText title={filter.name} meta={[kindName(t, filter.entityType), t('smartFilters.rules', { count: countRules(filter.rules) })]} />
      )}
      detail={selected ? (
        <RecordPane
          key={selected.id}
          title={selected.name || t('recordPane.unnamed')}
          dirty={dirty}
          saving={busy}
          canSave={Boolean(selected.name.trim())}
          onSave={save}
          onDelete={remove}
        >
          <PaneCard>
            <PaneGrid>
              <PaneField label={t('record.field.name')}>
                <Input dir="auto" value={selected.name} onChange={(event) => change({ name: event.target.value })} />
              </PaneField>
              <PaneField label={t('smartFilters.finds')}>
                <Select
                  className="w-full"
                  ariaLabel={t('smartFilters.finds')}
                  value={selected.entityType}
                  onChange={(entityType) => change({ entityType, rules: [newRule()] })}
                  options={Object.keys(SMART_FILTER_FIELDS).map((type) => ({ value: type, label: kindName(t, type) }))}
                />
              </PaneField>
            </PaneGrid>
          </PaneCard>
          <PaneCard title={t('smartFilters.rulesHeading')}>
            {(selected.rules || []).length > 1 ? <div className="self-start"><MatchSwitch value={selected.match} onChange={(match) => change({ match })} /></div> : null}
            <RuleList key={selected.entityType} rules={selected.rules || []} entityType={selected.entityType} onChange={(rules) => change({ rules })} />
          </PaneCard>
          <PaneCard title={matches ? t('smartFilters.found', { count: matches.length, total: formatInteger(matches.length, localization) }) : t('smartFilters.matches')}>
            {matches ? (
              <PaneRows
                items={matches}
                empty={t('smartFilters.noMatches')}
                renderItem={(record) => <PaneRow key={record.recordName} to={recordLink(record)} {...describeRecord(record, people, t)} />}
              />
            ) : <Button size="md" className="self-start max-md:min-h-11" disabled={busy} onClick={run}>{t('smartFilters.showMatches')}</Button>}
          </PaneCard>
        </RecordPane>
      ) : null}
    />
  );
}
