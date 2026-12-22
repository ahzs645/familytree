/**
 * A drawn graph that can be read: the kit's picture with one transparent,
 * focusable area per value on top, and a read-out beside the current one. Goes
 * inside an <svg>, so it works on a page and on the zoomable chart canvas.
 *
 * Mouse: hover reads, a click opens the list. Touch: a tap reads, a button in
 * the read-out opens the list. Keyboard: one tab stop, arrow keys walk through
 * the values, Enter opens the list.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { graphReadout } from '../../lib/graphs/spec.js';
import { cn } from '../../lib/utils.js';
import { Button } from '../ui/Button.jsx';

const keyOf = ({ series, index }) => `${series}:${index}`;

/** The mark an arrow key leads to, or null at the edge. */
function neighbour(marks, current, key, along, rtl) {
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 1, ArrowUp: -1 }[key];
  const across = key === 'ArrowRight' || key === 'ArrowLeft';
  const by = across && rtl ? -step : step;
  const alongIndex = across === (along === 'across');
  const [walk, keep] = alongIndex ? ['index', 'series'] : ['series', 'index'];
  const line = marks.filter((mark) => (mark[walk] - current[walk]) * by > 0);
  if (!line.length) return null;
  const nearest = Math.min(...line.map((mark) => Math.abs(mark[walk] - current[walk])));
  // An empty segment has no mark. Take the closest one in the next bar.
  return line
    .filter((mark) => Math.abs(mark[walk] - current[walk]) === nearest)
    .sort((a, b) => Math.abs(a[keep] - current[keep]) - Math.abs(b[keep] - current[keep]))[0];
}

export function GraphMarks({ graph, artwork, theme, shape, onOpen, openLabel }) {
  const { t, localization } = useTranslation();
  const rtl = localization.direction === 'rtl';
  const [active, setActive] = useState(null);
  const [pinned, setPinned] = useState(false);
  const areas = useRef(new Map());
  const pointer = useRef('mouse');
  const { marks, plot } = artwork;
  const current = active && marks.find((mark) => keyOf(mark) === active);
  const tabStop = current || marks[0];
  const lines = (shape || graph.kind) === 'lines';

  const close = () => { setActive(null); setPinned(false); };
  const read = (mark) => graphReadout(graph, mark.series, mark.index, { theme, localization });
  const canOpen = (mark) => Boolean(onOpen && graph.series[mark.series]?.ids?.[mark.index]?.length);
  const nameOf = (mark) => {
    const { heading, rows, detail } = read(mark);
    // In a chart of several series the focused value is read first.
    const spoken = rows.some((row) => row.active) ? rows.filter((row) => row.active) : rows;
    return [heading, ...spoken.map((row) => (row.label ? `${row.label}: ${row.value}` : row.value)), detail, canOpen(mark) && openLabel].filter(Boolean).join(', ');
  };

  return (
    <>
      <g dangerouslySetInnerHTML={{ __html: artwork.body }} />
      {current ? (
        lines
          ? <line x1={current.cx} x2={current.cx} y1={plot.y} y2={plot.y + plot.height} stroke={theme.muted} strokeWidth={1} pointerEvents="none" />
          : current.path
            ? <path d={current.path} fill={theme.ink} fillOpacity={0.14} pointerEvents="none" />
            : <rect x={current.x} y={current.y} width={current.width} height={current.height} rx={4} fill={theme.ink} fillOpacity={0.07} pointerEvents="none" />
      ) : null}
      <g role="group" aria-label={`${graph.title}. ${t('graphs.keyboardHint')}`}>
        {marks.map((mark) => {
          const key = keyOf(mark);
          const press = canOpen(mark);
          const area = (box) => <rect x={box.x} y={box.y} width={box.width} height={box.height} rx={4} />;
          return (
            <g
              key={key}
              ref={(node) => { if (node) areas.current.set(key, node); else areas.current.delete(key); }}
              role={press ? 'button' : 'img'}
              tabIndex={tabStop === mark ? 0 : -1}
              aria-label={nameOf(mark)}
              fill="transparent"
              className={cn('outline-none focus-visible:stroke-ring focus-visible:stroke-2', press && 'cursor-pointer')}
              onPointerDown={(event) => { pointer.current = event.pointerType || 'mouse'; }}
              onPointerEnter={(event) => { if (event.pointerType !== 'touch' && !pinned) setActive(key); }}
              onPointerLeave={(event) => { if (event.pointerType !== 'touch' && !pinned) setActive(null); }}
              onFocus={() => setActive(key)}
              onBlur={() => { if (!pinned) setActive(null); }}
              onClick={() => {
                if (pointer.current === 'touch') { setActive(key); setPinned(true); return; }
                if (press) onOpen(mark.series, mark.index);
              }}
              onKeyDown={(event) => {
                pointer.current = 'mouse';
                if (event.key === 'Escape' && active) { event.stopPropagation(); close(); return; }
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  if (press) onOpen(mark.series, mark.index);
                  return;
                }
                const next = event.key === 'Home' ? marks[0]
                  : event.key === 'End' ? marks.at(-1)
                    : event.key.startsWith('Arrow') ? neighbour(marks, mark, event.key, artwork.along, rtl) : undefined;
                if (next === undefined) return;
                event.preventDefault();
                event.stopPropagation();
                if (next) { setPinned(false); areas.current.get(keyOf(next))?.focus(); }
              }}
            >
              {mark.path ? <path d={mark.path} /> : area(mark)}
              {mark.legend ? area(mark.legend) : null}
            </g>
          );
        })}
      </g>
      {current ? (
        <Readout
          key={active}
          anchor={areas.current.get(active)}
          mark={current}
          reading={read(current)}
          rtl={rtl}
          onClose={pinned ? close : undefined}
          onOpen={pinned && canOpen(current) ? () => { close(); onOpen(current.series, current.index); } : undefined}
        />
      ) : null}
    </>
  );
}

function Readout({ anchor, mark, reading, rtl, onOpen, onClose }) {
  const { t } = useTranslation();
  const pinned = Boolean(onClose);
  const ref = useRef(null);
  const [at, setAt] = useState(null);

  useLayoutEffect(() => {
    const svg = anchor?.ownerSVGElement;
    const box = ref.current?.getBoundingClientRect();
    const matrix = anchor?.getScreenCTM?.();
    if (!svg || !box || !matrix) return;
    const x = matrix.a * mark.cx + matrix.c * mark.cy + matrix.e;
    // Above the whole row of a bar or cell, above the point of a column or line.
    const top = mark.height <= 60 ? Math.min(mark.y, mark.cy) : mark.cy;
    const y = matrix.b * mark.cx + matrix.d * top + matrix.f;
    const left = Math.max(8, Math.min(document.documentElement.clientWidth - box.width - 8, x - box.width / 2));
    const foot = matrix.b * mark.cx + matrix.d * (mark.height <= 60 ? mark.y + mark.height : mark.cy) + matrix.f;
    setAt({ left, top: y - box.height - 10 >= 8 ? y - box.height - 10 : foot + 14 });
    // The button of a pinned read-out makes it taller.
  }, [anchor, mark, pinned]);

  useEffect(() => {
    if (!onClose) return undefined;
    const outside = (event) => { if (!ref.current?.contains(event.target) && !anchor?.contains(event.target)) onClose(); };
    // The read-out stands still while the page moves under it.
    const moved = (event) => { if (!ref.current?.contains(event.target)) onClose(); };
    const escape = (event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', moved, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', moved, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div
      ref={ref}
      // Each value names itself to a screen reader; this is the same, for the eye.
      aria-hidden={onOpen ? undefined : true}
      dir={rtl ? 'rtl' : 'ltr'}
      data-graph-readout=""
      style={{ position: 'fixed', left: at?.left ?? 0, top: at?.top ?? 0, visibility: at ? 'visible' : 'hidden' }}
      className={cn('z-[1000] max-w-[min(18rem,calc(100vw-1rem))] rounded-lg border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md', !onClose && 'pointer-events-none')}
    >
      <div className="font-semibold"><bdi>{reading.heading}</bdi></div>
      {reading.rows.map((row, index) => (
        <div key={index} className="mt-0.5 flex items-center gap-2">
          {row.color ? <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: row.color }} /> : null}
          {row.label ? <span className={cn('flex-1', row.active ? 'text-foreground' : 'text-muted-foreground')}>{row.label}</span> : null}
          <span className={cn('ms-2 tabular-nums', (row.active || reading.rows.length === 1) && 'font-semibold')}>{row.value}</span>
        </div>
      ))}
      {reading.detail ? <div className="mt-0.5 text-xs text-muted-foreground">{reading.detail}</div> : null}
      {onOpen ? <Button size="sm" variant="secondary" className="mt-2 min-h-11 w-full" onClick={onOpen}>{t('graphs.showList')}</Button> : null}
    </div>,
    document.body,
  );
}
