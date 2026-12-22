/**
 * Pan/zoom SVG container shared by every chart type.
 * Children are rendered inside a <g transform="...")> that responds to wheel + drag.
 */
import React, { useEffect, useLayoutEffect, useRef, useState, useCallback, useImperativeHandle } from 'react';
import { DEFAULT_THEME } from './theme.js';
import { exportChartAsPdf, exportChartAsPng, exportChartAsSvg, printChart } from '../../lib/chartExport.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { CanvasControls } from '../ui/CanvasControls.jsx';
import { CHART_FIT_MAX_SCALE, CHART_FIT_MIN_SCALE, computeFitView, computeFocusView, fitSignature } from './fitView.js';

const NO_PANE = { width: 0, height: 0 };

export const ChartCanvas = React.forwardRef(function ChartCanvas(
  {
    width = '100%',
    height = '100%',
    minZoom = 0.15,
    maxZoom = 4,
    theme = DEFAULT_THEME,
    page = {},
    overlays = [],
    onOverlaysChange,
    onOverlaysPreview,
    onOverlaysCommit,
    onSelectOverlay,
    selectedOverlayId,
    filename,
    exportSettings,
    focusId = null,
    // Title and note clear of the boxes. Charts saved before this keep them
    // where they were, because pictures were placed around them.
    titleAbove = false,
    children,
  },
  ref
) {
  const { t } = useTranslation();
  const modal = useModal();
  const svgRef = useRef(null);
  const contentRef = useRef(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const drag = useRef(null);
  const overlayDrag = useRef(null);
  const pointers = useRef(new Map());
  const pinch = useRef(null);
  // Content+pane signature of the last automatic framing (see "Automatic
  // framing" below) and the frame it is scheduled on.
  const fittedSignatureRef = useRef(null);
  const fitRafRef = useRef(0);
  // The content the reader has moved or zoomed; a side panel opening beside it
  // must not undo that.
  const movedContentRef = useRef(null);
  const contentSignatureRef = useRef('');

  const emitOverlays = useCallback((next, options = {}) => {
    const { finalize = false } = options;
    const updater = finalize ? onOverlaysCommit : onOverlaysPreview;
    const callback = updater || onOverlaysChange;
    callback?.(next, { finalize });
  }, [onOverlaysChange, onOverlaysPreview, onOverlaysCommit]);

  const onWheel = useCallback(
    (e) => {
      e.preventDefault();
      const svg = svgRef.current;
      if (!svg) return;
      movedContentRef.current = contentSignatureRef.current;
      const rect = svg.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      setView((v) => {
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
        const nk = Math.min(maxZoom, Math.max(minZoom, v.k * factor));
        const ratio = nk / v.k;
        return { k: nk, x: mx - (mx - v.x) * ratio, y: my - (my - v.y) * ratio };
      });
    },
    [minZoom, maxZoom]
  );

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, [onWheel]);

  // The buttons keep the middle of the pane where it is.
  const zoomBy = (factor) => {
    movedContentRef.current = contentSignatureRef.current;
    const rect = svgRef.current?.getBoundingClientRect();
    const mx = (rect?.width || 0) / 2;
    const my = (rect?.height || 0) / 2;
    setView((v) => {
      const k = Math.min(maxZoom, Math.max(minZoom, v.k * factor));
      return { k, x: mx - (mx - v.x) * (k / v.k), y: my - (my - v.y) * (k / v.k) };
    });
  };

  const finalizeOverlayDrag = () => {
    if (!overlayDrag.current) return;
    const next = overlayDrag.current.preview;
    if (next) {
      emitOverlays(next, { finalize: true });
    }
    overlayDrag.current = null;
  };

  const onPointerDown = (e) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch (_) { /* noop */ }
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      pinch.current = {
        dist,
        k: view.k,
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
        vx: view.x,
        vy: view.y,
      };
      drag.current = null;
      return;
    }
    if (overlayDrag.current) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
  };

  const onPointerMove = (e) => {
    if (pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const pinchState = pinch.current;
    if (pinchState && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const svg = svgRef.current;
      const rect = svg ? svg.getBoundingClientRect() : { left: 0, top: 0 };
      const cx = (a.x + b.x) / 2 - rect.left;
      const cy = (a.y + b.y) / 2 - rect.top;
      const startCx = pinchState.cx - rect.left;
      const startCy = pinchState.cy - rect.top;
      movedContentRef.current = contentSignatureRef.current;
      const nk = Math.min(maxZoom, Math.max(minZoom, pinchState.k * (dist / pinchState.dist)));
      const ratio = nk / pinchState.k;
      setView({
        k: nk,
        x: cx - (startCx - pinchState.vx) * ratio,
        y: cy - (startCy - pinchState.vy) * ratio,
      });
      return;
    }
    if (overlayDrag.current) {
      const { id, startX, startY, original } = overlayDrag.current;
      const dx = (e.clientX - startX) / view.k;
      const dy = (e.clientY - startY) / view.k;
      const next = overlays.map((overlay) => (overlay.id === id ? moveOverlay(original, dx, dy) : overlay));
      overlayDrag.current.preview = next;
      emitOverlays(next, { finalize: false });
      return;
    }
    const dragState = drag.current;
    if (!dragState) return;
    if (Math.hypot(e.clientX - dragState.x, e.clientY - dragState.y) > 4) movedContentRef.current = contentSignatureRef.current;
    setView((v) => ({
      ...v,
      x: dragState.vx + (e.clientX - dragState.x),
      y: dragState.vy + (e.clientY - dragState.y),
    }));
  };

  const onPointerUp = (e) => {
    if (overlayDrag.current) {
      finalizeOverlayDrag();
    }
    pointers.current.delete(e?.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) {
      drag.current = null;
    }
  };

  // Measure the drawn content and the pane. Returns null until both are real —
  // on the first commit the container is often still 0x0, and fitting to that
  // would leave the chart parked off-screen.
  const measure = useCallback(() => {
    const svg = svgRef.current;
    const content = contentRef.current;
    if (!svg || !content) return null;
    let bbox;
    try { bbox = content.getBBox(); } catch { return null; }
    if (!bbox || bbox.width < 1 || bbox.height < 1) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return { bbox, viewport: { width: rect.width, height: rect.height } };
  }, []);

  // Scale + center the drawn content inside the visible SVG. Without this the
  // view stays anchored at the top-left origin and, on small screens, a chart's
  // subject can render entirely off-screen with no way to recover via Reset.
  // See fitView.js for why the automatic fit is capped at 1x and floored at
  // 0.25x rather than using the wider manual zoom range.
  const fitToContent = useCallback((premeasured = null) => {
    const measured = premeasured || measure();
    if (!measured) return false;
    const next = computeFitView(measured.bbox, measured.viewport, {
      minScale: Math.max(minZoom, CHART_FIT_MIN_SCALE),
      maxScale: Math.min(maxZoom, CHART_FIT_MAX_SCALE),
    });
    if (!next) return false;
    setView(next);
    return true;
  }, [measure, minZoom, maxZoom]);

  const onReset = useCallback(() => {
    // A manual Reset always refits, and records what it framed so the
    // automatic pass below doesn't immediately repeat it.
    movedContentRef.current = null;
    const measured = measure();
    fittedSignatureRef.current = measured ? fitSignature(measured.bbox, measured.viewport) : null;
    fitToContent();
  }, [fitToContent, measure]);

  // --- Automatic framing -----------------------------------------------
  // The chart frames itself once the content is measurable, and again whenever
  // WHAT is drawn changes (new root person, new chart type, more generations)
  // or the pane resizes. The trigger is the content bbox + pane size, not a
  // render count: panning and zooming leave the bbox untouched, so a user's
  // manual view survives every subsequent re-render. No animation — the first
  // frame is simply correct, which is also the right answer for
  // prefers-reduced-motion.
  const autoFit = useCallback(() => {
    // Never measure mid-gesture: getBBox forces layout, and a drag would pay
    // for it on every pointer move.
    if (drag.current || overlayDrag.current || pinch.current) return;
    const measured = measure();
    if (!measured) return;
    const signature = fitSignature(measured.bbox, measured.viewport);
    if (signature === fittedSignatureRef.current) return;
    fittedSignatureRef.current = signature;
    contentSignatureRef.current = fitSignature(measured.bbox, NO_PANE);
    if (movedContentRef.current === contentSignatureRef.current) return;
    movedContentRef.current = null;
    const focusElement = focusId
      && [...contentRef.current.querySelectorAll('[data-chart-object-kind="person"]')].find((element) => element.getAttribute('data-chart-object-id') === focusId);
    // A chart with no box for that person (a list, a graph) starts at its corner.
    const focus = (focusElement && boundsRelativeTo(focusElement, contentRef.current)) || { x: measured.bbox.x, y: measured.bbox.y, width: 0, height: 0 };
    const focused = focusId && computeFocusView(measured.bbox, focus, measured.viewport);
    if (focused) setView(focused);
    else fitToContent(measured);
  }, [fitToContent, focusId, measure]);

  const scheduleAutoFit = useCallback(() => {
    if (fitRafRef.current) return;
    fitRafRef.current = requestAnimationFrame(() => {
      fitRafRef.current = 0;
      autoFit();
    });
  }, [autoFit]);

  // Runs after every commit, before paint, so the chart's first frame is
  // already framed — no flash of an off-centre view. The signature check makes
  // all but the meaningful commits no-ops, and commits that only moved the
  // camera skip the measurement outright: getBBox forces a layout of the whole
  // chart, which is not something to pay for on every wheel tick of a
  // 5,000-person tree.
  const lastViewRef = useRef(view);
  useLayoutEffect(() => {
    const viewChanged = lastViewRef.current !== view;
    lastViewRef.current = view;
    if (viewChanged && fittedSignatureRef.current) return;
    autoFit();
  });

  // The pane itself can change size without a re-render (first layout pass,
  // side panel opening, rotation) — that is also a reframe. Deferred a frame so
  // the measurement never happens inside the resize callback itself.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => scheduleAutoFit());
    observer.observe(svg);
    return () => observer.disconnect();
  }, [scheduleAutoFit]);

  useEffect(() => () => {
    if (fitRafRef.current) cancelAnimationFrame(fitRafRef.current);
  }, []);

  const background = page.backgroundColor || theme.background;

  const exportOptions = {
    page,
    filename: filename || page.title || 'chart',
    exportSettings,
    fileNameTemplate: exportSettings?.fileNameTemplate,
  };

  const showExportError = (error) => {
    console.error('[CloudTreeWeb] chart export failed', error);
    modal.alert(t('charts.exportFailed'));
  };
  const onExportSvg = () => exportChartAsSvg(svgRef.current, exportOptions);
  const onExportPng = () => exportChartAsPng(svgRef.current, exportOptions, background).catch(showExportError);
  const onExportPdf = () => exportChartAsPdf(svgRef.current, exportOptions, background).catch(showExportError);
  const onPrint = () => {
    try {
      printChart(svgRef.current, exportOptions);
    } catch (error) {
      showExportError(error);
    }
  };

  useImperativeHandle(ref, () => ({
    focusRoot: () => onReset(),
    resetView: () => onReset(),
    exportSvg: onExportSvg,
    exportPng: onExportPng,
    exportPdf: onExportPdf,
    print: onPrint,
    measurePageBreakObjects: () => measurePageBreakObjects(contentRef.current),
  }), [onReset, onExportSvg, onExportPng, onExportPdf, onPrint]);

  return (
    // width/height are props and background comes from the chart theme, so
    // they stay inline.
    <div className="relative overflow-hidden" style={{ width, height, background }}>
      <svg
        ref={svgRef}
        width="100%"
        height="100%"
        className="block touch-none"
        style={{ cursor: drag.current ? 'grabbing' : 'grab' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerUp}
      >
        <rect x="0" y="0" width="100%" height="100%" fill={background} />
        <g ref={contentRef} data-chart-export-content="true" transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
          {(page.title || page.note) && (
            <g pointerEvents="none" transform={titleAbove ? `translate(0,${page.note ? -46 : -24})` : undefined}>
              {page.title && <text x={24} y={34} fill={theme.text} fontSize={20} fontFamily={theme.fontFamily} fontWeight={700}>{page.title}</text>}
              {page.note && <text x={24} y={56} fill={theme.textMuted} fontSize={12} fontFamily={theme.fontFamily}>{page.note}</text>}
            </g>
          )}
          {children}
          <OverlayLayer
            overlays={overlays}
            theme={theme}
            selectedOverlayId={selectedOverlayId}
            onSelect={onSelectOverlay}
            onDragStart={(event, overlay) => {
              event.stopPropagation();
              onSelectOverlay?.(overlay.id);
              overlayDrag.current = {
                id: overlay.id,
                startX: event.clientX,
                startY: event.clientY,
                original: overlay,
              };
            }}
          />
        </g>
      </svg>
      <CanvasControls
        onZoomIn={() => zoomBy(1.2)}
        onZoomOut={() => zoomBy(1 / 1.2)}
        onFit={onReset}
        zoomPercent={view.k * 100}
      />
    </div>
  );
});

// Marks what is selected on screen; never part of an export.
const SELECTION = 'hsl(var(--ring))';

function OverlayLayer({ overlays, theme, onDragStart, onSelect, selectedOverlayId }) {
  if (!Array.isArray(overlays) || overlays.length === 0) return null;
  return (
    <g>
      {overlays.map((overlay) => {
        const isSelected = overlay.id === selectedOverlayId;
        const opacity = overlayOpacity(overlay);
        if (overlay.type === 'line') {
          const stroke = overlay.color || theme.text;
          const strokeWidth = overlay.strokeWidth || 2;
          const dashArray = strokeDashArray(overlay.strokeDash, strokeWidth);
          return (
            <g
              key={overlay.id}
              data-chart-object-kind="overlay"
              data-chart-object-id={overlay.id}
              opacity={opacity}
              onPointerDown={(event) => {
                onSelect?.(overlay.id);
                onDragStart(event, overlay);
              }}
              style={{ cursor: 'move' }}
            >
              {isSelected ? <line data-export-exclude="true" x1={overlay.x1} y1={overlay.y1} x2={overlay.x2} y2={overlay.y2} stroke={SELECTION} strokeWidth={strokeWidth + 6} strokeOpacity={0.35} strokeLinecap="round" /> : null}
              <line x1={overlay.x1} y1={overlay.y1} x2={overlay.x2} y2={overlay.y2} stroke={stroke} strokeWidth={strokeWidth} strokeDasharray={dashArray} />
              <line x1={overlay.x1} y1={overlay.y1} x2={overlay.x2} y2={overlay.y2} stroke="transparent" strokeWidth={12} />
            </g>
          );
        }

        if (overlay.type === 'image') {
          return (
            <g key={overlay.id} opacity={opacity} data-chart-object-kind="overlay" data-chart-object-id={overlay.id}>
              <image
                href={overlay.href}
                x={overlay.x}
                y={overlay.y}
                width={overlay.width || 180}
                height={overlay.height || 120}
                preserveAspectRatio="xMidYMid meet"
                style={{ cursor: 'move' }}
                onPointerDown={(event) => {
                  onSelect?.(overlay.id);
                  onDragStart(event, overlay);
                }}
              />
              {isSelected && (
                <rect
                  x={overlay.x}
                  y={overlay.y}
                  width={overlay.width || 180}
                  height={overlay.height || 120}
                  data-export-exclude="true"
                  fill="none"
                  stroke={SELECTION}
                  strokeDasharray="4 3"
                  strokeWidth={1.5}
                />
              )}
            </g>
          );
        }

        return (
          <React.Fragment key={overlay.id}>
          {isSelected ? (
            <line
              data-export-exclude="true"
              x1={overlay.x}
              x2={overlay.x + String(overlay.text || '').length * (overlay.fontSize || 18) * 0.55}
              y1={overlay.y + 5}
              y2={overlay.y + 5}
              stroke={SELECTION}
              strokeWidth={2}
            />
          ) : null}
          <text
            data-chart-object-kind="overlay"
            data-chart-object-id={overlay.id}
            x={overlay.x}
            y={overlay.y}
            fill={overlay.color || theme.text}
            fontSize={overlay.fontSize || 18}
            fontFamily={theme.fontFamily}
            fontWeight={overlayFontWeight(overlay)}
            opacity={opacity}
            style={{ cursor: 'move', userSelect: 'none' }}
            onPointerDown={(event) => {
              onSelect?.(overlay.id);
              onDragStart(event, overlay);
            }}
          >
            {overlay.text}
          </text>
          </React.Fragment>
        );
      })}
    </g>
  );
}

function measurePageBreakObjects(content) {
  if (!content) return null;
  let contentBounds;
  try {
    const bbox = content.getBBox();
    contentBounds = { x: bbox.x, y: bbox.y, width: bbox.width, height: bbox.height };
  } catch {
    return null;
  }
  const seen = new Set();
  const objects = [];
  for (const element of content.querySelectorAll('[data-chart-object-kind="person"], [data-chart-object-kind="overlay"]')) {
    const id = element.getAttribute('data-chart-object-id');
    const kind = element.getAttribute('data-chart-object-kind');
    if (!id || seen.has(`${kind}:${id}`)) continue;
    const bounds = boundsRelativeTo(element, content);
    if (!bounds) continue;
    seen.add(`${kind}:${id}`);
    objects.push({ id, kind, bounds });
  }
  return { contentBounds, objects };
}

function boundsRelativeTo(element, ancestor) {
  try {
    const bbox = element.getBBox();
    const elementMatrix = element.getCTM();
    const ancestorMatrix = ancestor.getCTM();
    if (!elementMatrix || !ancestorMatrix) return null;
    const matrix = ancestorMatrix.inverse().multiply(elementMatrix);
    const points = [
      new DOMPoint(bbox.x, bbox.y),
      new DOMPoint(bbox.x + bbox.width, bbox.y),
      new DOMPoint(bbox.x, bbox.y + bbox.height),
      new DOMPoint(bbox.x + bbox.width, bbox.y + bbox.height),
    ].map((point) => point.matrixTransform(matrix));
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    return {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
  } catch {
    return null;
  }
}

// Object Inspector edits write `fontWeight` ('normal'|'bold'); older overlays
// may still carry a boolean `bold`. Render either as an SVG numeric weight.
function overlayFontWeight(overlay) {
  if (overlay.fontWeight === 'bold' || overlay.fontWeight === 700) return 700;
  if (overlay.fontWeight === 'normal' || overlay.fontWeight === 400) return 400;
  return overlay.bold ? 700 : 500;
}

// Clamp the inspector's 0–1 opacity; undefined means fully opaque.
function overlayOpacity(overlay) {
  const value = overlay.opacity;
  if (value === undefined || value === null || !Number.isFinite(Number(value))) return 1;
  return Math.min(1, Math.max(0, Number(value)));
}

// Map the inspector's stroke-style choice to an SVG strokeDasharray, scaling
// the pattern by the line's stroke width so it reads at any thickness.
function strokeDashArray(strokeDash, strokeWidth = 2) {
  const w = Math.max(0.5, Number(strokeWidth) || 2);
  if (strokeDash === 'dashed') return `${w * 3} ${w * 2}`;
  if (strokeDash === 'dotted') return `${w} ${w * 1.5}`;
  return undefined;
}

function moveOverlay(overlay, dx, dy) {
  if (overlay.type === 'line') {
    return {
      ...overlay,
      x1: overlay.x1 + dx,
      y1: overlay.y1 + dy,
      x2: overlay.x2 + dx,
      y2: overlay.y2 + dy,
    };
  }
  return { ...overlay, x: overlay.x + dx, y: overlay.y + dy };
}

ChartCanvas.displayName = 'ChartCanvas';

export default ChartCanvas;
