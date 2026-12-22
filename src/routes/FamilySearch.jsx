/**
 * FamilySearch — who in the tree is linked to an entry on FamilySearch, what is
 * left to look at there, and what is new.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Check, ChevronRight, CloudDownload, Folder, GitMerge, Images, Link2Off, ListChecks, PlugZap, RotateCcw, SearchX, UserRoundSearch } from 'lucide-react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import { getAppPreferences } from '../lib/appPreferences.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { useRecords } from '../lib/data/useRecords.js';
import {
  DEFAULT_FAMILYSEARCH_CONFIG,
  collectFamilySearchPlaceStrings,
  exchangeFamilySearchAuthorizationCode,
  familySearchPersonWebUrl,
  getFamilySearchConfig,
  hasFamilySearchMockData,
  readFamilySearchFurtherInformation,
  saveFamilySearchConfig,
  uploadFamilySearchMemory,
} from '../lib/familySearchApi.js';
import {
  importFamilySearchPayloads,
  materializePlaceResolution,
  normalizePlaceName,
  placeLabelForImport,
  saveVitalPlace,
} from '../lib/familySearchImport.js';
import {
  acceptFamilySearchPolicy,
  getFamilySearchPolicyAcceptances,
  listFamilySearchFurtherInformation,
  markFamilySearchFurtherInformationSeen,
  mergeFamilySearchFurtherInformation,
  saveFamilySearchFurtherInformation,
} from '../lib/familySearchSourceFolders.js';
import { compareStrings, formatInteger, matchesSearchText } from '../lib/i18n.js';
import { generateId } from '../lib/ids.js';
import { isNoName } from '../lib/noName.js';
import { readField } from '../lib/schema.js';
import { personSummary } from '../models/index.js';
import { FamilySearchApproveAllSheet } from '../components/FamilySearchApproveAllSheet.jsx';
import { FamilySearchBatchDownloadSheet } from '../components/FamilySearchBatchDownloadSheet.jsx';
import { FamilySearchPolicySheet } from '../components/FamilySearchPolicySheet.jsx';
import { FamilySearchRemoteTreeSheet } from '../components/FamilySearchRemoteTreeSheet.jsx';
import { FamilySearchSelectPlaceSheet } from '../components/FamilySearchSelectPlaceSheet.jsx';
import { FamilySearchSourceFoldersSheet } from '../components/FamilySearchSourceFoldersSheet.jsx';
import { NoDataYet } from '../components/NoDataYet.jsx';
import { ConnectionSheet } from '../components/familysearch/ConnectionSheet.jsx';
import { MergeSheet } from '../components/familysearch/MergeSheet.jsx';
import { PersonSheet } from '../components/familysearch/PersonSheet.jsx';
import { familySearchErrorText } from '../components/familysearch/errorText.js';
import { POLICY_FOR_TASK, TASK_META_KEY, TASK_TYPES, placeForPane } from '../components/familysearch/tasks.js';
import { FiltersMenu } from '../components/lists/FiltersMenu.jsx';
import { Button, buttonClasses } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Input } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { SegmentedButtons } from '../components/ui/SegmentedButtons.jsx';
import { Select } from '../components/ui/Select.jsx';
import { MenuItem, ToolbarOverflow } from '../components/ui/ToolbarOverflow.jsx';

const PAGE = 100;

export default function FamilySearch() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const { hasData, loading: statusLoading } = useDatabaseStatus();
  const [searchParams, setSearchParams] = useSearchParams();
  const start = useMemo(() => placeForPane(searchParams.get('pane')), [searchParams]);
  const { records: personRecords } = useRecords('Person');
  const { records: placeRecords } = useRecords('Place');
  const [view, setView] = useState(start.view);
  const [filter, setFilter] = useState(start.filter || 'all');
  const [usualFilter, setUsualFilter] = useState('all');
  const [taskType, setTaskType] = useState(start.type);
  const [usualTaskType, setUsualTaskType] = useState('match-review');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [config, setConfig] = useState(DEFAULT_FAMILYSEARCH_CONFIG);
  const [tasks, setTasks] = useState([]);
  const [news, setNews] = useState([]);
  const [scan, setScan] = useState(null);
  const [policies, setPolicies] = useState({ memories: null, ordinances: null });
  // Which sheet is open: { kind, ... }. One at a time.
  const [sheet, setSheet] = useState(null);
  // Places from FamilySearch waiting to be matched: { names, payloads } or { names, personId, row }.
  const [places, setPlaces] = useState(null);

  const count = (value) => formatInteger(value, localization);
  const connected = hasFamilySearchMockData(config) || Boolean(config.accessToken && config.termsConfirmed);
  const placesById = useMemo(() => new Map(placeRecords.map((place) => [place.recordName, place])), [placeRecords]);
  const people = useMemo(() => personRecords
    .map((record) => ({
      record,
      summary: personSummary(record),
      familySearchID: String(readField(record, ['familySearchID', 'familySearchId'], '') || ''),
    }))
    .filter((entry) => entry.summary)
    .sort((a, b) => Number(isNoName(a.summary.fullName)) - Number(isNoName(b.summary.fullName))
      || compareStrings(a.summary.fullName, b.summary.fullName, localization)), [personRecords, localization]);

  useEffect(() => {
    let current = true;
    Promise.all([
      getAppDataClient().meta.get(TASK_META_KEY),
      getAppPreferences(),
      getFamilySearchPolicyAcceptances(),
      listFamilySearchFurtherInformation(),
      getFamilySearchConfig(),
    ]).then(([savedTasks, preferences, accepted, further, savedConfig]) => {
      if (!current) return;
      setTasks(Array.isArray(savedTasks) ? savedTasks : []);
      setPolicies(accepted);
      setNews(further);
      setConfig(savedConfig);
      const { defaultTaskType, showMatched, showUnmatched } = preferences.familySearch || {};
      const usual = showMatched !== false && showUnmatched === false ? 'matched'
        : showMatched === false && showUnmatched !== false ? 'unmatched' : 'all';
      setUsualTaskType(TASK_TYPES.includes(defaultTaskType) ? defaultTaskType : 'match-review');
      setUsualFilter(usual);
      if (!start.filter) setFilter(usual);
      if (POLICY_FOR_TASK[start.type] && !accepted[POLICY_FOR_TASK[start.type]]) askPolicy(start.type);
    });
    return () => { current = false; };
    // The address only decides where the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Coming back from signing in: the address carries a code to trade for access.
  const exchanged = useRef(false);
  useEffect(() => {
    const code = searchParams.get('code');
    if (!code || exchanged.current) return;
    exchanged.current = true;
    (async () => {
      const saved = await getFamilySearchConfig();
      try {
        const { accessToken } = await exchangeFamilySearchAuthorizationCode(saved, code, { state: searchParams.get('state') || '' });
        setConfig(await saveFamilySearchConfig({ ...saved, accessToken }));
        modal.toast(t('familySearch.connection.connected'), { kind: 'success' });
      } catch (error) {
        setConfig(saved);
        setSheet({ kind: 'connection', message: familySearchErrorText(error, t) });
      } finally {
        // A code works once; leaving it in the address would try it again on reload.
        setSearchParams((params) => {
          const next = new URLSearchParams(params);
          next.delete('code');
          next.delete('state');
          return next;
        }, { replace: true });
      }
    })();
  }, [modal, searchParams, setSearchParams, t]);

  const saveTasks = useCallback(async (change) => {
    const stored = await getAppDataClient().meta.get(TASK_META_KEY);
    const next = change(Array.isArray(stored) ? stored : []);
    await getAppDataClient().meta.set(TASK_META_KEY, next);
    setTasks(next);
  }, []);

  /** Ask for agreement first where FamilySearch demands it. Resolves to whether it was given. */
  const askPolicy = (type) => new Promise((resolve) => {
    setSheet((previous) => ({ kind: 'policy', policy: POLICY_FOR_TASK[type], resolve, previous }));
  });
  const mayUse = async (type) => {
    const policy = POLICY_FOR_TASK[type];
    return !policy || policies[policy] ? true : askPolicy(type);
  };
  const onPolicy = async (accepted) => {
    const { policy, resolve, previous } = sheet;
    if (accepted) setPolicies(await acceptFamilySearchPolicy(policy));
    else if (POLICY_FOR_TASK[taskType] === policy) setTaskType('');
    setSheet(previous || null);
    resolve(accepted);
  };

  const onAddTask = async (entry, type) => {
    if (!(await mayUse(type))) return false;
    await saveTasks((current) => [{
      id: generateId('fst'),
      personId: entry.record.recordName,
      personName: entry.summary.fullName,
      type,
      status: 'open',
      createdAt: new Date().toISOString(),
      note: '',
    }, ...current]);
    modal.toast(t('familySearch.tasks.added'), { kind: 'success' });
    return true;
  };
  const markTask = useCallback((id, status) => saveTasks((current) => current.map((task) => (
    task.id === id ? { ...task, status, updatedAt: new Date().toISOString() } : task
  ))), [saveTasks]);
  const finishTask = useCallback((task) => markTask(task.id, 'done'), [markTask]);

  const needConnection = (next) => {
    setSheet(connected ? next : { kind: 'connection' });
  };

  const onUploadMemory = async () => {
    if (!connected) {
      setSheet({ kind: 'connection' });
      return;
    }
    if (!(await mayUse('picture-review'))) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,application/pdf,text/plain';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const title = await modal.prompt(t('familySearch.memory.title'), file.name, { title: t('familySearch.memory.upload') });
      if (title === null) return;
      try {
        await uploadFamilySearchMemory(config, { file, title });
        modal.toast(t('familySearch.memory.done'), { kind: 'success' });
      } catch (error) {
        modal.toast(familySearchErrorText(error, t), { kind: 'error' });
      }
    };
    input.click();
  };

  const onScan = async () => {
    if (!connected) {
      setSheet({ kind: 'connection' });
      return;
    }
    const linked = people.filter((entry) => entry.familySearchID);
    const scanned = [];
    let failed = 0;
    for (let index = 0; index < linked.length; index += 1) {
      const id = linked[index].familySearchID;
      setScan({ done: index, total: linked.length });
      try {
        scanned.push(await readFamilySearchFurtherInformation(config, id));
      } catch (error) {
        console.error('FamilySearch', error);
        failed += 1;
        const known = news.find((item) => item.personId === id);
        if (known) scanned.push(known);
        // Nobody else will do better while the sign-in itself is refused.
        if (error?.code === 'signIn' || error?.code === 'network') {
          scanned.push(...news.filter((item) => !scanned.some((one) => one.personId === item.personId)));
          modal.toast(familySearchErrorText(error, t), { kind: 'error' });
          failed = 0;
          break;
        }
      }
    }
    const names = Object.fromEntries(linked.map((entry) => [entry.familySearchID, entry.summary.fullName]));
    setNews(await saveFamilySearchFurtherInformation(mergeFamilySearchFurtherInformation(news, scanned, names)));
    setScan(null);
    if (failed) modal.toast(t('familySearch.news.failed', { count: failed, formatted: count(failed) }), { kind: 'error' });
  };

  const runImport = async (payloads, resolutions) => {
    try {
      const { created } = await importFamilySearchPayloads(payloads, resolutions, placeRecords);
      modal.toast(t('familySearch.imported', { count: created, formatted: count(created) }), { kind: 'success' });
    } catch (error) {
      modal.toast(familySearchErrorText(error, t), { kind: 'error' });
    }
  };
  const onImport = (payloads) => {
    const list = (payloads || []).filter(Boolean);
    const known = new Set(placeRecords.map((place) => normalizePlaceName(placeLabelForImport(place))));
    const names = collectFamilySearchPlaceStrings(list).filter((name) => !known.has(normalizePlaceName(name)));
    setSheet(null);
    if (names.length) setPlaces({ names, payloads: list });
    else runImport(list, []);
  };
  const onPlaces = async (resolutions) => {
    const waiting = places;
    setPlaces(null);
    if (waiting.payloads) {
      await runImport(waiting.payloads, resolutions);
      return;
    }
    try {
      const target = await materializePlaceResolution(resolutions[0], placeRecords);
      await saveVitalPlace(waiting.personId, waiting.row.conclusion === 'birthPlace' ? 'Birth' : 'Death', target);
      modal.toast(t('familySearch.places.saved'), { kind: 'success' });
    } catch (error) {
      modal.toast(familySearchErrorText(error, t), { kind: 'error' });
    }
  };

  const openTasks = tasks.filter((task) => task.status !== 'done');
  const busyIds = useMemo(() => {
    const byPerson = new Map();
    for (const task of tasks) if (task.status !== 'done') byPerson.set(task.personId, (byPerson.get(task.personId) || 0) + 1);
    return byPerson;
  }, [tasks]);
  const matched = people.filter((entry) => entry.familySearchID).length;
  const unseen = news.filter((item) => !item.seenAt);
  const search = query.trim();
  const found = (name, id) => !search || matchesSearchText(name, search) || matchesSearchText(id || '', search);

  const visiblePeople = people.filter((entry) => {
    if (filter === 'matched' && !entry.familySearchID) return false;
    if (filter === 'unmatched' && entry.familySearchID) return false;
    if (filter === 'tasks' && !busyIds.has(entry.record.recordName)) return false;
    return found(entry.summary.fullName, entry.familySearchID);
  });
  const visibleTasks = tasks
    .filter((task) => (!taskType || task.type === taskType) && found(task.personName))
    .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'));
  const matchTasks = visibleTasks.filter((task) => task.type === 'match-review' && task.status !== 'done');
  const visibleNews = unseen.filter((item) => found(item.personName, item.personId));
  const selected = sheet?.kind === 'person' ? people.find((entry) => entry.record.recordName === sheet.personId) : null;

  if (!statusLoading && !hasData) return <NoDataYet />;

  const change = (setter) => (value) => { setter(value); setLimit(PAGE); };
  const typeName = (id) => t(`settingsPage.connections.tasks.${id}`, { defaultValue: id });
  const clearSearch = () => { setQuery(''); setFilter('all'); setTaskType(''); };
  const filterChoices = [
    ['all', people.length], ['matched', matched], ['unmatched', people.length - matched], ['tasks', busyIds.size],
  ];
  const nothing = <EmptyState icon={SearchX} title={t('familySearch.nobody')} action={{ label: t('lists.clearFilters'), onClick: clearSearch }} />;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="FamilySearch"
        summary={t('familySearch.summary', { matched: count(matched), total: count(people.length) })}
        actions={(
          <>
            {view === 'news' ? null : (
              <FiltersMenu
                activeCount={view === 'people' ? Number(filter !== usualFilter) : Number(Boolean(taskType))}
                onReset={() => { change(setFilter)(usualFilter); setTaskType(''); }}
              >
                {view === 'people' ? (
                  <label>
                    <span className="text-xs text-muted-foreground">{t('familySearch.show')}</span>
                    <Select
                      value={filter}
                      onChange={change(setFilter)}
                      ariaLabel={t('familySearch.show')}
                      options={filterChoices.map(([id, total]) => ({ value: id, label: `${t(`familySearch.filters.${id}`)} (${count(total)})` }))}
                    />
                  </label>
                ) : (
                  <label>
                    <span className="text-xs text-muted-foreground">{t('familySearch.tasks.kind')}</span>
                    <Select
                      value={taskType}
                      onChange={async (type) => { if (await mayUse(type)) setTaskType(type); }}
                      ariaLabel={t('familySearch.tasks.kind')}
                      options={[
                        { value: '', label: `${t('common.all')} (${count(tasks.length)})` },
                        ...TASK_TYPES.map((id) => ({ value: id, label: `${typeName(id)} (${count(tasks.filter((task) => task.type === id).length)})` })),
                      ]}
                    />
                  </label>
                )}
              </FiltersMenu>
            )}
            <ToolbarOverflow label={t('changeLogPage.more')}>
              {({ close }) => {
                const item = (icon, key, onClick) => (
                  <MenuItem icon={icon} onClick={() => { close(); onClick(); }}>{t(`familySearch.menu.${key}`)}</MenuItem>
                );
                return (
                  <>
                    {connected ? item(PlugZap, 'connection', () => setSheet({ kind: 'connection' })) : null}
                    {item(CloudDownload, 'relatives', () => needConnection({ kind: 'batch' }))}
                    {item(Images, 'memory', onUploadMemory)}
                    {item(GitMerge, 'merge', () => needConnection({ kind: 'merge' }))}
                    {item(Folder, 'folders', () => setSheet({ kind: 'folders' }))}
                    {view === 'todo' && matchTasks.length ? item(ListChecks, 'finishMatches', () => setSheet({ kind: 'approve', tasks: matchTasks })) : null}
                  </>
                );
              }}
            </ToolbarOverflow>
            {connected ? null : <Button size="md" variant="primary" onClick={() => setSheet({ kind: 'connection' })}>{t('familySearch.connection.connect')}</Button>}
          </>
        )}
      >
        <Input
          type="search"
          value={query}
          onChange={(event) => change(setQuery)(event.target.value)}
          placeholder={t('familySearch.search')}
          aria-label={t('familySearch.search')}
          className="min-w-0 max-w-sm flex-1"
        />
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
        <SegmentedButtons
          className="mb-3 max-w-md"
          value={view}
          onChange={change(setView)}
          ariaLabel={t('familySearch.view')}
          options={[
            { value: 'people', label: t('familySearch.tabs.people') },
            { value: 'todo', label: openTasks.length ? `${t('familySearch.tabs.todo')} (${count(openTasks.length)})` : t('familySearch.tabs.todo') },
            { value: 'news', label: unseen.length ? `${t('familySearch.tabs.news')} (${count(unseen.length)})` : t('familySearch.tabs.news') },
          ]}
        />
        {view === 'people' && people.length ? (visiblePeople.length ? (
          <>
            <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card">
              {visiblePeople.slice(0, limit).map((entry) => {
                const open = busyIds.get(entry.record.recordName) || 0;
                return (
                  <li key={entry.record.recordName}>
                    <button type="button" onClick={() => setSheet({ kind: 'person', personId: entry.record.recordName })} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-start hover:bg-accent">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium"><bdi>{entry.summary.fullName}</bdi></span>
                        <span className="block text-xs text-muted-foreground">
                          {entry.familySearchID ? <bdi dir="ltr">{entry.familySearchID}</bdi> : t('familySearch.notLinked')}
                          {open ? ` · ${t('familySearch.tasks.count', { count: open, formatted: count(open) })}` : ''}
                        </span>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground rtl:rotate-180" />
                    </button>
                  </li>
                );
              })}
            </ul>
            {visiblePeople.length > limit ? <Button size="md" className="mx-auto mt-3 flex" onClick={() => setLimit(limit + PAGE)}>{t('familySearch.showMore')}</Button> : null}
          </>
        ) : nothing) : null}

        {view === 'todo' ? (!tasks.length ? (
          <EmptyState icon={ListChecks} title={t('familySearch.tasks.emptyTitle')} description={t('familySearch.tasks.emptyBody')} />
        ) : visibleTasks.length ? (
          <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card">
            {visibleTasks.map((task) => {
              const isDone = task.status === 'done';
              const known = people.some((entry) => entry.record.recordName === task.personId);
              const text = (
                <>
                  <span className={`block truncate text-sm font-medium${isDone ? ' text-muted-foreground line-through' : ''}`}><bdi>{task.personName}</bdi></span>
                  <span className="block text-xs text-muted-foreground">{typeName(task.type)}{isDone ? ` · ${t('familySearch.tasks.done')}` : ''}</span>
                </>
              );
              return (
                <li key={task.id} className="flex items-center gap-2 pe-3">
                  {known
                    ? <button type="button" onClick={() => setSheet({ kind: 'person', personId: task.personId })} className="min-h-14 min-w-0 flex-1 px-4 py-2 text-start hover:bg-accent">{text}</button>
                    : <span className="min-h-14 min-w-0 flex-1 px-4 py-2">{text}</span>}
                  <Button size="md" onClick={() => markTask(task.id, isDone ? 'open' : 'done')}>
                    {isDone ? <RotateCcw size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
                    {t(isDone ? 'familySearch.tasks.reopen' : 'familySearch.tasks.finish')}
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : nothing) : null}

        {view === 'news' ? (
          <>
            {scan ? <p role="status" className="mb-3 text-sm text-muted-foreground">{t('familySearch.news.progress', { done: count(scan.done), total: count(scan.total) })}</p> : null}
            {!matched ? (
              <EmptyState icon={Link2Off} title={t('familySearch.news.noneLinked')} description={t('familySearch.news.noneLinkedBody')} />
            ) : unseen.length ? (
              <>
                <Button size="md" className="mb-3" disabled={Boolean(scan)} onClick={onScan}>{t('familySearch.news.check')}</Button>
                {visibleNews.length ? (
                  <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card">
                    {visibleNews.map((item) => (
                      <li key={item.personId} className="flex flex-wrap items-center gap-2 px-4 py-3">
                        <div className="min-w-0 flex-1 basis-48">
                          <div className="truncate text-sm font-medium"><bdi>{item.personName}</bdi></div>
                          <div className="text-xs text-muted-foreground">
                            {['notes', 'memories', 'discussions'].filter((key) => item[key])
                              .map((key) => t(`familySearch.news.${key}`, { count: item[key], formatted: count(item[key]) })).join(' · ')}
                          </div>
                        </div>
                        <a href={familySearchPersonWebUrl(config, item.personId)} target="_blank" rel="noopener noreferrer" className={buttonClasses({ size: 'md' })}>{t('common.open')}</a>
                        <Button size="md" onClick={async () => setNews(await markFamilySearchFurtherInformationSeen(item.personId))}>{t('familySearch.news.seen')}</Button>
                      </li>
                    ))}
                  </ul>
                ) : nothing}
              </>
            ) : (
              <EmptyState
                icon={UserRoundSearch}
                title={t('familySearch.news.emptyTitle')}
                description={t('familySearch.news.emptyBody')}
                action={<Button size="md" disabled={Boolean(scan)} onClick={onScan}>{t('familySearch.news.check')}</Button>}
              />
            )}
          </>
        ) : null}
      </div>

      {selected ? (
        <PersonSheet
          key={selected.record.recordName}
          entry={selected}
          config={config}
          connected={connected}
          placesById={placesById}
          defaultTaskType={usualTaskType}
          onConnect={() => setSheet({ kind: 'connection' })}
          onChanged={async () => {}}
          onAddTask={onAddTask}
          onExtendTree={(rootId) => setSheet({ kind: 'tree', rootId })}
          onPlace={(personId, row) => { setSheet(null); setPlaces({ names: [row.remote], personId, row }); }}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.kind === 'connection' ? (
        <ConnectionSheet
          config={config}
          message={sheet.message}
          onSaved={(saved) => { setConfig(saved); setSheet(null); }}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.kind === 'merge' ? <MergeSheet config={config} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === 'folders' ? <FamilySearchSourceFoldersSheet onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === 'batch' ? <FamilySearchBatchDownloadSheet config={config} onImportPayloads={onImport} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === 'tree' ? <FamilySearchRemoteTreeSheet rootId={sheet.rootId} config={config} onImportPayloads={onImport} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === 'approve' ? <FamilySearchApproveAllSheet tasks={sheet.tasks} onApprove={finishTask} onClose={() => setSheet(null)} /> : null}
      {sheet?.kind === 'policy' ? <FamilySearchPolicySheet policy={sheet.policy} onAccept={() => onPolicy(true)} onDecline={() => onPolicy(false)} /> : null}
      {places ? <FamilySearchSelectPlaceSheet incomingPlaces={places.names} places={placeRecords} onApply={onPlaces} onCancel={() => setPlaces(null)} /> : null}
    </div>
  );
}
