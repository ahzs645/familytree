import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { VIEWER_OPTIONS_STORAGE_KEY } from './threeDTree/constants.js';
import { buildInteractiveLayout } from './threeDTree/layout.js';
import { calculateReferenceNumbers } from '../../lib/referenceNumbering.js';
import { makePalette } from './threeDTree/palette.js';
import { readInitialViewerOptions } from './threeDTree/viewerOptions.js';
import { PersonContextMenu, PersonHoverCard } from './threeDTree/overlays.jsx';
import { buildTreeNavigationOptions } from './threeDTree/navigationOptions.js';
import { OptionsPanel } from './threeDTree/OptionsPanel.jsx';
import { useThreeTreeScene } from './threeDTree/useThreeTreeScene.js';
import { Button } from '../ui/Button.jsx';
import { Select } from '../ui/Select.jsx';
import { MenuItem, ToolbarOverflow } from '../ui/ToolbarOverflow.jsx';
import { cn } from '../../lib/utils.js';
import { localizeNoName } from '../../lib/personDisplayName.js';

/**
 * The dock collapses on any viewport that cannot spare the height — not just a
 * narrow one. Measured: the expanded dock was 22% of a 390x844 phone, 29% of a
 * 360x780 one, and 66% of the same phone turned landscape (844x390). Width
 * alone would have left the worst case uncollapsed, so the rule is width OR
 * height, matching the layout breakpoint's move to count a short viewport as
 * mobile.
 */
const COMPACT_VIEWPORT_QUERY = '(max-width: 767px), (max-height: 500px)';
const DOCK_STATE_STORAGE_KEY = 'cloudtreeweb:interactive-tree-dock';

function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => (
    typeof window === 'undefined' ? false : window.matchMedia(query).matches
  ));
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, [query]);
  return matches;
}

// `null` means "the user has never said" — the dock then follows the viewport.
function readDockPreference() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DOCK_STATE_STORAGE_KEY);
    if (raw === 'collapsed') return true;
    if (raw === 'expanded') return false;
  } catch {
    // Reading the preference is optional.
  }
  return null;
}

export function ThreeDTreeView({
  ancestorTree,
  descendantTree,
  familyGraph,
  activeId,
  loading = false,
  onPick,
  onEditPerson,
  onOpenFamily,
  onShowInfo,
  onOpenAncestorChart,
  onOpenDescendantChart,
  onAddRelative,
  onDeletePerson,
  onDeleteFamily,
  onEditInfluential,
  onOpenFamilySearch,
  onToggleExpand,
  expandedIds,
  context,
  chrome = { navigation: true, people: true, inspector: true, header: true },
  onToggleChrome,
  onReturnToFamilyTree,
}) {
  const { theme } = useTheme();
  const appDark = theme === 'dark';
  const isMobile = useIsMobile();
  const { t } = useTranslation();
  const [viewerOptions, setViewerOptions] = useState(readInitialViewerOptions);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [optionsPanelOpen, setOptionsPanelOpen] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  // Dock collapse: an explicit choice is remembered and wins everywhere; with
  // no choice on record the dock follows the viewport (see the query above).
  const compactViewport = useMediaQuery(COMPACT_VIEWPORT_QUERY);
  const [dockPreference, setDockPreference] = useState(readDockPreference);
  const dockCollapsed = dockPreference ?? compactViewport;
  const setDockCollapsed = useCallback((next) => {
    setDockPreference(next);
    try {
      window.localStorage.setItem(DOCK_STATE_STORAGE_KEY, next ? 'collapsed' : 'expanded');
    } catch {
      // Persisting the preference is optional.
    }
  }, []);

  useEffect(() => {
    if (!presentationMode) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setPresentationMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [presentationMode]);

  const dark = viewerOptions.appearanceMode === 'app' ? appDark : false;
  const palette = useMemo(() => makePalette(dark, viewerOptions.lightingMode), [dark, viewerOptions.lightingMode]);
  const layout = useMemo(
    () => buildInteractiveLayout(ancestorTree, descendantTree, activeId, familyGraph, {
      ancestorGenerations: viewerOptions.ancestorGenerations,
      descendantGenerations: viewerOptions.descendantGenerations,
      childSortingMode: viewerOptions.childSortingMode,
      generationDirection: viewerOptions.generationDirection,
      parentsChildrenSpacing: viewerOptions.parentsChildrenSpacing,
      partnerSpacing: viewerOptions.partnerSpacing,
      branchSpacing: viewerOptions.branchSpacing,
      siblingGenerations: viewerOptions.siblingGenerations,
      ancestorScaleStartLevel: viewerOptions.ancestorScaleStartLevel,
      descendantScaleStartLevel: viewerOptions.descendantScaleStartLevel,
      siblingMinification: viewerOptions.siblingMinification,
      otherSiblingMinification: viewerOptions.otherSiblingMinification,
      adjustParentPositions: viewerOptions.adjustParentPositions,
      generationBandsSegmentByPedigree: viewerOptions.generationBandsSegmentByPedigree,
    }),
    [
      ancestorTree, descendantTree, activeId, familyGraph,
      viewerOptions.ancestorGenerations, viewerOptions.descendantGenerations, viewerOptions.childSortingMode,
      viewerOptions.generationDirection,
      viewerOptions.parentsChildrenSpacing, viewerOptions.partnerSpacing, viewerOptions.branchSpacing,
      viewerOptions.siblingGenerations, viewerOptions.ancestorScaleStartLevel, viewerOptions.descendantScaleStartLevel,
      viewerOptions.siblingMinification, viewerOptions.otherSiblingMinification,
      viewerOptions.adjustParentPositions, viewerOptions.generationBandsSegmentByPedigree,
    ]
  );
  // Reference numbering (Ahnentafel/d'Aboville/Henry/Generation) is loaded
  // lazily — only when the "Display Numbering System" option is on — then merged
  // onto the layout nodes so the label can render each person's number.
  const [numberingMap, setNumberingMap] = useState(null);
  useEffect(() => {
    if (!viewerOptions.displayNumberingSystem || !activeId) {
      setNumberingMap(null);
      return undefined;
    }
    let cancelled = false;
    calculateReferenceNumbers(activeId, viewerOptions.numberingSystem)
      .then((rows) => {
        if (cancelled) return;
        const map = new Map();
        for (const row of rows || []) map.set(row.personId, row.number);
        setNumberingMap(map);
      })
      .catch(() => { if (!cancelled) setNumberingMap(null); });
    return () => { cancelled = true; };
  }, [activeId, viewerOptions.displayNumberingSystem, viewerOptions.numberingSystem]);

  // LDS ordinance owners are loaded lazily — only when an Ordinances Display Mode
  // is active — and merged onto nodes so the figure can show an icon/colour.
  const [ordinanceSet, setOrdinanceSet] = useState(null);
  useEffect(() => {
    if (viewerOptions.ordinancesMode === 'none') {
      setOrdinanceSet(null);
      return undefined;
    }
    let cancelled = false;
    import('../../lib/listData.js')
      .then((m) => m.loadLdsOrdinanceRows())
      .then((result) => {
        if (cancelled) return;
        const set = new Set();
        for (const row of result?.rows || []) {
          if (row.ownerType === 'Person' && row.ownerId) set.add(row.ownerId);
          else if (row.ownerId) set.add(row.ownerId);
        }
        setOrdinanceSet(set);
      })
      .catch(() => { if (!cancelled) setOrdinanceSet(null); });
    return () => { cancelled = true; };
  }, [viewerOptions.ordinancesMode]);

  const decoratedLayout = useMemo(() => {
    const numberingOn = numberingMap && viewerOptions.displayNumberingSystem;
    const ordinancesOn = ordinanceSet && viewerOptions.ordinancesMode !== 'none';
    if (!numberingOn && !ordinancesOn) return layout;
    return {
      ...layout,
      nodes: layout.nodes.map((node) => {
        const refNumber = numberingOn && numberingMap.has(node.id) ? numberingMap.get(node.id) : undefined;
        const ordinance = ordinancesOn ? ordinanceSet.has(node.id) : undefined;
        if (refNumber === undefined && ordinance === undefined) return node;
        const next = { ...node };
        if (refNumber !== undefined) next.refNumber = refNumber;
        if (ordinance !== undefined) next.ordinance = ordinance;
        return next;
      }),
    };
  }, [layout, numberingMap, viewerOptions.displayNumberingSystem, ordinanceSet, viewerOptions.ordinancesMode]);

  // One data source for both halves of the dock's navigation: the section
  // lengths are the counts the three tiles used to show separately, and the
  // flattened list is what the "Navigate…" picker offers. A tile that both
  // states the count and jumps to that relative replaces the stat tile plus
  // the identically-named jump button that sat next to it.
  const navigationSections = useMemo(() => buildTreeNavigationOptions(context), [context]);
  const navigationOptions = useMemo(() => navigationSections.flatMap((section) => (
    section.options.map((option) => ({
      value: option.id,
      label: `${t(`interactiveTree.relation.${option.relation}`, { defaultValue: option.relation })}: ${localizeNoName(option.label)}`,
    }))
  )), [navigationSections, t]);

  const {
    actionsRef,
    containerRef,
    contextMenu,
    hoverCard,
    setContextMenu,
    zoomPercent,
  } = useThreeTreeScene({
    activeId,
    dark,
    layout: decoratedLayout,
    onPick,
    onToggleExpand,
    expandedIds,
    palette,
    viewerOptions,
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEWER_OPTIONS_STORAGE_KEY, JSON.stringify(viewerOptions));
    } catch {
      // Persisting viewer preferences is optional.
    }
  }, [viewerOptions]);

  const hasTree = layout.nodes.length > 0;

  return (
    <div
      className="relative h-full min-h-0 w-full overflow-hidden bg-background"
      onPointerMove={() => setControlsVisible(true)}
      onPointerLeave={() => setControlsVisible(true)}
    >
      <div ref={containerRef} className="h-full w-full" />
      {presentationMode && (
        <div className="absolute left-1/2 top-[18px] z-[28] -translate-x-1/2 rounded-full bg-[rgba(20,20,20,0.72)] px-3.5 py-[7px] text-xs font-semibold tracking-[0.2px] text-[#f4f5f7] shadow-[0_10px_28px_rgb(0_0_0/0.32)] backdrop-blur-[12px]">
          {t('interactiveTree.presentationBadge')}
        </div>
      )}
      {!presentationMode && (
      // The toolbar and the zoom cluster are two items of ONE flex row that
      // spans the canvas, rather than two independently-positioned boxes. The
      // cluster is `shrink-0` and the toolbar is `min-w-0` + wrapping, so the
      // toolbar's width is whatever the row has left over — non-overlapping by
      // construction at every viewport, in either writing direction, whatever
      // the cluster's translated labels measure. The previous version reserved
      // a hardcoded 148px for a cluster that measured 158px of occupied edge,
      // and the toolbar covered the "+" button on every phone width.
      // `pointer-events-none` on the row keeps the gap between them draggable.
      <div className="pointer-events-none absolute inset-x-3 top-3 z-[22] flex items-start justify-between gap-2">
        <div className="pointer-events-auto flex min-w-0 flex-wrap items-center gap-1.5 rounded-md border border-border bg-card/[0.88] p-1.5 shadow-[0_10px_24px_rgb(0_0_0/0.12)] backdrop-blur-md">
          {/* Everything but the one action that leaves this view lives behind a
              single disclosure. "Options" and "Style" opened the same panel and
              the dock carried a third copy of Options; the chrome toggles were
              four cryptic two-letter buttons on a dock already several screens
              wide. The disclosure is the FIRST item so its start-aligned panel
              opens from the toolbar's own edge and stays on screen at 360px —
              anywhere further in it would hang off the opposite side. */}
          <ToolbarOverflow label={t('interactiveTree.treeMenu', { defaultValue: 'Tree menu' })} align="start">
            {({ close }) => (
              <>
                <MenuItem onClick={() => { close(); setOptionsPanelOpen(true); setControlsVisible(true); }}>
                  {t('interactiveTree.options')}
                </MenuItem>
                <MenuItem onClick={() => { close(); onPick?.(activeId); actionsRef.current?.fit?.(); }}>
                  {t('interactiveTree.focusOnPerson')}
                </MenuItem>
                <MenuItem onClick={() => { close(); setPresentationMode(true); }}>
                  {t('interactiveTree.enterPresentation')}
                </MenuItem>
                <MenuItem onClick={() => { close(); actionsRef.current?.snapshot?.(); }}>
                  {t('interactiveTree.saveAsImage')}
                </MenuItem>
                <MenuItem onClick={() => { close(); onEditPerson?.(activeId); }}>
                  {t('interactiveTree.editPerson')}
                </MenuItem>
                <MenuItem onClick={() => { close(); onShowInfo?.(activeId); }}>
                  {t('interactiveTree.showInfo')}
                </MenuItem>
                <MenuItem onClick={() => { close(); onOpenAncestorChart?.(activeId); }}>
                  {t('interactiveTree.ancestorChart')}
                </MenuItem>
                <MenuItem onClick={() => { close(); onOpenDescendantChart?.(activeId); }}>
                  {t('interactiveTree.descendantChart')}
                </MenuItem>
                <div className="my-1 h-px bg-border" role="separator" />
                {/* Only `navigation` does anything on mobile — InteractiveTreeApp
                    forces the people list and header on, and hides the inspector
                    outright, at that width. */}
                <ChromeToggleItem
                  label={t('interactiveTree.showNavigation', { defaultValue: 'Show navigation' })}
                  active={chrome.navigation}
                  onClick={() => { close(); onToggleChrome?.('navigation'); }}
                />
                {!isMobile && (
                  <>
                    <ChromeToggleItem
                      label={t('interactiveTree.showPeople', { defaultValue: 'Show person list' })}
                      active={chrome.people}
                      onClick={() => { close(); onToggleChrome?.('people'); }}
                    />
                    <ChromeToggleItem
                      label={t('interactiveTree.showInspector', { defaultValue: 'Show inspector' })}
                      active={chrome.inspector}
                      onClick={() => { close(); onToggleChrome?.('inspector'); }}
                    />
                    <ChromeToggleItem
                      label={t('interactiveTree.showHeader', { defaultValue: 'Show header' })}
                      active={chrome.header}
                      onClick={() => { close(); onToggleChrome?.('header'); }}
                    />
                  </>
                )}
              </>
            )}
          </ToolbarOverflow>
          <Button onClick={() => onReturnToFamilyTree?.()}>
            {t('interactiveTree.returnToFamilyTree')}
          </Button>
        </div>
        <div
          className={cn(
            'pointer-events-auto flex shrink-0 gap-1.5 rounded-md border border-border bg-card/[0.82] p-1.5 shadow-[0_10px_24px_rgb(0_0_0/0.12)] backdrop-blur-[12px] transition-[opacity,transform] duration-150',
            !controlsVisible && 'pointer-events-none -translate-y-[5px] opacity-0'
          )}
        >
          <Button size="icon" onClick={() => actionsRef.current.zoom(0.82)} aria-label={t('interactiveTree.zoomIn')} title={t('interactiveTree.zoomIn')}>+</Button>
          <Button size="icon" onClick={() => actionsRef.current.zoom(1.18)} aria-label={t('interactiveTree.zoomOut')} title={t('interactiveTree.zoomOut')}>−</Button>
          {/* The only "size to fit" control on the view: the toolbar copy and
              the dock's slider caption were the same action under two names. */}
          <Button onClick={() => actionsRef.current.fit()} title={t('interactiveTree.sizeToFit')}>{t('interactiveTree.fit')}</Button>
        </div>
      </div>
      )}
      {!presentationMode && (
      <div
        className={cn(
          'absolute bottom-3 left-1/2 z-[21] flex max-w-[calc(100%-24px)] -translate-x-1/2 flex-col items-center gap-1.5 transition-[opacity,transform] duration-150',
          !controlsVisible && 'pointer-events-none translate-y-2 opacity-0'
        )}
      >
        {!dockCollapsed && (
          // Capped at 38% of the viewport height and scrolling past that, so
          // the dock can never take the canvas the way it took 66% of a
          // landscape phone.
          <div className="flex max-h-[38dvh] flex-wrap items-center justify-center gap-x-3 gap-y-1.5 overflow-y-auto rounded-md border border-border bg-card/[0.86] px-2.5 py-2 text-foreground shadow-[0_14px_34px_rgb(0_0_0/0.16)] backdrop-blur-md">
            <div className="flex shrink-0 items-center gap-2">
              <span className="whitespace-nowrap text-xs font-semibold text-muted-foreground">
                {t('interactiveTree.zoom', { defaultValue: 'Zoom' })}
              </span>
              <input
                type="range"
                min="10"
                max="260"
                value={zoomPercent}
                onChange={(event) => actionsRef.current.zoomTo(Number(event.target.value))}
                className="w-[110px] accent-primary"
                aria-label={t('interactiveTree.treeZoomAria')}
              />
              <span className="w-[42px] text-xs font-semibold tabular-nums text-foreground">{zoomPercent}%</span>
            </div>
            {navigationSections.map((section) => (
              <Button
                key={section.id}
                onClick={() => { const first = section.options[0]; if (first) onPick?.(first.id); }}
                className="gap-1.5"
              >
                <span>{t(`interactiveTree.navSection.${section.id}`, { defaultValue: section.label })}</span>
                <span className="tabular-nums text-muted-foreground">{section.options.length}</span>
              </Button>
            ))}
            {navigationOptions.length > 0 && (
              <Select
                value=""
                onChange={(id) => { if (id) onPick?.(id); }}
                options={navigationOptions}
                placeholder={t('interactiveTree.navigate')}
                ariaLabel={t('interactiveTree.navigateAria')}
                className="w-[188px] max-w-full shrink-0"
                triggerClassName="h-8 ps-2 text-xs"
              />
            )}
          </div>
        )}
        <Button
          size="icon"
          className="rounded-full border-border bg-card/[0.86] shadow-[0_6px_16px_rgb(0_0_0/0.14)] backdrop-blur-md"
          onClick={() => setDockCollapsed(!dockCollapsed)}
          aria-expanded={!dockCollapsed}
          aria-label={dockCollapsed
            ? t('interactiveTree.showDock', { defaultValue: 'Show tree panel' })
            : t('interactiveTree.hideDock', { defaultValue: 'Hide tree panel' })}
        >
          {dockCollapsed ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </Button>
      </div>
      )}
      {optionsPanelOpen && (
        <OptionsPanel
          viewerOptions={viewerOptions}
          onChange={setViewerOptions}
          onClose={() => setOptionsPanelOpen(false)}
        />
      )}
      {loading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/[0.45] text-sm text-muted-foreground">{t('interactiveTree.loading')}</div>
      )}
      {!loading && !hasTree && (
        <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-6 text-center text-foreground">
          <div className="text-lg font-extrabold text-foreground">{t('interactiveTree.emptyTitle')}</div>
          <div className="max-w-[420px] text-sm font-semibold leading-snug text-muted-foreground">
            {t('interactiveTree.emptyMessage')}
          </div>
          <button
            type="button"
            className="mt-1.5 h-9 cursor-pointer rounded-md border border-primary/40 bg-primary/[0.12] px-4 text-sm font-bold text-foreground"
            onClick={() => onAddRelative?.({ relation: 'new', anchorId: '' })}
          >
            {t('interactiveTree.addFirstPerson')}
          </button>
        </div>
      )}
      {hoverCard && !contextMenu && (
        <PersonHoverCard person={hoverCard.person} x={hoverCard.x} y={hoverCard.y} />
      )}
      {contextMenu && (
        <PersonContextMenu
          node={contextMenu.node}
          person={contextMenu.person}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onPick={onPick}
          onEditPerson={onEditPerson}
          onOpenFamily={onOpenFamily}
          onShowInfo={onShowInfo}
          onOpenAncestorChart={onOpenAncestorChart}
          onOpenDescendantChart={onOpenDescendantChart}
          onAddRelative={onAddRelative}
          onDeletePerson={onDeletePerson}
          onDeleteFamily={onDeleteFamily}
          onEditInfluential={onEditInfluential}
          onOpenFamilySearch={onOpenFamilySearch}
          context={context}
        />
      )}
    </div>
  );
}

// A pane toggle inside the toolbar menu. `menuitemcheckbox` + the tick is the
// same state the four dock buttons used to convey with a tinted background.
function ChromeToggleItem({ label, active, onClick }) {
  return (
    <MenuItem role="menuitemcheckbox" aria-checked={!!active} onClick={onClick}>
      <span className="flex-1">{label}</span>
      <span aria-hidden="true" className={cn('w-3 text-interactive', !active && 'opacity-0')}>✓</span>
    </MenuItem>
  );
}

export default ThreeDTreeView;
