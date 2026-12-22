/**
 * The interactive tree: one bar, one canvas in one of six views, and the
 * details of the selected person beside it.
 *
 * Two people matter here. The *focus* person is the one the tree is drawn
 * around; it is the app's active person and is kept across pages. The
 * *selected* person is the one whose details are open. One press selects, two
 * presses make that person the focus.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Minimize } from 'lucide-react';
import { useActivePerson } from '../../contexts/ActivePersonContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { confirmDelete } from '../../lib/confirmDelete.js';
import { localizeNoName } from '../../lib/personDisplayName.js';
import { buildFamilyTreeViewModel, buildPersonContext } from '../../lib/personContext.js';
import { deleteFamily, deletePerson } from '../../lib/subtree.js';
import {
  buildDescendantTree,
  buildInteractiveFamilyGraph,
  findLargestDescendantRoot,
  findStartPerson,
  listAllPersons,
} from '../../lib/treeQuery.js';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { NoDataYet } from '../NoDataYet.jsx';
import { Button } from '../ui/Button.jsx';
import { FamilyTreeView } from './FamilyTreeView.jsx';
import { FlatInteractiveTreeView } from './FlatInteractiveTreeView.jsx';
import { resolveInitialTreePersonId } from './initialTreePerson.js';
import { PersonFocus } from './PersonFocus.jsx';
import { PersonInspector } from './PersonInspector.jsx';
import { PersonList } from './PersonList.jsx';
import { SunTreeView } from './SunTreeView.jsx';
import { ThreeDTreeView } from './ThreeDTreeView.jsx';
import { OptionsPanel } from './threeDTree/OptionsPanel.jsx';
import { PersonContextMenu } from './threeDTree/overlays.jsx';
import { defaultViewerOptions, persistViewerOptions, readInitialViewerOptions } from './threeDTree/viewerOptions.js';
import { TraumatreeCanvasView } from './TraumatreeCanvasView.jsx';
import { TreeHint, TreeToolbar } from './TreeToolbar.jsx';
import { GRAPH_VIEW_MODES, normalizeTreeViewMode, persistTreeViewMode, readInitialTreeViewMode } from './treeViewMode.js';
import { useKinshipTo } from './useKinshipTo.js';
import { usePersonContextMenu } from './usePersonContextMenu.js';

/** Share of the canvas the details cover when they open as a sheet. */
const SHEET_COVERS = 0.5;
const SUN_GENERATIONS = 9;

const setShellHidden = (hidden) => {
  window.dispatchEvent(new CustomEvent('cloudtreeweb:navigation-visibility', { detail: { hidden } }));
};

export function InteractiveTreeApp() {
  const { t } = useTranslation();
  const modal = useModal();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const { recordName: activeId, setActivePerson } = useActivePerson();
  // One menu for every view drawn in the DOM: right click, or a long press on a
  // touch screen. The 3D view finds people on its own canvas.
  const personMenu = usePersonContextMenu();

  const [persons, setPersons] = useState([]);
  const [status, setStatus] = useState('loading');
  const [dataVersion, setDataVersion] = useState(0);
  const [viewMode, setViewMode] = useState(() => readInitialTreeViewMode(searchParams));
  const [viewerOptions, setViewerOptions] = useState(readInitialViewerOptions);
  const [selectedId, setSelectedId] = useState(null);
  const [panel, setPanel] = useState(null); // 'options' | null; the details open with a selection
  const [showPeople, setShowPeople] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  // People whose further relatives were opened in place, by their pin.
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [view, setView] = useState({ kind: null, data: null });
  const stageRef = useRef(null);

  useEffect(() => { persistTreeViewMode(viewMode); }, [viewMode]);
  useEffect(() => { persistViewerOptions(viewerOptions); }, [viewerOptions]);

  const focus = useCallback((id) => {
    if (!id) return;
    setActivePerson(id);
    setExpandedIds((current) => (current.size ? new Set() : current));
  }, [setActivePerson]);

  // Who to open on: the person in the address, else the one last looked at.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const list = await listAllPersons({ onScreen: true });
      if (cancelled) return;
      setPersons(list);
      if (!list.length) {
        setStatus('empty');
        return;
      }
      const [startPerson, largestRoot] = await Promise.all([findStartPerson(), findLargestDescendantRoot()]);
      if (cancelled) return;
      setActivePerson(resolveInitialTreePersonId({
        persons: list,
        activeId: searchParams.get('person') || activeId,
        startPerson,
        largestRoot,
      }));
      setStatus('ready');
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A link to /tree?person=… or ?view=… followed while the tree is open.
  const requestedPerson = searchParams.get('person');
  const requestedView = normalizeTreeViewMode(searchParams.get('view'), null);
  useEffect(() => {
    if (status !== 'ready' || (!requestedPerson && !requestedView)) return;
    if (requestedPerson && persons.some((person) => person.recordName === requestedPerson)) focus(requestedPerson);
    if (requestedView) setViewMode(requestedView);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      next.delete('person');
      next.delete('view');
      return next;
    }, { replace: true });
  }, [status, requestedPerson, requestedView, persons, focus, setSearchParams]);

  // Only what the view on screen draws is loaded.
  const kind = GRAPH_VIEW_MODES.includes(viewMode) ? 'graph' : viewMode;
  const { ancestorGenerations, descendantGenerations } = viewerOptions;
  useEffect(() => {
    if (!activeId || status !== 'ready') return undefined;
    let cancelled = false;
    const options = { onScreen: true };
    const load = {
      graph: () => buildInteractiveFamilyGraph(activeId, {
        ...options,
        maxAncestorGenerations: ancestorGenerations,
        maxDescendantGenerations: descendantGenerations,
        expandedIds: [...expandedIds],
      }),
      sun: () => buildDescendantTree(activeId, SUN_GENERATIONS, options),
      family: () => buildFamilyTreeViewModel(activeId, options),
      details: () => buildPersonContext(activeId, options),
    }[kind];
    load().then((data) => { if (!cancelled) setView({ kind, data }); });
    return () => { cancelled = true; };
  }, [activeId, status, kind, dataVersion, expandedIds, ancestorGenerations, descendantGenerations]);
  const data = view.kind === kind ? view.data : null;
  const loading = view.kind !== kind;

  useEffect(() => {
    setShellHidden(fullScreen);
    if (!fullScreen) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') setFullScreen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      setShellHidden(false);
    };
  }, [fullScreen]);

  const select = useCallback((id) => {
    setSelectedId(id || null);
    if (id) setPanel(null);
  }, []);
  const closeInspector = useCallback(() => setSelectedId(null), []);
  const closeOptions = useCallback(() => setPanel(null), []);

  const addRelative = useCallback(async ({ relation, anchorId, partnerId }) => {
    if (!relation.startsWith('existing')) {
      const params = new URLSearchParams({ relation, anchor: anchorId });
      if (partnerId) params.set('partner', partnerId);
      navigate(`/person/new?${params}`);
      return;
    }
    // Someone already in the tree joins a family: the person's own for a
    // child, the one they were born into for a parent.
    const context = await buildPersonContext(anchorId, { onScreen: true, includeSelf: true });
    const family = relation === 'existingChild'
      ? context?.families?.[0]?.family
      : relation === 'existingPartner' ? null : context?.parents?.[0]?.family;
    const query = `addRelative=${encodeURIComponent(relation)}`;
    navigate(family
      ? `/family/${encodeURIComponent(family.recordName)}?${query}&intent=pickExisting`
      : `/person/${encodeURIComponent(anchorId)}?${query}`);
  }, [navigate]);

  const removePerson = useCallback(async (id) => {
    const person = persons.find((candidate) => candidate.recordName === id);
    if (!person) return;
    const confirmed = await confirmDelete(modal, t('interactiveTree.deletePersonMessage', { name: localizeNoName(person.fullName) }), {
      title: t('interactiveTree.deletePersonTitle'),
      okLabel: t('common.delete'),
      destructive: true,
    });
    if (!confirmed) return;
    await deletePerson(id);
    const list = await listAllPersons({ onScreen: true });
    setSelectedId(null);
    setPersons(list);
    if (!list.length) {
      setStatus('empty');
      setActivePerson('');
      return;
    }
    if (id === activeId) {
      setActivePerson(resolveInitialTreePersonId({ persons: list, startPerson: await findStartPerson().catch(() => null) }));
    }
    setDataVersion((version) => version + 1);
  }, [persons, activeId, modal, setActivePerson, t]);

  const removeFamily = useCallback(async (id) => {
    const confirmed = await confirmDelete(modal, t('interactiveTree.deleteFamilyMessage'), {
      title: t('interactiveTree.deleteFamilyTitle'),
      okLabel: t('common.delete'),
      destructive: true,
    });
    if (!confirmed) return;
    await deleteFamily(id);
    setDataVersion((version) => version + 1);
  }, [modal, t]);

  /** Everything the views, the menu and the details can do with a person. */
  const actions = useMemo(() => {
    const goAs = (path) => (id) => {
      setActivePerson(id);
      navigate(path);
    };
    return {
      select,
      focus,
      open: (id) => navigate(`/person/${encodeURIComponent(id)}`),
      edit: (id) => navigate(`/person/${encodeURIComponent(id)}?edit=1`),
      openFamily: (id) => navigate(`/family/${encodeURIComponent(id)}`),
      editInfluential: (id) => navigate(`/person/${encodeURIComponent(id)}?section=influential`),
      ancestorChart: goAs('/charts?type=ancestor'),
      descendantChart: goAs('/charts?type=descendant'),
      familySearch: goAs('/familysearch'),
      addRelative,
      deletePerson: removePerson,
      deleteFamily: removeFamily,
    };
  }, [select, focus, navigate, setActivePerson, addRelative, removePerson, removeFamily]);

  const toggleExpand = useCallback((id) => {
    if (!id) return;
    setExpandedIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const inspecting = Boolean(selectedId) && !panel && viewMode !== 'details';
  const relationTo = useKinshipTo(activeId, inspecting && selectedId !== activeId);

  if (status === 'empty') return <NoDataYet />;
  if (status === 'loading') return <Message text={t('common.loading')} />;

  const sheetOpen = isMobile && inspecting && window.innerWidth < 768;
  const shared = { activeId, selectedId, options: viewerOptions, actions, menu: personMenu, covered: sheetOpen ? SHEET_COVERS : 0 };
  const listAsPage = isMobile && showPeople;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {fullScreen ? null : (
        <TreeToolbar
          isMobile={isMobile}
          viewMode={viewMode}
          onViewMode={setViewMode}
          persons={persons}
          activeId={activeId}
          onFocus={(id) => { focus(id); setSelectedId((current) => (current ? id : null)); }}
          options={viewerOptions}
          onOptions={setViewerOptions}
          onShowOptions={() => setPanel('options')}
          showPeople={showPeople}
          onTogglePeople={() => setShowPeople((shown) => !shown)}
          onFullScreen={() => setFullScreen(true)}
          onSaveImage={() => stageRef.current?.snapshot()}
          actions={actions}
        />
      )}
      <div className="relative flex min-h-0 flex-1">
        {showPeople && !fullScreen ? (
          <div className="w-72 shrink-0 max-wide:w-full">
            <PersonList persons={persons} activeId={activeId} onPick={(id) => { focus(id); if (isMobile) setShowPeople(false); }} />
          </div>
        ) : null}
        {listAsPage ? null : (
          <div className="relative min-w-0 flex-1 overflow-hidden">
            {loading ? <Message text={t('interactiveTree.loadingTree')} />
              : viewMode === 'three' ? <ThreeDTreeView ref={stageRef} {...shared} familyGraph={data} onToggleExpand={toggleExpand} expandedIds={expandedIds} />
              : viewMode === 'flat' ? <FlatInteractiveTreeView {...shared} familyGraph={data} />
              : viewMode === 'sun' ? <SunTreeView {...shared} descendantTree={data} />
              : viewMode === 'family' ? <FamilyTreeView {...shared} model={data} />
              : viewMode === 'canvas' ? <TraumatreeCanvasView {...shared} graph={data} />
              : <PersonFocus context={data} actions={actions} />}
            {fullScreen ? (
              <Button className="absolute end-3 top-3 z-30 shadow-md max-md:h-11" onClick={() => setFullScreen(false)}>
                <Minimize size={16} aria-hidden="true" />
                {t('interactiveTree.exitFullScreen')}
              </Button>
            ) : loading || viewMode === 'details' ? null : <TreeHint hidden={Boolean(selectedId)} />}
          </div>
        )}
        {listAsPage ? null : panel === 'options' && (viewMode === 'three' || viewMode === 'flat') ? (
          <OptionsPanel
            mode={viewMode}
            options={viewerOptions}
            onChange={setViewerOptions}
            onReset={() => setViewerOptions(defaultViewerOptions({ compact: isMobile }))}
            onClose={closeOptions}
          />
        ) : inspecting ? (
          <PersonInspector
            personId={selectedId}
            isFocus={selectedId === activeId}
            relation={relationTo?.(selectedId)}
            version={dataVersion}
            actions={actions}
            onSelect={select}
            onClose={closeInspector}
          />
        ) : null}
      </div>
      {personMenu.menu ? <PersonContextMenu {...personMenu.menu} actions={actions} onClose={personMenu.close} /> : null}
    </div>
  );
}

function Message({ text }) {
  return <div className="flex h-full items-center justify-center p-10 text-sm text-muted-foreground">{text}</div>;
}

export default InteractiveTreeApp;
