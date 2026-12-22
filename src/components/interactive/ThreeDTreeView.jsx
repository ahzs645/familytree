import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { lookFromOptions } from '../../lib/tree3d/look.js';
import { createTree3D } from '../../lib/tree3d/tree3d.js';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { yearLabel } from '../../lib/vitalFormat.js';
import { Button } from '../ui/Button.jsx';
import { CanvasControls } from '../ui/CanvasControls.jsx';
import { generationName } from './threeDTree/canvasLabels.js';
import { persistCamera, readCamera } from './threeDTree/cameraState.js';
import { describePerson } from './threeDTree/describePerson.js';
import { PersonContextMenu, PersonHoverCard } from './threeDTree/overlays.jsx';
import { connectElement, createRenderer, loadImage, measureText, paint } from './threeDTree/webHost.js';
import { usePersonDetails } from './useTreeLayout.js';

/** Space the zoom buttons take at the bottom of the canvas. */
const BUTTONS_HEIGHT = 60;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/**
 * The 3D tree in a page. The tree itself (layout, scene, camera, gestures) is
 * src/lib/tree3d; this gives it a canvas and shows its menus and buttons.
 * `ref.snapshot()` saves what is on screen as a picture.
 */
export const ThreeDTreeView = forwardRef(function ThreeDTreeView({
  familyGraph,
  activeId,
  selectedId,
  options,
  actions,
  covered = 0,
  expandedIds,
  onToggleExpand,
}, ref) {
  const { theme } = useTheme();
  const { t, localization } = useTranslation();
  const navigate = useNavigate();
  const compact = useIsMobile();
  const rtl = localization.direction === 'rtl';
  const dark = options.appearanceMode === 'app' && theme === 'dark';
  const details = usePersonDetails(activeId, options);

  const containerRef = useRef(null);
  const treeRef = useRef(null);
  const rendererRef = useRef(null);
  // 'ready', 'missing' (no WebGL here) or 'lost' (taken away for a moment).
  const [graphics, setGraphics] = useState('ready');
  const [zoomPercent, setZoomPercent] = useState(null);
  const [hoverCard, setHoverCard] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);

  const live = useRef({});
  live.current = { familyGraph, actions, onToggleExpand, activeId, options, selectedId };

  useEffect(() => {
    const container = containerRef.current;
    let renderer;
    try {
      renderer = createRenderer();
    } catch {
      setGraphics('missing');
      return undefined;
    }
    rendererRef.current = renderer;
    const canvas = renderer.domElement;
    container.appendChild(canvas);
    const toPage = ({ x, y }) => {
      const rect = canvas.getBoundingClientRect();
      return { x: x + rect.left, y: y + rect.top };
    };
    const personOf = (id) => tree.layout?.people.find((person) => person.id === id);
    // The family the menu offers to open: the one they were born into, or their own.
    const familyOf = (id) => {
      const families = live.current.familyGraph?.families || [];
      return (families.find((family) => family.children.includes(id)) || families.find((family) => family.parents.includes(id)))?.id;
    };
    let saving = 0;
    const tree = createTree3D({
      renderer,
      paint,
      measureText,
      loadImage,
      setCursor: (cursor) => { canvas.style.cursor = cursor; },
      on: {
        select: (id) => live.current.actions.select(id),
        focus: (id) => live.current.actions.focus(id),
        expand: (id) => live.current.onToggleExpand?.(id),
        menu: ({ id, x, y }) => {
          const node = personOf(id);
          if (node) setContextMenu({ node: { ...node, familyBlockId: familyOf(id) }, person: node.person, ...toPage({ x, y }) });
        },
        hover: (hit) => {
          const node = hit && personOf(hit.id);
          setHoverCard(node ? { person: node.person, ...toPage(hit) } : null);
        },
        camera: ({ zoomPercent: percent }) => {
          setZoomPercent(percent);
          window.clearTimeout(saving);
          saving = window.setTimeout(() => {
            persistCamera({ activeId: live.current.activeId, mode: live.current.options.cameraMode, state: tree.camera() });
          }, 300);
        },
      },
    });
    treeRef.current = tree;
    const disconnect = connectElement(canvas, tree);

    const motion = window.matchMedia?.(REDUCED_MOTION);
    const setMotion = () => tree.setReducedMotion(Boolean(motion?.matches));
    setMotion();
    motion?.addEventListener?.('change', setMotion);
    // Names painted before their font arrived are painted again.
    const repaint = () => tree.update({});
    document.fonts?.addEventListener?.('loadingdone', repaint);
    const onLost = (event) => { event.preventDefault(); tree.pause(); setGraphics('lost'); };
    const onRestored = () => { setGraphics('ready'); tree.pause(false); };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    const onVisibility = () => { if (!document.hidden) tree.invalidate(); };
    document.addEventListener('visibilitychange', onVisibility);
    const onKey = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const focused = document.activeElement;
      if (focused && focused !== document.body && !container.contains(focused)) return;
      if (tree.key({ key: event.key, shift: event.shiftKey })) event.preventDefault();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.clearTimeout(saving);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVisibility);
      document.fonts?.removeEventListener?.('loadingdone', repaint);
      motion?.removeEventListener?.('change', setMotion);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      disconnect();
      tree.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      treeRef.current = null;
      rendererRef.current = null;
    };
  }, []);

  // Rows and marks nobody has would only push the generations apart.
  const { describe, detailRows, markRow } = useMemo(() => {
    const known = new Map((familyGraph?.nodes || []).map((node) => [node.id, describePerson(node, options, details)]));
    const all = [...known.values()];
    return {
      describe: (person) => known.get(person.id),
      detailRows: Math.max(0, ...all.map((text) => text.details.length)),
      markRow: all.some((text) => text.marks.length > 0),
    };
    // The language is a dependency because the names are painted, not rendered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familyGraph, options, details, localization]);

  const graphRef = useRef(null);
  useEffect(() => {
    const tree = treeRef.current;
    if (!tree || !familyGraph) return;
    const first = !graphRef.current;
    const changed = graphRef.current !== familyGraph;
    graphRef.current = familyGraph;
    const year = (value) => yearLabel(String(value)) || String(value);
    tree.update({
      ...(changed ? { graph: familyGraph } : null),
      focusId: activeId,
      inset: BUTTONS_HEIGHT,
      selectedId: live.current.selectedId,
      expandedIds,
      camera: first ? readCamera({ activeId, mode: options.cameraMode }) : null,
      look: { ...lookFromOptions(options, { dark, rtl, compact }), detailRows, markRow },
      describe,
      title: ({ generation, years }) => ({
        years: options.generationBandsShowBirthDates === false || !years ? ''
          : years.from === years.to ? year(years.from) : `\u2066${year(years.from)} – ${year(years.to)}\u2069`,
        name: options.generationBandsShowGenerations === false ? '' : generationName(generation),
      }),
    });
  }, [familyGraph, activeId, options, dark, rtl, compact, describe, detailRows, markRow, expandedIds, localization]);

  useEffect(() => {
    treeRef.current?.select(selectedId, { coveredBottom: covered * (containerRef.current?.clientHeight || 0) });
  }, [selectedId, covered]);

  useImperativeHandle(ref, () => ({
    snapshot() {
      const renderer = rendererRef.current;
      if (!renderer) return;
      treeRef.current.render();
      const link = document.createElement('a');
      link.href = renderer.domElement.toDataURL('image/png');
      link.download = `${t('nav.tree')}.png`;
      link.click();
    },
  }), [t]);

  const closeMenu = useCallback(() => setContextMenu(null), []);

  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden bg-background">
      <div ref={containerRef} className="h-full w-full select-none" role="application" aria-label={t('interactiveTree.canvasLabel')} tabIndex={0} />
      {graphics === 'ready' ? (
        <CanvasControls
          onZoomIn={() => treeRef.current?.zoomBy(1.25)}
          onZoomOut={() => treeRef.current?.zoomBy(0.8)}
          onFit={() => treeRef.current?.fit()}
          zoomPercent={zoomPercent}
        />
      ) : (
        <div role="alert" className="absolute inset-0 z-10 grid place-items-center bg-background p-6">
          <div className="flex max-w-sm flex-col items-center gap-4 text-center">
            <p className="text-sm text-muted-foreground">{t(graphics === 'lost' ? 'interactiveTree.graphicsLost' : 'interactiveTree.graphicsMissing')}</p>
            <Button className="max-md:h-11" onClick={() => navigate('/tree?view=flat')}>{t('interactiveTree.openFlatTree')}</Button>
          </div>
        </div>
      )}
      {hoverCard && !contextMenu ? <PersonHoverCard person={hoverCard.person} x={hoverCard.x} y={hoverCard.y} /> : null}
      {contextMenu ? (
        <PersonContextMenu
          node={contextMenu.node}
          person={contextMenu.person}
          x={contextMenu.x}
          y={contextMenu.y}
          actions={actions}
          onClose={closeMenu}
        />
      ) : null}
    </div>
  );
});

export default ThreeDTreeView;
