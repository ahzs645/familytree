/**
 * Search: one field over everything in the tree. Choosing a kind of record
 * brings conditions within reach; they stay folded until wanted.
 *
 * `/search-and-replace` is the same screen's other half; see ReplaceApp.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { ListFilter, Save, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { confirmDelete } from '../../lib/confirmDelete.js';
import { getAppDataClient } from '../../lib/data/AppDataClient.js';
import { useRecords } from '../../lib/data/useRecords.js';
import { generateId } from '../../lib/ids.js';
import { ENTITY_TYPES } from '../../lib/search.js';
import { EMPTY_LIFE, EMPTY_QUERY, answerQuery, conditionCount, queryToSmartFilter, savedToQuery } from '../../lib/searchQuery.js';
import { PaneCard } from '../editors/RecordPane.jsx';
import { ListRowText, ListSearch } from '../lists/ListHeader.jsx';
import { Button } from '../ui/Button.jsx';
import { PageHeader } from '../ui/PageHeader.jsx';
import { PopoverItem, PopoverMenu } from '../ui/PopoverMenu.jsx';
import { Select } from '../ui/Select.jsx';
import { ReplaceApp } from './ReplaceApp.jsx';
import { FieldConditions, LifeConditions, SmartFilterField } from './SearchConditions.jsx';
import { SearchResults } from './SearchResults.jsx';

const SAVED_SEARCHES_KEY = 'savedSearches';
const TYPING_PAUSE = 200;

export function SearchApp() {
  const { pathname } = useLocation();
  return pathname === '/search-and-replace' ? <ReplaceApp /> : <SearchPage />;
}

function SearchPage() {
  const { t } = useTranslation();
  const modal = useModal();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(() => ({ ...EMPTY_QUERY, textQuery: searchParams.get('query') || '' }));
  const [results, setResults] = useState(null);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useSavedSearches();
  const { records: persons } = useRecords('Person');
  const people = useMemo(() => new Map(persons.map((person) => [person.recordName, person])), [persons]);

  const { entityType } = query;
  const count = conditionCount(query);
  const asked = Boolean(entityType || query.textQuery.trim());

  // Answered while typing; an answer that arrives after the next question is dropped.
  useEffect(() => {
    if (!asked) { setResults(null); return undefined; }
    let cancelled = false;
    const timer = setTimeout(() => {
      answerQuery(query).then((next) => { if (!cancelled) setResults(next); });
    }, TYPING_PAUSE);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, asked]);

  const set = (patch) => setQuery((current) => ({ ...current, ...patch }));
  const chooseKind = (kind) => {
    set({ entityType: kind, filters: [], life: EMPTY_LIFE, scopeId: '' });
    if (!kind) setOpen(false);
  };
  const clear = () => { setQuery(EMPTY_QUERY); setOpen(false); };
  const toggleConditions = () => {
    // Conditions are about one kind of record; people are what most searches are for.
    if (!entityType) chooseKind('Person');
    setOpen((value) => !value);
  };

  const saveSearch = async () => {
    const name = await modal.prompt(t('search.saveName'), query.textQuery.trim(), { title: t('search.save'), okLabel: t('common.save') });
    if (!name?.trim()) return;
    setSaved([...saved, { ...query, everything: !entityType, id: generateId('ss', { randomLength: 4 }), name: name.trim(), savedAt: new Date().toISOString() }]);
  };
  const openSaved = (entry) => {
    setQuery(savedToQuery(entry));
    setOpen(false);
  };
  const deleteSaved = async (entry) => {
    if (await confirmDelete(modal, t('search.deleteSavedConfirm', { name: entry.name }), { title: t('search.deleteSavedTitle'), okLabel: t('common.delete') })) {
      setSaved(saved.filter((item) => item.id !== entry.id));
    }
  };
  const makeSmartFilter = async () => {
    const { filter, complete } = queryToSmartFilter(query);
    if (!complete) await modal.alert(t('search.smartFilterPartly'), { title: t('search.makeSmartFilter') });
    navigate('/smart-filters', { state: { draftFilter: { ...filter, name: query.textQuery.trim() || t('smartFilters.newName') } } });
  };

  const kinds = [{ value: '', label: t('search.everything') }, ...ENTITY_TYPES.map(({ id }) => ({ value: id, label: t(`search.entityType.${id}`) }))];

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('nav.search')}>
        <ListSearch className="basis-full sm:max-w-sm sm:basis-64" value={query.textQuery} onChange={(textQuery) => set({ textQuery })} label={t('search.placeholder')} />
        <Select className="min-w-0 flex-1 sm:w-44 sm:flex-none" ariaLabel={t('search.kind')} value={entityType} onChange={chooseKind} options={kinds} />
        <Button size="md" className="h-10" onClick={toggleConditions} aria-expanded={open} aria-controls="search-conditions">
          <SlidersHorizontal size={16} aria-hidden="true" />
          {count ? t('search.conditionsOn', { count }) : t('search.conditions')}
        </Button>
        {asked ? (
          <PopoverMenu label={t('lists.more')} size="md">
            {({ close }) => (
              <>
                <PopoverItem icon={Save} onClick={() => { close(); saveSearch(); }}>{t('search.save')}</PopoverItem>
                <PopoverItem icon={ListFilter} disabled={!entityType} onClick={() => { close(); makeSmartFilter(); }}>{t('search.makeSmartFilter')}</PopoverItem>
              </>
            )}
          </PopoverMenu>
        ) : null}
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="flex max-w-3xl flex-col gap-5 px-4 pb-8 pt-1 md:px-6">
          {open && entityType ? (
            <div id="search-conditions" className="flex flex-col gap-3">
              <PaneCard>
                <FieldConditions entityType={entityType} filters={query.filters} onChange={(filters) => set({ filters })} />
                <SmartFilterField entityType={entityType} value={query.scopeId} onChange={(scopeId) => set({ scopeId })} />
              </PaneCard>
              {entityType === 'Person' ? (
                <PaneCard title={t('search.life.title')}>
                  <LifeConditions life={query.life} onChange={(life) => set({ life })} />
                </PaneCard>
              ) : null}
            </div>
          ) : null}
          {asked ? (
            results ? <SearchResults results={results} people={people} onShowKind={chooseKind} onClear={clear} /> : null
          ) : saved.length ? (
            <section>
              <h2 className="mb-1 text-base font-semibold">{t('search.savedSearches')}</h2>
              <ul className="-mx-2.5">
                {saved.map((entry) => (
                  <li key={entry.id} className="flex items-center gap-1">
                    <button type="button" onClick={() => openSaved(entry)} className="min-h-11 min-w-0 flex-1 rounded-md px-2.5 py-1.5 text-start hover:bg-accent">
                      <ListRowText title={entry.name} meta={entry.everything ? t('search.everything') : t(`search.entityType.${entry.entityType}`)} />
                    </button>
                    <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground max-md:h-11 max-md:w-11" onClick={() => deleteSaved(entry)} aria-label={t('common.delete')} title={t('common.delete')}>
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ) : <p className="max-w-prose text-sm text-muted-foreground">{t('search.start')}</p>}
        </div>
      </div>
    </div>
  );
}

function useSavedSearches() {
  const [saved, setSaved] = useState([]);
  const wrote = useRef(false);
  useEffect(() => {
    let cancelled = false;
    getAppDataClient().meta.get(SAVED_SEARCHES_KEY).then((list) => {
      if (!cancelled && !wrote.current && Array.isArray(list)) setSaved(list);
    });
    return () => { cancelled = true; };
  }, []);
  const save = useCallback((next) => {
    wrote.current = true;
    setSaved(next);
    return getAppDataClient().meta.set(SAVED_SEARCHES_KEY, next);
  }, []);
  return [saved, save];
}

export default SearchApp;
