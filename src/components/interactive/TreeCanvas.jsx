import React, { useEffect } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { localizeNoName } from '../../lib/personDisplayName.js';
import { cn } from '../../lib/utils.js';
import { BdiText } from '../BdiText.jsx';
import { CanvasControls } from '../ui/CanvasControls.jsx';
import { initials } from './PersonTile.jsx';
import { useCanvasView } from './useCanvasView.js';
import { usePersonPress } from './usePersonPress.js';

/**
 * A pannable, zoomable tree of person cards; the flat and the canvas view put
 * their own arrangement on it.
 *
 *   cards    [{ id, person, x, y, width, height, node, tint, details, badge }]
 *   lines    [{ id, d, familyId, dashed }] in the same coordinates
 *   under    SVG drawn below the lines (generation bands, group boxes)
 *   labels   [{ key, x, y, text, color }] text pinned to the start edge
 */
export function TreeCanvas({
  cards,
  lines,
  bounds,
  under,
  labels = [],
  lineWidth = 1.5,
  style,
  activeId,
  selectedId,
  actions,
  menu,
  covered = 0,
  showAvatar = true,
  emptyText,
}) {
  const { t, localization } = useTranslation();
  const rtl = localization.direction === 'rtl';
  const focusCard = cards.find((card) => card.id === activeId);
  const focus = focusCard ? { x: focusCard.x + focusCard.width / 2, y: focusCard.y + focusCard.height / 2 } : null;
  const canvas = useCanvasView({ bounds, focus, legible: 0.85, min: 0.15, max: 3, resetKey: activeId });
  const press = usePersonPress({ onSelect: actions.select, onFocus: actions.focus });

  // A relative picked in the details is brought into view.
  const { reveal, size } = canvas;
  useEffect(() => {
    const card = selectedId && cards.find((candidate) => candidate.id === selectedId);
    if (card) reveal({ x: card.x + card.width / 2, y: card.y + card.height / 2 }, covered * size.height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, reveal]);

  const { x, y, scale } = canvas.view;
  return (
    <div className="relative h-full w-full overflow-hidden bg-background" style={style}>
      <div
        ref={canvas.containerRef}
        role="group"
        aria-label={t('interactiveTree.canvasLabel')}
        className={cn('absolute inset-0 touch-none select-none overflow-hidden', canvas.dragging ? 'cursor-grabbing' : 'cursor-grab')}
        onClick={(event) => press(null, event)}
        {...canvas.handlers}
      >
        <div
          className={cn('absolute left-0 top-0 origin-top-left', !canvas.ready && 'invisible')}
          style={{ transform: `translate(${x}px, ${y}px) scale(${scale})` }}
        >
          <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width="1" height="1" aria-hidden="true">
            {under}
            <g fill="none" stroke="hsl(var(--muted-foreground))" strokeOpacity="0.6" strokeWidth={lineWidth}>
              {lines.map((line) => <path key={line.id} d={line.d} strokeDasharray={line.dashed ? '4 6' : undefined} />)}
            </g>
          </svg>
          {cards.map((card) => (
            <Card
              key={card.id}
              card={card}
              rtl={rtl}
              focused={card.id === activeId}
              selected={card.id === selectedId}
              showAvatar={showAvatar}
              press={press}
              menu={menu}
            />
          ))}
        </div>
        {labels.map((label) => (
          <LabelAtEdge key={label.key} label={label} view={canvas.view} width={size.width} rtl={rtl} />
        ))}
        {!cards.length ? (
          <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-muted-foreground">{emptyText || t('interactiveTree.pickFromList')}</p>
        ) : null}
      </div>
      <CanvasControls
        onZoomIn={() => canvas.zoomBy(1.25)}
        onZoomOut={() => canvas.zoomBy(0.8)}
        onFit={canvas.fit}
        zoomPercent={scale * 100}
      />
    </div>
  );
}

/** Stays at the side of the view that reading starts from while the tree moves. */
function LabelAtEdge({ label, view, width, rtl }) {
  const start = label.minX * view.scale + view.x;
  const end = label.maxX * view.scale + view.x;
  const inset = rtl ? Math.max(12, width - end + 14 * view.scale) : Math.max(12, start + 14 * view.scale);
  return (
    <span
      className="pointer-events-none absolute -mx-1.5 whitespace-nowrap rounded px-1.5 text-xs font-medium"
      style={{ backgroundColor: label.background || 'hsl(var(--background))', [rtl ? 'right' : 'left']: inset, top: label.y * view.scale + view.y, color: label.color }}
    >
      {label.text}
    </span>
  );
}

const Card = React.memo(function Card({ card, rtl, focused, selected, showAvatar, press, menu }) {
  const { person, node, tint, details = [], badge } = card;
  const name = localizeNoName(person?.fullName);
  return (
    <button
      type="button"
      dir={rtl ? 'rtl' : 'ltr'}
      aria-pressed={selected}
      title={name}
      onClick={(event) => press(card.id, event)}
      className={cn(
        'absolute flex cursor-pointer items-center gap-2 rounded-xl bg-card px-2 text-start text-card-foreground outline-offset-2 hover:bg-accent',
        focused && 'bg-primary text-primary-foreground hover:bg-primary',
        selected && 'outline outline-2 outline-ring',
      )}
      style={{ left: card.x, top: card.y, width: card.width, height: card.height, minHeight: 0 }}
      {...(menu?.handlersFor?.({ person, node }) || {})}
    >
      {showAvatar ? (
        <span
          aria-hidden="true"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-2xs font-semibold"
          style={{ color: tint, backgroundColor: focused ? 'hsl(var(--card))' : `color-mix(in srgb, ${tint} 18%, transparent)` }}
        >
          {initials(person?.fullName)}
        </span>
      ) : <span aria-hidden="true" className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: tint }} />}
      <span className="min-w-0 flex-1 leading-tight">
        <span className={cn('line-clamp-2 text-[13px]', focused ? 'font-semibold' : 'font-medium')}><BdiText>{name}</BdiText></span>
        {details.map((detail, index) => (
          <span key={index} className={cn('block truncate text-2xs', !focused && 'text-muted-foreground')}><BdiText>{detail}</BdiText></span>
        ))}
      </span>
      {badge ? <span className="absolute -top-2 end-2 rounded-full bg-warning px-1.5 text-2xs text-warning-foreground">{badge}</span> : null}
    </button>
  );
});

export default TreeCanvas;
