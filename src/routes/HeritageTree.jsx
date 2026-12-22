import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../components/heritageTree/heritageTree.css';
import { CW, loadHeritageTreeData, layoutHeritageTree } from '../components/heritageTree/appTreeAdapter.js';
import { computeHeritageFitView, heritageContentBounds } from '../components/heritageTree/fitView.js';
import PersonCard from '../components/heritageTree/PersonCard.jsx';
import Legend from '../components/heritageTree/Legend.jsx';
import Header from '../components/heritageTree/Header.jsx';
import AnalyticsModal from '../components/heritageTree/AnalyticsModal.jsx';
import { computeFocusView } from '../components/charts/fitView.js';
import { CanvasControls } from '../components/ui/CanvasControls.jsx';
import { useActivePerson } from '../contexts/ActivePersonContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { APP_PREFERENCES_EVENT } from '../lib/appPreferences.js';

const MIN_SCALE = 0.1;
const MAX_SCALE = 2;
const DRAG_CLICK_THRESHOLD = 6;
// Gap the Legend keeps from the canvas edge (`bottom-4`), plus a little air
// between it and the framed tree.
const LEGEND_GAP = 24;
// A card's least height, for centring on one.
const CARD_HEIGHT = 90;
// Slack the canvas keeps past the last card, matching the layout's own PX/PY
// origin margin so the tree sits inside the canvas rather than on its edge.
const CANVAS_MARGIN = 140;

function clampScale(scale) {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function HeritageTree() {
  const [view, setView] = useState({ scale: 0.38, tx: 60, ty: 30 });
  const viewportRef = useRef(null);
  const [legendSize, setLegendSize] = useState({ width: 0, height: 0 });
  // The pan/zoom transition is off until the opening frame has settled, so the
  // first view is simply correct instead of sliding into place.
  const [canAnimateView, setCanAnimateView] = useState(false);
  const pointersRef = useRef(new Map());
  const dragRef = useRef({
    isDragging: false,
    startX: 0,
    startY: 0,
    startTx: 0,
    startTy: 0,
    moved: false,
    pinchStartDistance: 0,
    pinchStartScale: 0,
    pinchCenterX: 0,
    pinchCenterY: 0,
    pinchStartTx: 0,
    pinchStartTy: 0,
  });
  const suppressClickUntilRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [treeData, setTreeData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedRootId, setSelectedRootId] = useState(null);
  // 'app' derives the canvas from the app design tokens, so the page follows
  // the light/dark theme like every other route. The remaining palettes are
  // fixed decorative looks kept for PDF exports.
  const [theme, setTheme] = useState('app');
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState(null);
  const { recordName: activeId, setActivePerson } = useActivePerson();
  const { t, localization } = useTranslation();

  const { nodes, connectors, maxGen, individuals, rootId, genBands, genLabels, indis, fams } = useMemo(
    () => treeData ? layoutHeritageTree(treeData, selectedRootId || activeId) : layoutHeritageTree(null),
    [treeData, selectedRootId, activeId]
  );
  const byId = useMemo(() => Object.fromEntries(nodes.map((n) => [n.id, n])), [nodes]);

  const highlightedIds = useMemo(() => {
    if (!hoveredNodeId) return null;
    const highlight = new Set([hoveredNodeId]);

    const upQueue = [hoveredNodeId];
    while (upQueue.length > 0) {
      const curr = indis[upQueue.shift()];
      if (curr?.famc?.length > 0) {
        const fam = fams[curr.famc[0]];
        if (fam?.husb) {
          highlight.add(fam.husb);
          upQueue.push(fam.husb);
        }
        if (fam?.wife) {
          highlight.add(fam.wife);
          upQueue.push(fam.wife);
        }
      }
    }

    const downQueue = [hoveredNodeId];
    while (downQueue.length > 0) {
      const curr = indis[downQueue.shift()];
      curr?.fams?.forEach((fId) => {
        const fam = fams[fId];
        if (!fam) return;
        if (fam.husb) highlight.add(fam.husb);
        if (fam.wife) highlight.add(fam.wife);
        fam.chil.forEach((cId) => {
          highlight.add(cId);
          downQueue.push(cId);
        });
      });
    }
    return highlight;
  }, [hoveredNodeId, indis, fams]);

  // The canvas layer — and the connector <svg> and generation bands drawn on
  // it — spans the person boxes plus the layout's own margins. The view frames
  // that whole box rather than just the cards, so no rendered layer hangs
  // outside the pane once the tree is fitted.
  const canvasSize = useMemo(() => {
    const bounds = heritageContentBounds(nodes, CW);
    if (!bounds) {
      return { width: window.innerWidth, height: window.innerHeight, empty: true };
    }
    return { width: bounds.x + bounds.width + CANVAS_MARGIN, height: bounds.y + bounds.height + CANVAS_MARGIN };
  }, [nodes]);
  const maxX = canvasSize.width;
  const maxY = canvasSize.height;

  // Only a real size change should reframe the tree.
  const onLegendMeasure = useCallback((size) => {
    setLegendSize((current) => (
      current.width === size.width && current.height === size.height ? current : size
    ));
  }, []);

  // Frame the tree inside the pane. `whole` shows all of it; otherwise a tree
  // too large to read starts on its person at a readable size. Returns false
  // while the pane is still unmeasurable so the caller can retry.
  const rootNode = byId[rootId];
  const frame = useCallback((whole) => {
    const element = viewportRef.current;
    if (!element || canvasSize.empty) return false;
    const pane = { width: element.clientWidth, height: element.clientHeight };
    const content = { x: 0, y: 0, width: canvasSize.width, height: canvasSize.height };
    const focused = !whole && rootNode && computeFocusView(content, { x: rootNode.x, y: rootNode.y, width: CW, height: CARD_HEIGHT }, pane);
    if (focused) {
      setView({ scale: focused.k, tx: focused.x, ty: focused.y });
      return true;
    }
    const next = computeHeritageFitView(content, pane, { ...(whole ? { minScale: MIN_SCALE } : {}), insets: { bottom: legendSize.height ? legendSize.height + LEGEND_GAP : 0 } });
    if (!next) return false;
    setView(next);
    return true;
  }, [canvasSize, rootNode, legendSize.height]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const next = await loadHeritageTreeData();
      if (!cancelled) {
        setTreeData(next);
        setLoading(false);
      }
    };
    load();
    const onPreferences = () => {
      load();
    };
    window.addEventListener(APP_PREFERENCES_EVENT, onPreferences);
    return () => {
      cancelled = true;
      window.removeEventListener(APP_PREFERENCES_EVENT, onPreferences);
    };
  }, []);

  // Frame on mount and whenever the drawn tree changes (new dataset, new root,
  // toolbar reflow, legend resize). The pane is often still 0-sized on the
  // commit that first renders the canvas, so retry on the next frame.
  useEffect(() => {
    if (frame(false)) return undefined;
    const raf = requestAnimationFrame(() => frame(false));
    return () => cancelAnimationFrame(raf);
  }, [frame]);

  // Turn the pan/zoom transition on only once the opening frame has settled —
  // the tree is loaded and the toolbar and legend have reported their real
  // sizes, so any reframing they cause has already happened. The first view a
  // reader sees should be correct on arrival, not slide into place. Readers who
  // asked for reduced motion keep it off entirely.
  useEffect(() => {
    if (loading || prefersReducedMotion()) return undefined;
    const timer = setTimeout(() => setCanAnimateView(true), 600);
    return () => clearTimeout(timer);
  }, [loading]);

  const handleResetToDatasetDefault = () => {
    setSelectedRootId(null);
    if (selectedRootId === null) frame(false);
  };
  const selectRoot = (recordName) => {
    setSelectedRootId(recordName);
    if (recordName) setActivePerson(recordName);
  };

  const handleHardReset = async () => {
    setLoading(true);
    const next = await loadHeritageTreeData();
    setTreeData(next);
    setSelectedRootId(null);
    setLoading(false);
  };

  const beginDrag = (pointer) => {
    dragRef.current = {
      ...dragRef.current,
      isDragging: true,
      startX: pointer.clientX,
      startY: pointer.clientY,
      startTx: view.tx,
      startTy: view.ty,
      moved: false,
      pinchStartDistance: 0,
    };
    setIsDragging(true);
  };

  const beginPinch = () => {
    const activePointers = [...pointersRef.current.values()];
    if (activePointers.length < 2) return;
    const [a, b] = activePointers;
    const rect = viewportRef.current.getBoundingClientRect();
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    dragRef.current = {
      ...dragRef.current,
      isDragging: true,
      moved: true,
      pinchStartDistance: distance || 1,
      pinchStartScale: view.scale,
      pinchCenterX: (a.clientX + b.clientX) / 2 - rect.left,
      pinchCenterY: (a.clientY + b.clientY) / 2 - rect.top,
      pinchStartTx: view.tx,
      pinchStartTy: view.ty,
    };
    setIsDragging(true);
  };

  const shouldIgnorePointer = (target) => target.closest?.('header, .legend, .analytics-backdrop, button, input, select, textarea, a');

  const handlePointerDown = (e) => {
    if (shouldIgnorePointer(e.target)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    if (pointersRef.current.size === 1) beginDrag({ clientX: e.clientX, clientY: e.clientY });
    if (pointersRef.current.size === 2) beginPinch();
  };

  const handlePointerMove = (e) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    e.preventDefault();
    pointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    const activePointers = [...pointersRef.current.values()];

    if (activePointers.length >= 2 && dragRef.current.pinchStartDistance) {
      const [a, b] = activePointers;
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const rect = viewportRef.current.getBoundingClientRect();
      const centerX = (a.clientX + b.clientX) / 2 - rect.left;
      const centerY = (a.clientY + b.clientY) / 2 - rect.top;
      const nextScale = clampScale(dragRef.current.pinchStartScale * (distance / dragRef.current.pinchStartDistance));
      const scaleRatio = nextScale / dragRef.current.pinchStartScale;
      setView({
        scale: nextScale,
        tx: centerX - (dragRef.current.pinchCenterX - dragRef.current.pinchStartTx) * scaleRatio,
        ty: centerY - (dragRef.current.pinchCenterY - dragRef.current.pinchStartTy) * scaleRatio,
      });
      return;
    }

    if (!dragRef.current.isDragging) return;
    const pointer = activePointers[0];
    const dx = pointer.clientX - dragRef.current.startX;
    const dy = pointer.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > DRAG_CLICK_THRESHOLD) dragRef.current.moved = true;
    setView((prev) => ({
      ...prev,
      tx: dragRef.current.startTx + dx,
      ty: dragRef.current.startTy + dy,
    }));
  };

  const handlePointerUp = (e) => {
    if (pointersRef.current.has(e.pointerId)) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      pointersRef.current.delete(e.pointerId);
    }
    if (dragRef.current.moved) suppressClickUntilRef.current = Date.now() + 250;
    if (pointersRef.current.size === 1) {
      const [pointer] = pointersRef.current.values();
      beginDrag(pointer);
      return;
    }
    dragRef.current.isDragging = false;
    dragRef.current.pinchStartDistance = 0;
    setIsDragging(false);
  };

  // Zoom keeping the point (x, y) of the pane where it is.
  const zoomAt = (x, y, factor) => setView((prev) => {
    const scale = clampScale(prev.scale * factor);
    const ratio = scale / prev.scale;
    return { scale, tx: x - (x - prev.tx) * ratio, ty: y - (y - prev.ty) * ratio };
  });

  const handleWheel = (e) => {
    const rect = viewportRef.current.getBoundingClientRect();
    zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY > 0 ? 1 / 1.12 : 1.12);
  };

  const zoomFromMiddle = (factor) => {
    const { clientWidth, clientHeight } = viewportRef.current;
    zoomAt(clientWidth / 2, clientHeight / 2, factor);
  };

  if (loading) {
    return (
      <div className="grid h-full place-items-center bg-background text-sm text-muted-foreground">
        {t('heritageTree.loading')}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <Header
        maxGen={maxGen}
        individuals={individuals}
        rootId={rootId}
        onRootChange={selectRoot}
        theme={theme}
        onThemeChange={setTheme}
        onShowAnalytics={() => setShowAnalytics(true)}
        onDefaultPerson={handleResetToDatasetDefault}
        onReload={handleHardReset}
      />
      <div
        ref={viewportRef}
        className="heritage-tree-view min-h-0 flex-1"
        data-heritage-theme={theme}
        lang={localization.locale}
        dir={localization.direction}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
      >
        <div
          id="canvas"
          style={{
            width: maxX,
            height: maxY,
            transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.scale})`,
            transition: isDragging || !canAnimateView ? 'none' : 'transform 0.4s ease-out',
          }}
        >
          <svg id="connectors" width={maxX} height={maxY} style={{ opacity: highlightedIds ? 0.35 : 1 }}>
            {connectors?.map((c) => (
              <polyline
                key={c.id}
                points={c.path}
                stroke={c.isMarriage ? 'var(--ht-marriage-line)' : 'var(--ht-blood-line)'}
                strokeWidth="2"
                fill="none"
                strokeLinejoin="round"
                strokeDasharray={c.isMarriage ? '6,3' : 'none'}
                opacity={c.isMarriage ? '0.85' : '0.7'}
              />
            ))}
          </svg>

          {nodes.map((p) => (
            <PersonCard
              key={p.renderKey || p.id}
              person={p}
              isRoot={p.id === rootId}
              isDimmed={highlightedIds && !highlightedIds.has(p.id)}
              onMouseEnter={() => setHoveredNodeId(p.id)}
              onMouseLeave={() => setHoveredNodeId(null)}
              onClick={() => {
                if (Date.now() < suppressClickUntilRef.current) return;
                selectRoot(p.id);
              }}
            />
          ))}

          {genBands?.map((b) => (
            <div key={`band-${b.id}`} className="gen-band" style={{ top: b.y }} />
          ))}
        </div>

        {genLabels?.map((l) => (
          <div key={`label-${l.gen}`} className="gen-label" style={{ top: l.y * view.scale + view.ty }}>
            {t('heritageTree.generationLabel', { count: l.gen })}
          </div>
        ))}

        {/* Sits outside #canvas: inside it, the message inherited the pan/zoom
            transform and drifted off-screen the moment the view moved. */}
        {nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-x-6 top-1/2 z-20 -translate-y-1/2 text-center text-sm text-muted-foreground">
            <p className="text-base font-medium text-foreground">{t('heritageTree.emptyTitle')}</p>
            <p className="mt-1">{t('heritageTree.emptyBody')}</p>
          </div>
        )}

        <Legend nodes={nodes} onMeasure={onLegendMeasure} />
        <CanvasControls
          onZoomIn={() => zoomFromMiddle(1.2)}
          onZoomOut={() => zoomFromMiddle(1 / 1.2)}
          onFit={() => frame(true)}
          zoomPercent={view.scale * 100}
        />

        <AnalyticsModal show={showAnalytics} onClose={() => setShowAnalytics(false)} indis={indis} nodes={nodes} fams={fams} rootId={rootId} />
      </div>
    </div>
  );
}
