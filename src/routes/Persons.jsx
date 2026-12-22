import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ListChecks, TreePine, UserPlus } from 'lucide-react';
import { BdiText } from '../components/BdiText.jsx';
import { Button, buttonClasses } from '../components/ui/Button.jsx';
import { PersonProfile, usePersonProfile } from '../components/profile/PersonProfile.jsx';
import { PersonList } from '../components/interactive/PersonList.jsx';
import { useActivePerson } from '../contexts/ActivePersonContext.jsx';
import { formatInteger, getCurrentLocalization } from '../lib/i18n.js';
import { formatEventDate } from '../utils/formatDate.js';
import { isPatrilinealNameTree, loadPersonRows } from '../lib/listData.js';
import { comparePersonNames } from '../lib/nameFormat.js';
import { hasRealName } from '../lib/personDisplayName.js';
import { useIsMobile } from '../lib/useIsMobile.js';
import { Select } from '../components/ui/Select.jsx';
import { useListSelection } from '../components/lists/useListSelection.js';
import { useColumnVisibility } from '../components/lists/useColumnVisibility.js';
import { RecordBulkBar } from '../components/lists/RecordBulkBar.jsx';
import { ColumnChooser } from '../components/lists/ColumnChooser.jsx';
import { FiltersMenu } from '../components/lists/FiltersMenu.jsx';
import { ListActionsMenu, ListReportPreview, useListReportOptions } from '../components/lists/ListReportWorkbench.jsx';
import { PersonPicker } from '../components/charts/PersonPicker.jsx';
import { useMyRelatives } from '../lib/kinship/useMyRelatives.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { ListHeader, PrimaryAction } from '../components/lists/ListHeader.jsx';
import { useSetPageMeta } from '../contexts/PageMetaContext.jsx';
import { ScopeFilterSelect } from '../components/lists/ScopeFilterSelect.jsx';
import { useScopedRows } from '../components/lists/useScopedRows.js';
import { GroupBySelect } from '../components/lists/GroupBySelect.jsx';
import { useGroupProfile } from '../components/lists/useGroupProfile.js';
import { useSortProfile } from '../components/lists/useSortProfile.js';
import { decadeDescriptor, initialDescriptor } from '../lib/listGrouping.js';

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
  const [filter, setFilter] = useState('all');
  const { meId: mePersonId, setMeId: setMePersonId, relationOf } = useMyRelatives();
  const [selecting, setSelecting] = useState(false);
  const isMobile = useIsMobile();
  const { recordName: sharedActivePersonId, setActivePerson } = useActivePerson();
  const [activeId, setActiveId] = useState(() => (
    initialPersons.some((person) => person.id === sharedActivePersonId)
      ? sharedActivePersonId
      : initialPersons.find((person) => person.startPerson)?.id || initialPersons[0]?.id || null
  ));
  const navigate = useNavigate();
  const localization = getCurrentLocalization();
  const localizationKey = `${localization.locale}|${localization.direction}|${localization.numberingSystem}|${localization.calendar}`;
  const personSortOptions = useMemo(() => [
    { key: 'name', label: t('persons.sortName'), compare: (a, b) => comparePersonNames(a, b, localization) },
    { key: 'birth', label: t('persons.sortBirth'), compare: (a, b) => (a.birthYear || 99999) - (b.birthYear || 99999) || comparePersonNames(a, b, localization) },
    { key: 'death', label: t('persons.sortDeath'), compare: (a, b) => (a.deathYear || 99999) - (b.deathYear || 99999) || comparePersonNames(a, b, localization) },
  ], [localizationKey, t]);
  const sortProfile = useSortProfile('persons', personSortOptions, 'name');
  const groupOptions = useMemo(() => [
    { key: 'none', label: t('lists.groups.none') },
    // A person with no recorded name has no initial to file under. Falling back
    // to `fullName` filed all 32 of them under "N", because that is the first
    // letter of the placeholder "No name recorded" — and under a different
    // letter in every locale. The unnamed bucket already existed; it just never
    // fired, since the placeholder is a perfectly non-empty string.
    { key: 'surnameInitial', label: t('lists.groups.surnameInitial'), getGroup: (person) => {
      if (person.lastName) return initialDescriptor(person.lastName) || t('persons.unnamedGroup');
      if (!hasRealName(person)) return t('persons.unnamedGroup');
      return initialDescriptor(person.fullName) || t('persons.unnamedGroup');
    } },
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
    // One screen at a time on a phone: the profile is its own page there.
    if (isMobile) navigate(`/person/${encodeURIComponent(id)}`);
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
    { key: 'birthDate', label: t('persons.columns.birthDate'), render: (person) => (person.birthDate ? formatEventDate(person.birthDate) : '') },
    { key: 'deathDate', label: t('persons.columns.deathDate'), render: (person) => (person.deathDate ? formatEventDate(person.deathDate) : '') },
    { key: 'outsideFamily', label: t('persons.outsideFamily') },
    { key: 'cemetery', label: t('persons.cemetery') },
    { key: 'cemeteryLocation', label: t('persons.cemeteryLocation') },
    { key: 'graveNumber', label: t('persons.graveNumber') },
    { key: 'bookmarked', label: t('persons.bookmarked') },
    { key: 'startPerson', label: t('persons.startPerson') },
    { key: 'id', label: t('lists.columnLabels.recordId') },
  ], [t]);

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

  const active = persons.find((person) => person.id === activeId);
  // Arrowing down the list should not flash the pane empty between people.
  const loaded = usePersonProfile(isMobile ? null : activeId);
  const lastProfile = useRef(null);
  if (loaded !== undefined) lastProfile.current = loaded;
  const profile = active && lastProfile.current;
  // The same rule as the list row: only when the lineage column is on.
  const showLineage = active && columnVisibility.isVisible('arabicPatrilinealName') && !active.nameIsPatrilineal;
  const mePerson = persons.find((person) => person.id === mePersonId) || null;

  const openTree = () => {
    if (!activeId) return;
    setActivePerson(activeId);
    navigate('/tree');
  };

  // The phone's app bar shows this under the page name.
  const summaryLine = t('persons.summary', {
    visible: formatInteger(visiblePersons.length, localization),
    total: formatInteger(persons.length, localization),
  });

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

  const newPerson = { label: t('persons.newPerson'), icon: UserPlus, onClick: () => navigate('/person/new') };
  const stopSelecting = () => {
    selection.clear();
    setSelecting(false);
  };
  const listMenu = (
    <ListActionsMenu
      title={t('persons.listTitle')}
      filename="persons-list"
      rows={visiblePersons}
      columns={exportColumns}
      report={isMobile ? null : report}
      items={[isMobile && !selecting && { key: 'select', label: t('lists.selectMode'), icon: ListChecks, onSelect: () => setSelecting(true) }]}
    />
  );

  const filterControls = (
    <>
      {/* Visible at every width: in the toolbar row it captions the select
          beside it, and in the phone's filters menu it captions the select
          under it. It used to be sr-only below md, which left the menu's
          selects with no caption at all. */}
      <label className="text-xs text-muted-foreground" htmlFor="persons-filter">{t('persons.filter')}</label>
      <Select
        id="persons-filter"
        value={filter}
        onChange={setFilter}
        options={filterOptions}
        ariaLabel={t('persons.filterAria')}
        className="w-full"
        triggerClassName="h-10 text-sm fine:h-8"
      />
      <label className="text-xs text-muted-foreground" htmlFor="persons-sort">{t('persons.sort')}</label>
      <Select
        id="persons-sort"
        value={sortProfile.sortKey}
        onChange={sortProfile.setSortKey}
        options={sortOptions}
        ariaLabel={t('persons.sortAria')}
        className="w-full"
        triggerClassName="h-10 text-sm fine:h-8"
      />
      <ScopeFilterSelect value={scoped.scopeId} onChange={scoped.setScopeId} scopes={scoped.scopes} loading={scoped.loading} error={scoped.error} className="col-span-2" />
      <GroupBySelect value={groupProfile.groupKey} onChange={groupProfile.setGroupKey} options={groupOptions} className="col-span-2" />
      <div className="border-t border-border pt-3">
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
              className="h-8 shrink-0 rounded-md bg-secondary px-2.5 text-xs text-muted-foreground hover:bg-accent"
              aria-label={t('persons.clearRelationshipReference')}
            >
              {t('common.clear')}
            </button>
          ) : null}
        </div>
        <div className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          {mePerson
            ? t('persons.meHint', { name: mePerson.fullName })
            : t('persons.relationshipReferenceHint')}
        </div>
      </div>
    </>
  );

  const activeFilterCount = [
    filter !== 'all',
    Boolean(scoped.scopeId),
    Boolean(mePersonId),
  ].filter(Boolean).length;

  return (
    <div className="flex flex-col h-full">
      {/* A phone has one row for all of this, beside the list's search field. */}
      {isMobile ? null : (
        <ListHeader
          title={t('persons.heading')}
          summary={summaryLine}
          filters={<FiltersMenu showLabel activeCount={activeFilterCount}>{filterControls}</FiltersMenu>}
          menu={(
            <>
              <ColumnChooser
                columns={listColumns}
                isVisible={columnVisibility.isVisible}
                onToggle={columnVisibility.toggle}
                onReset={columnVisibility.resetToDefaults}
              />
              {listMenu}
            </>
          )}
          primaryAction={newPerson}
        />
      )}

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className={isMobile ? 'flex w-full flex-col' : 'w-[min(320px,48vw)] flex-shrink-0 flex flex-col'}>
          {selection.count > 0 || selecting ? (
            <div className="px-3 pt-3">
              <RecordBulkBar
                selection={selection}
                recordType="Person"
                exportRows={persons}
                exportColumns={exportColumns}
                exportFilename="persons-selected"
                onDeleted={async () => setPersons(await loadPersonRows())}
                onDone={selecting ? stopSelecting : null}
              />
            </div>
          ) : null}
          <PersonList
            searchRowActions={isMobile ? (
              <>
                <FiltersMenu activeCount={activeFilterCount}>{filterControls}</FiltersMenu>
                {listMenu}
                <PrimaryAction action={newPerson} />
              </>
            ) : null}
            persons={visiblePersons}
            activeId={activeId}
            onPick={selecting ? selection.toggle : pick}
            selection={new Set(selection.selectedIds)}
            onToggleSelect={isMobile && !selecting ? null : selection.toggle}
            visibleColumns={new Set(columnVisibility.visibleColumns.map((c) => c.key))}
            groupBy={groupProfile.activeGroup}
            renderBadge={(person) => {
              const kinship = relationOf(person.id);
              if (!kinship) return null;
              return (
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-2xs font-semibold ${kinship.self ? 'bg-primary text-primary-foreground' : 'bg-selected text-interactive'}`}>
                  <BdiText>{kinship.label}</BdiText>
                </span>
              );
            }}
          />
        </div>
        {report.options.previewMode ? (
          <div className="flex-1 min-w-0 overflow-auto">
            <ListReportPreview title={t('persons.listTitle')} rows={visiblePersons} columns={exportColumns} options={report.options} />
          </div>
        ) : !isMobile && (
        <div className="flex-1 min-w-0 overflow-auto">
          {profile ? (
            <PersonProfile
              profile={profile}
              relation={relationOf(activeId)?.label}
              lineage={showLineage ? active.arabicPatrilinealName : ''}
              editPath={(section) => `/person/${encodeURIComponent(activeId)}?edit=${section}`}
              actions={(
                <>
                  <Button size="md" onClick={openTree}>
                    <TreePine size={16} aria-hidden="true" />
                    {t('persons.openTree')}
                  </Button>
                  <Link to={`/person/${encodeURIComponent(activeId)}`} className={buttonClasses({ variant: 'primary', size: 'md' })}>
                    {t('persons.openProfile')}
                  </Link>
                </>
              )}
            />
          ) : active ? null : (
            <div className="h-full flex items-center justify-center text-muted-foreground">{t('persons.detailEmpty')}</div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
