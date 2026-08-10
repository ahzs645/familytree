import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { SlidersHorizontal, UserPlus } from 'lucide-react';
import { BdiText, LtrText } from '../components/BdiText.jsx';
import { buttonClasses } from '../components/ui/Button.jsx';
import { PersonList } from '../components/interactive/PersonList.jsx';
import { useActivePerson } from '../contexts/ActivePersonContext.jsx';
import { compareStrings, formatInteger, getCurrentLocalization } from '../lib/i18n.js';
import { buildPersonContext } from '../lib/personContext.js';
import { downloadRowsAsCsv, downloadRowsAsJson } from '../lib/listExport.js';
import { isPatrilinealNameTree, loadPersonRows } from '../lib/listData.js';
import { useIsMobile } from '../lib/useIsMobile.js';
import { Select } from '../components/ui/Select.jsx';
import { useListSelection } from '../components/lists/useListSelection.js';
import { useColumnVisibility } from '../components/lists/useColumnVisibility.js';
import { BulkActionBar } from '../components/lists/BulkActionBar.jsx';
import { BulkLabelMenu } from '../components/lists/BulkLabelMenu.jsx';
import { ColumnChooser } from '../components/lists/ColumnChooser.jsx';
import { listToolbarButtonClass } from '../components/lists/listToolbarClasses.js';
import { ListReportPreview, ListReportToolbar, useListReportOptions } from '../components/lists/ListReportWorkbench.jsx';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { logRecordDeleted } from '../lib/changeLog.js';
import { useModal } from '../contexts/ModalContext.jsx';
import { PersonPicker } from '../components/charts/PersonPicker.jsx';
import { findRelationshipPaths } from '../lib/relationshipPath.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { cn } from '../lib/utils.js';
import { PageTitle } from '../components/ui/PageTitle.jsx';
import { useSetPageMeta } from '../contexts/PageMetaContext.jsx';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { GroupBySelect } from '../components/lists/GroupBySelect.jsx';
import { useGroupProfile } from '../components/lists/useGroupProfile.js';
import { useSortProfile } from '../components/lists/useSortProfile.js';
import { decadeDescriptor, initialDescriptor } from '../lib/listGrouping.js';
import { AnchoredPopover } from '../components/ui/AnchoredPopover.jsx';

const ME_PERSON_STORAGE_KEY = 'cloudtreeweb:mePersonId';

const LIST_COLUMN_DEFS = [
  { key: 'fullName', labelKey: 'persons.columns.fullName', alwaysVisible: true },
  // Off unless the tree is actually patrilineal — see isPatrilinealNameTree.
  // A father chain is built for any tree with recorded parents, so leaving this
  // on by default put "بن Samir" under every English name in an English tree.
  { key: 'arabicPatrilinealName', labelKey: 'persons.columns.arabicPatrilinealName', defaultVisible: false },
  { key: 'lifespan', labelKey: 'persons.columns.lifespan' },
  { key: 'outsideFamily', labelKey: 'persons.columns.outsideFamilyMarker' },
  { key: 'bookmarked', labelKey: 'persons.columns.bookmarkedMarker' },
  { key: 'startPerson', labelKey: 'persons.columns.startPersonMarker' },
  { key: 'gender', labelKey: 'persons.columns.gender', defaultVisible: false },
  { key: 'birthDate', labelKey: 'persons.columns.birthDate', defaultVisible: false },
  { key: 'deathDate', labelKey: 'persons.columns.deathDate', defaultVisible: false },
  { key: 'cemetery', labelKey: 'persons.columns.cemetery', defaultVisible: false },
  { key: 'private', labelKey: 'lists.columnLabels.private', defaultVisible: false },
  { key: 'recordId', labelKey: 'lists.columnLabels.recordId', defaultVisible: false },
];

export default function Persons() {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const loaded = await loadPersonRows();
      if (!cancelled) setRows(loaded);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!rows) return <div className="p-10 text-muted-foreground">{t('persons.loading')}</div>;
  return <PersonsPage initialPersons={rows} />;
}

// Split from the loader above so the page mounts with its rows already in hand.
// useColumnVisibility freezes — and immediately persists — its visibility map on
// mount, and the Arabic lineage column's default is derived from those rows, so
// the rows have to exist before this component's first render.
function PersonsPage({ initialPersons }) {
  const { t } = useTranslation();
  const [persons, setPersons] = useState(initialPersons);
  const [context, setContext] = useState(null);
  const [filter, setFilter] = useState('all');
  const [mobilePane, setMobilePane] = useState('list');
  const [mePersonId, setMePersonId] = useState(() => {
    try {
      return localStorage.getItem(ME_PERSON_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [kinshipById, setKinshipById] = useState(new Map());
  const isMobile = useIsMobile();
  const { recordName: sharedActivePersonId, setActivePerson } = useActivePerson();
  const [activeId, setActiveId] = useState(() => (
    initialPersons.some((person) => person.id === sharedActivePersonId)
      ? sharedActivePersonId
      : initialPersons.find((person) => person.startPerson)?.id || initialPersons[0]?.id || null
  ));
  const navigate = useNavigate();
  const modal = useModal();
  const localization = getCurrentLocalization();
  const localizationKey = `${localization.locale}|${localization.direction}|${localization.numberingSystem}|${localization.calendar}`;
  const personSortOptions = useMemo(() => [
    { key: 'name', label: t('persons.sortName'), compare: (a, b) => compareStrings(a.fullName, b.fullName, localization) },
    { key: 'birth', label: t('persons.sortBirth'), compare: (a, b) => (a.birthYear || 99999) - (b.birthYear || 99999) || compareStrings(a.fullName, b.fullName, localization) },
    { key: 'death', label: t('persons.sortDeath'), compare: (a, b) => (a.deathYear || 99999) - (b.deathYear || 99999) || compareStrings(a.fullName, b.fullName, localization) },
  ], [localizationKey, t]);
  const sortProfile = useSortProfile('persons', personSortOptions, 'name');
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    { key: 'surnameInitial', label: t('lists.groups.surnameInitial'), getGroup: (person) => initialDescriptor(person.lastName || person.fullName) || t('persons.unnamedGroup') },
    { key: 'birthDecade', label: t('lists.groups.birthDecade'), getGroup: (person) => {
      const decade = decadeDescriptor(person.birthYear);
      return decade ? { key: decade.key, label: t('lists.groups.decade', { year: decade.year }) } : { key: 'unknown', label: t('lists.groups.unknownBirth') };
    } },
  ], [t]);
  const groupProfile = useGroupProfile('persons', groupOptions, 'surnameInitial');
  const scoped = useScopedRows(persons, { entityType: 'Person', rowIds: (person) => person.id });

  const pick = (id) => {
    setActiveId(id);
    setActivePerson(id);
    if (isMobile) setMobilePane('detail');
  };

  // Publish the row the page opened on; subsequent picks go through pick().
  useEffect(() => {
    if (activeId) setActivePerson(activeId);
    // Mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // An Arabic tree keeps its lineage column; an all-Latin English tree, where
  // the chain is a mechanical artefact, does not. Either way the column chooser
  // can turn it back on, and "Reset defaults" lands on the same answer because
  // it reads defaultVisible from this same list.
  const patrilinealTree = useMemo(
    () => isPatrilinealNameTree(initialPersons, localization),
    [initialPersons, localizationKey]
  );
  const listColumns = useMemo(
    () => LIST_COLUMN_DEFS.map((c) => ({
      key: c.key,
      label: t(c.labelKey),
      alwaysVisible: c.alwaysVisible,
      defaultVisible: c.key === 'arabicPatrilinealName' ? patrilinealTree : c.defaultVisible,
    })),
    [t, patrilinealTree]
  );
  const columnVisibility = useColumnVisibility('persons', listColumns);
  const report = useListReportOptions();
  const exportColumns = useMemo(() => [
    { key: 'fullName', label: t('persons.columns.fullName') },
    { key: 'genderLabel', label: t('persons.columns.gender') },
    { key: 'arabicPatrilinealName', label: t('persons.columns.arabicPatrilinealName') },
    { key: 'birthDate', label: t('persons.columns.birthDate') },
    { key: 'deathDate', label: t('persons.columns.deathDate') },
    { key: 'outsideFamily', label: t('persons.outsideFamily') },
    { key: 'cemetery', label: t('persons.cemetery') },
    { key: 'cemeteryLocation', label: t('persons.cemeteryLocation') },
    { key: 'graveNumber', label: t('persons.graveNumber') },
    { key: 'bookmarked', label: t('persons.bookmarked') },
    { key: 'startPerson', label: t('persons.startPerson') },
    { key: 'id', label: t('lists.columnLabels.recordId') },
  ], [t]);

  const bulkDelete = async () => {
    if (!selection.count) return;
    if (!(await modal.confirm(t('persons.deleteConfirm', { count: selection.count }), { title: t('persons.deleteTitle'), okLabel: t('persons.deleteOk'), destructive: true }))) return;
    const data = getAppDataClient();
    for (const id of selection.selectedIds) {
      await data.records.delete(id);
      await logRecordDeleted(id, 'Person');
    }
    selection.clear();
    const rows = await loadPersonRows();
    setPersons(rows);
  };

  const bulkExport = () => {
    const rows = persons.filter((p) => selection.isSelected(p.id));
    downloadRowsAsCsv('persons-selected', rows, exportColumns);
  };

  const visiblePersons = useMemo(() => {
    const next = scoped.rows.filter((person) => {
      if (filter === 'bookmarked') return person.bookmarked;
      if (filter === 'start') return person.startPerson;
      if (filter === 'missing-birth') return !person.birthDate;
      if (filter === 'missing-death') return !person.deathDate;
      if (filter === 'outside-family') return person.outsideFamily;
      return true;
    });
    return sortProfile.sort(next);
  }, [scoped.rows, filter, sortProfile.sort]);
  const allVisibleIds = useMemo(() => visiblePersons.map((person) => person.id), [visiblePersons]);
  const selection = useListSelection(allVisibleIds);

  useEffect(() => {
    if (!visiblePersons.length) {
      setActiveId(null);
      return;
    }
    if (!activeId || !visiblePersons.some((person) => person.id === activeId)) {
      setActiveId(visiblePersons[0].id);
      setActivePerson(visiblePersons[0].id);
    }
  }, [activeId, setActivePerson, visiblePersons]);

  useEffect(() => {
    if (!activeId) {
      setContext(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const next = await buildPersonContext(activeId);
      if (!cancelled) setContext(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeId]);

  const active = persons.find((person) => person.id === activeId);
  const mePerson = persons.find((person) => person.id === mePersonId) || null;

  useEffect(() => {
    try {
      if (mePersonId) localStorage.setItem(ME_PERSON_STORAGE_KEY, mePersonId);
      else localStorage.removeItem(ME_PERSON_STORAGE_KEY);
    } catch {
      /* localStorage can be unavailable */
    }
  }, [mePersonId]);

  useEffect(() => {
    if (!mePersonId || !visiblePersons.length) {
      setKinshipById(new Map());
      return;
    }
    let cancelled = false;
    (async () => {
      const pairs = await Promise.all(visiblePersons.map(async (person) => {
        if (person.id === mePersonId) return [person.id, { label: t('common.me'), self: true }];
        const result = await findRelationshipPaths(mePersonId, person.id, {
          maxPaths: 1,
          maxDepth: 8,
          localization,
        });
        return [person.id, result.paths[0] ? { label: result.paths[0].label, path: result.paths[0] } : null];
      }));
      if (!cancelled) setKinshipById(new Map(pairs.filter(([, value]) => value)));
    })();
    return () => {
      cancelled = true;
    };
  }, [mePersonId, visiblePersons, localizationKey]);

  const openTree = () => {
    if (!activeId) return;
    setActivePerson(activeId);
    navigate('/tree');
  };

  const summaryLine = t('persons.summary', {
    visible: formatInteger(visiblePersons.length, localization),
    total: formatInteger(persons.length, localization),
  });
  // The phone's app bar shows this under the page name, so the page does not
  // need a row for it.
  useSetPageMeta(isMobile ? summaryLine : null);

  const filterOptions = [
    { value: 'all', label: t('persons.all') },
    { value: 'bookmarked', label: t('persons.bookmarked') },
    { value: 'start', label: t('persons.startPerson') },
    { value: 'missing-birth', label: t('persons.missingBirth') },
    { value: 'missing-death', label: t('persons.missingDeath') },
    { value: 'outside-family', label: t('persons.outsideFamily') },
  ];
  const sortOptions = personSortOptions.map((option) => ({ value: option.key, label: option.label }));

  // "New person" is the one action someone reviewing a shared tree comes here
  // to find. On mobile it sits in the header next to the filter toggle rather
  // than inside the filter popover, where it was an unlabelled icon two taps
  // deep.
  const newPersonAction = (
    <button
      type="button"
      onClick={() => navigate('/person/new', { state: { intent: 'create' } })}
      className={cn(
        listToolbarButtonClass,
        'border-primary/60 text-interactive',
        isMobile && 'h-9 w-9 justify-center px-0',
      )}
      title={t('persons.newPerson', { defaultValue: 'New person' })}
      aria-label={t('persons.newPerson', { defaultValue: 'New person' })}
    >
      <UserPlus size={isMobile ? 17 : 15} className="flex-shrink-0" />
      <span className="hidden sm:inline">{t('persons.newPerson', { defaultValue: 'New person' })}</span>
    </button>
  );

  const listActions = (
    <>
      {!isMobile && newPersonAction}
      {/* Column chooser and report workbench need desktop width; on a phone
          they overflow the toolbar, leaving export as the useful action. */}
      {!isMobile && (
        <ColumnChooser
          columns={listColumns}
          isVisible={columnVisibility.isVisible}
          onToggle={columnVisibility.toggle}
          onReset={columnVisibility.resetToDefaults}
        />
      )}
      {!isMobile && (
        <ListReportToolbar
          title={t('persons.listTitle')}
          rows={visiblePersons}
          columns={exportColumns}
          options={report.options}
          update={report.update}
          updateInfoColumn={report.updateInfoColumn}
          onPreviewChange={(previewMode) => report.update('previewMode', previewMode)}
          compact
        />
      )}
      <ExportMenu
        onCsv={() => downloadRowsAsCsv('persons-list', visiblePersons, exportColumns)}
        onJson={() => downloadRowsAsJson('persons-list', visiblePersons, exportColumns)}
        t={t}
      />
    </>
  );

  const filterControls = (
    <>
      <label className="sr-only md:not-sr-only md:text-xs md:text-muted-foreground" htmlFor="persons-filter">{t('persons.filter')}</label>
      <Select
        id="persons-filter"
        value={filter}
        onChange={setFilter}
        options={filterOptions}
        ariaLabel={t('persons.filterAria')}
        className="w-full md:w-48"
        triggerClassName="h-8 text-xs"
      />
      <label className="sr-only md:not-sr-only md:text-xs md:text-muted-foreground" htmlFor="persons-sort">{t('persons.sort')}</label>
      <Select
        id="persons-sort"
        value={sortProfile.sortKey}
        onChange={sortProfile.setSortKey}
        options={sortOptions}
        ariaLabel={t('persons.sortAria')}
        className="w-full md:w-48"
        triggerClassName="h-8 text-xs"
      />
      <ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} className="col-span-2" />
      <GroupBySelect value={groupProfile.groupKey} onChange={groupProfile.setGroupKey} options={groupOptions} className="col-span-2" />
      <div className="col-span-2 w-full rounded-md border border-border/70 bg-muted/40 p-2.5 md:w-[360px]">
        <label className="mb-1 block text-xs font-medium text-foreground" htmlFor="persons-relationship-reference">
          {t('persons.relationshipReference')}
        </label>
        <div className="flex min-w-0 items-center gap-2">
          <PersonPicker
            id="persons-relationship-reference"
            persons={persons}
            value={mePersonId}
            onChange={setMePersonId}
            ariaLabel={t('persons.relationshipReference')}
            searchAriaLabel={t('persons.searchRelationshipReference')}
            placeholder={t('persons.relationshipReferencePlaceholder')}
            className="max-w-none flex-1"
            triggerClassName="h-8 text-xs"
          />
          {mePersonId ? (
            <button
              type="button"
              onClick={() => setMePersonId('')}
              className="h-8 shrink-0 rounded-md border border-border bg-secondary px-2.5 text-xs text-muted-foreground hover:bg-accent"
              aria-label={t('persons.clearRelationshipReference')}
            >
              {t('common.clear')}
            </button>
          ) : null}
        </div>
        <div className="mt-1.5 text-2xs leading-relaxed text-muted-foreground">
          {mePerson
            ? t('persons.meHint', { name: mePerson.fullName })
            : t('persons.relationshipReferenceHint')}
        </div>
      </div>
    </>
  );

  // Sit beside the search field on a phone rather than on a row of their own.
  const mobileSearchActions = (
    <>
      {newPersonAction}
      <MobileFiltersMenu label={t('persons.filter')}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {listActions}
        </div>
        <div className="grid grid-cols-1 gap-2">
          {filterControls}
        </div>
      </MobileFiltersMenu>
    </>
  );

  return (
    <div className="flex flex-col h-full">
      <header className="hidden border-b border-border bg-card px-3 py-2 md:block md:px-5 md:py-3">
        <div className="flex items-start gap-2 md:mb-3">
          <div className="min-w-0 flex-1">
            <PageTitle className="text-base font-semibold leading-tight">{t('persons.heading')}</PageTitle>
            <div className="hidden text-xs text-muted-foreground md:block">{summaryLine}</div>
          </div>
          {!isMobile && (
            <div className="flex flex-wrap items-center gap-2">
              {listActions}
            </div>
          )}
        </div>
        {!isMobile ? (
          <div className="flex flex-wrap items-start gap-3">
            {filterControls}
          </div>
        ) : null}
      </header>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {(!isMobile || mobilePane === 'list') && (
          <div className={isMobile ? 'w-full' : 'w-[min(320px,48vw)] flex-shrink-0 flex flex-col'}>
            {selection.count > 0 ? (
              <div className="px-3 pt-3">
                <BulkActionBar count={selection.count} onClear={selection.clear}>
                  {!selection.allSelected ? <button type="button" onClick={selection.selectAll} className="border border-border rounded-md px-2.5 py-1 text-xs hover:bg-accent">{t('lists.selectAll')}</button> : null}
                  <BulkLabelMenu selectedIds={selection.selectedIds} recordType="Person" onAssigned={() => selection.clear()} />
                  <button type="button" onClick={bulkExport} className="border border-border rounded-md px-2.5 py-1 text-xs hover:bg-accent">{t('lists.exportSelected')}</button>
                  <button type="button" onClick={bulkDelete} className="border border-destructive text-destructive-text rounded-md px-2.5 py-1 text-xs hover:bg-destructive/10">{t('common.delete')}</button>
                </BulkActionBar>
              </div>
            ) : null}
            <PersonList
              searchRowActions={isMobile ? mobileSearchActions : null}
              persons={visiblePersons}
              activeId={activeId}
              onPick={pick}
              selection={new Set(selection.selectedIds)}
              onToggleSelect={selection.toggle}
              visibleColumns={new Set(columnVisibility.visibleColumns.map((c) => c.key))}
              groupBy={groupProfile.activeGroup}
              renderBadge={(person) => {
                const kinship = kinshipById.get(person.id);
                if (!kinship) return null;
                return (
                  <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-2xs font-semibold ${kinship.self ? 'border-amber-400 bg-amber-100 text-amber-900' : 'border-primary/40 bg-primary/10 text-interactive'}`}>
                    <BdiText>{kinship.label}</BdiText>
                  </span>
                );
              }}
            />
          </div>
        )}
        {report.options.previewMode ? (
          <div className="flex-1 min-w-0 overflow-auto">
            <ListReportPreview title={t('persons.listTitle')} rows={visiblePersons} columns={exportColumns} options={report.options} />
          </div>
        ) : (!isMobile || mobilePane === 'detail') && (
        <div className="flex-1 min-w-0 overflow-auto">
          {active ? (
            <div className="p-4 md:p-6 max-w-5xl">
              {isMobile && (
                <button
                  type="button"
                  onClick={() => setMobilePane('list')}
                  className="mb-3 text-sm text-interactive font-semibold py-2 px-1 min-h-10"
                >
                  {t('persons.backToList')}
                </button>
              )}
              <div className="flex flex-wrap items-start gap-3 mb-5">
                <div className="me-auto min-w-0">
                  <h2 className="text-2xl font-semibold truncate"><BdiText>{active.fullName}</BdiText></h2>
                  <div className="text-sm text-muted-foreground mt-1 flex flex-wrap items-baseline gap-1.5">
                    <span>{active.genderLabel}</span>
                    <span aria-hidden="true">·</span>
                    <LtrText>{active.birthDate || t('persons.birthUnknown')}</LtrText>
                    <span aria-hidden="true">-</span>
                    <LtrText>{active.deathDate || t('persons.deathUnknown')}</LtrText>
                  </div>
                  {kinshipById.get(active.id) ? (
                    <div className="mt-2 inline-flex rounded-full border border-primary/40 bg-primary/10 px-2 py-1 text-xs font-semibold text-interactive">
                      <BdiText>{kinshipById.get(active.id).label}</BdiText>
                    </div>
                  ) : null}
                  {/* Same rule and same bidi handling as the list row: shown
                      when the lineage column is on, and left to follow the
                      surrounding direction instead of forcing RTL. */}
                  {columnVisibility.isVisible('arabicPatrilinealName') && active.arabicPatrilinealName && !active.nameIsPatrilineal ? (
                    <div className="mt-2 text-sm text-muted-foreground">
                      <BdiText>{active.arabicPatrilinealName}</BdiText>
                    </div>
                  ) : null}
                  {active.outsideFamily ? (
                    <div className="mt-2 inline-flex rounded-full border border-violet-400/50 bg-violet-500/10 px-2 py-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
                      {t('persons.outsideFamily')}
                    </div>
                  ) : null}
                </div>
                <button onClick={openTree} className="bg-secondary text-foreground border border-border rounded-md px-3 py-2 text-xs">
                  {t('persons.openTree')}
                </button>
                <Link to={`/person/${active.id}`} className={buttonClasses({ variant: 'primary', size: 'md', className: 'text-xs' })}>
                  {t('persons.editor')}
                </Link>
              </div>

              <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3 mb-5">
                <SummaryBox label={t('persons.parents')} value={context?.parents?.length || 0} localization={localization} />
                <SummaryBox label={t('persons.partnerFamilies')} value={context?.families?.length || 0} localization={localization} />
                <SummaryBox label={t('glossary.event')} value={context?.events?.length || 0} localization={localization} />
                <SummaryBox label={t('glossary.fact')} value={context?.facts?.length || 0} localization={localization} />
                <SummaryBox label={t('persons.milkKinship')} value={context?.milkKinships?.length || 0} localization={localization} />
              </div>

              {(active.cemetery || active.cemeteryLocation || active.graveNumber) ? (
                <section className="mb-5">
                  <h3 className="text-xs uppercase font-semibold tracking-wide text-muted-foreground mb-2">{t('persons.graveCemetery')}</h3>
                  <div className="border border-border rounded-md p-3 bg-card text-sm grid gap-2 sm:grid-cols-3">
                    {active.cemetery ? <InfoCell label={t('persons.cemetery')} value={active.cemetery} /> : null}
                    {active.cemeteryLocation ? <InfoCell label={t('persons.cemeteryLocation')} value={active.cemeteryLocation} /> : null}
                    {active.graveNumber ? <InfoCell label={t('persons.graveNumber')} value={active.graveNumber} /> : null}
                  </div>
                </section>
              ) : null}

              {context?.milkKinships?.length ? (
                <section className="mb-5">
                  <h3 className="text-xs uppercase font-semibold tracking-wide text-muted-foreground mb-2">{t('persons.milkKinshipHeading')}</h3>
                  <div className="grid gap-2">
                    {context.milkKinships.map((milk) => (
                      <div key={milk.recordName} className="border border-border rounded-md p-3 bg-card text-sm">
                        <div className="grid gap-2 sm:grid-cols-3">
                          <InfoCell label={t('persons.nursingMother')} value={milk.nursingMotherName || '—'} />
                          <InfoCell label={t('persons.milkFather')} value={milk.milkFatherName || '—'} />
                          <InfoCell label={t('persons.breastfedChild')} value={milk.childName || '—'} />
                        </div>
                        {(milk.startDate || milk.endDate || milk.notes) ? (
                          <div className="mt-2 text-xs text-muted-foreground">
                            {[milk.startDate, milk.endDate].filter(Boolean).length ? <LtrText>{[milk.startDate, milk.endDate].filter(Boolean).join(' - ')}</LtrText> : null}
                            {milk.notes ? <> · <BdiText>{milk.notes}</BdiText></> : ''}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </section>
              ) : null}

              <section className="mb-5">
                <h3 className="text-xs uppercase font-semibold tracking-wide text-muted-foreground mb-2">{t('persons.parents')}</h3>
                {context?.parents?.length ? (
                  <div className="grid gap-2">
                    {context.parents.map((family) => {
                      const roles = [
                        { person: family.man, label: t('glossary.father') },
                        { person: family.woman, label: t('glossary.mother') },
                      ].filter((entry) => entry.person);
                      return (
                        <div key={family.family.recordName} className="border border-border rounded-md p-3 bg-card grid gap-3 sm:grid-cols-2">
                          {roles.map(({ person, label }) => (
                            <div key={person.recordName} className="flex flex-col gap-0.5">
                              <span className="text-2xs uppercase tracking-wide text-muted-foreground">{label}</span>
                              <Link to={`/person/${person.recordName}`} className="text-interactive text-sm">
                                <BdiText>{person.fullName}</BdiText>
                              </Link>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">{t('common.noData')}</div>
                )}
              </section>

              <section>
                <h3 className="text-xs uppercase font-semibold tracking-wide text-muted-foreground mb-2">{t('persons.partnerFamilies')}</h3>
                {context?.families?.length ? (
                  <div className="grid gap-2">
                    {context.families.map((family) => (
                      <div key={family.family.recordName} className="border border-border rounded-md p-3 bg-card">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="text-muted-foreground">{t('persons.withPartner')}</span>
                          {family.partner ? (
                            <Link to={`/person/${family.partner.recordName}`} className="text-interactive"><BdiText>{family.partner.fullName}</BdiText></Link>
                          ) : (
                            <span>{t('persons.unknownPartner')}</span>
                          )}
                          <Link to={`/family/${family.family.recordName}`} className="ms-auto text-xs text-interactive">{t('persons.openFamily')}</Link>
                        </div>
                        <div className="text-xs text-muted-foreground mt-2">
                          {family.children.length ? t('persons.children', { count: family.children.length }) : t('persons.noChildren')}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">{t('persons.noPartnerFamilies')}</div>
                )}
              </section>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-muted-foreground">{t('persons.detailEmpty')}</div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}

function SummaryBox({ label, value, localization }) {
  return (
    <div className="border border-border rounded-md bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold mt-1">{formatInteger(value || 0, localization)}</div>
    </div>
  );
}

function InfoCell({ label, value }) {
  return (
    <div>
      <div className="text-2xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 break-words"><BdiText>{value}</BdiText></div>
    </div>
  );
}

function ExportMenu({ onCsv, onJson, t }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (event) => {
      if (ref.current && !ref.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={listToolbarButtonClass}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {t('persons.exportLabel')}
        <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden="true"><path fill="currentColor" d="M2 4l4 4 4-4z" /></svg>
      </button>
      {open ? (
        <AnchoredPopover
          anchorRef={buttonRef}
          align="end"
          maxHeight={200}
          role="menu"
          className="w-40 rounded-md border border-border bg-popover text-popover-foreground shadow-lg py-1"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onCsv(); }}
            className="block w-full text-start px-3 py-2 text-sm hover:bg-accent"
          >
            {t('persons.exportCsv')}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => { setOpen(false); onJson(); }}
            className="block w-full text-start px-3 py-2 text-sm hover:bg-accent"
          >
            {t('persons.exportJson')}
          </button>
        </AnchoredPopover>
      ) : null}
    </div>
  );
}

function MobileFiltersMenu({ label, children }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-secondary text-foreground hover:bg-accent"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <SlidersHorizontal size={17} />
      </button>
      {open ? (
        <AnchoredPopover
          anchorRef={buttonRef}
          align="end"
          gap={8}
          maxHeight="80vh"
          role="dialog"
          aria-label={label}
          className="w-[min(22rem,calc(100vw-1.5rem))] rounded-md border border-border bg-card p-3 shadow-xl"
        >
          {children}
        </AnchoredPopover>
      ) : null}
    </div>
  );
}
