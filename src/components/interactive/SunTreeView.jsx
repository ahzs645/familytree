/** Descendants in rings around the focus person. */
import React, { useEffect, useMemo } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { localizeNoName } from '../../lib/personDisplayName.js';
import { textDirection, wrapGraphemes } from '../../lib/i18n.js';
import { cn } from '../../lib/utils.js';
import { lifeSpanLabel } from '../../models/index.js';
import { CanvasControls } from '../ui/CanvasControls.jsx';
import { buildSunTreeLayout, sunNodeClass } from './sunTreeLayout.js';
import { treeNodeProps } from './treeNodeProps.js';
import { useCanvasView } from './useCanvasView.js';
import { usePersonPress } from './usePersonPress.js';

const ROOT_RADIUS = 52;

export function SunTreeView({ descendantTree, activeId, selectedId, actions, menu, covered = 0 }) {
  const { t } = useTranslation();
  const layout = useMemo(() => buildSunTreeLayout(descendantTree), [descendantTree]);
  const bounds = useMemo(() => ({
    minX: layout.bounds.minX,
    minY: layout.bounds.minY,
    maxX: layout.bounds.minX + layout.bounds.width,
    maxY: layout.bounds.minY + layout.bounds.height,
  }), [layout]);
  const canvas = useCanvasView({ bounds, focus: { x: 0, y: 0 }, legible: 0.9, min: 0.05, max: 8, resetKey: activeId });
  const press = usePersonPress({ onSelect: actions.select, onFocus: actions.focus });

  const { reveal, size } = canvas;
  useEffect(() => {
    const node = selectedId && layout.nodes.find((candidate) => candidate.id === selectedId);
    if (node) reveal(node, covered * size.height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, reveal]);

  const alone = layout.nodes.length <= 1;
  return (
    <div className="relative h-full w-full overflow-hidden bg-background">
      <div
        ref={canvas.containerRef}
        className={cn('absolute inset-0 touch-none select-none', canvas.dragging ? 'cursor-grabbing' : 'cursor-grab')}
        onClick={(event) => press(null, event)}
        {...canvas.handlers}
      >
        <svg role="group" aria-label={t('interactiveTree.canvasLabel')} className={cn('h-full w-full', !canvas.ready && 'invisible')}>
          <g transform={canvas.transform}>
            {layout.rings.map((ring) => (
              <circle key={ring.generation} r={ring.radius} fill="none" stroke="hsl(var(--border))" />
            ))}
            {layout.links.map((link) => (
              <line
                key={`${link.type}-${link.from}-${link.to}`}
                x1={link.x1}
                y1={link.y1}
                x2={link.x2}
                y2={link.y2}
                stroke="hsl(var(--muted-foreground))"
                strokeOpacity={link.type === 'partner' ? 0.7 : 0.4}
                strokeWidth={link.type === 'partner' ? 1.6 : 1}
              />
            ))}
            {layout.nodes.map((node) => (
              <SunPerson
                key={node.id}
                node={node}
                selected={node.id === selectedId}
                groupProps={treeNodeProps({
                  id: node.id,
                  person: node.person,
                  label: localizeNoName(node.person?.fullName),
                  selected: node.id === selectedId,
                  press,
                  onFocus: actions.focus,
                  menu,
                })}
              />
            ))}
          </g>
        </svg>
      </div>
      {alone ? <p className="absolute inset-x-0 top-6 text-center text-sm text-muted-foreground">{t('interactiveTree.noDescendants')}</p> : null}
      <CanvasControls
        onZoomIn={() => canvas.zoomBy(1.25)}
        onZoomOut={() => canvas.zoomBy(0.8)}
        onFit={canvas.fit}
        zoomPercent={canvas.view.scale * 100}
      />
    </div>
  );
}

function SunPerson({ node, selected, groupProps }) {
  const dates = lifeSpanLabel(node.person);
  const name = localizeNoName(node.person?.fullName);
  const tint = { male: 'hsl(var(--male))', female: 'hsl(var(--female))' }[sunNodeClass(node.person)] || 'hsl(var(--unknown))';

  if (node.kind === 'root') {
    const lines = wrapGraphemes(name, 14, 2);
    return (
      <g {...groupProps}>
        <circle data-ring="" r={ROOT_RADIUS} fill="hsl(var(--card))" stroke={selected ? 'hsl(var(--ring))' : tint} strokeWidth={selected ? 4 : 2.5} />
        {lines.map((line, index) => (
          <text key={index} y={(index - (lines.length - 1) / 2) * 15 - (dates ? 3 : -4)} textAnchor="middle" fontSize={13} fontWeight={600} fill="hsl(var(--foreground))">{line}</text>
        ))}
        {dates ? <text y={lines.length > 1 ? 24 : 18} textAnchor="middle" fontSize={11} fill="hsl(var(--muted-foreground))">{dates}</text> : null}
      </g>
    );
  }

  // Names run outwards along the ray and are turned over on the far side, so
  // none of them is upside down.
  const angle = Math.atan2(Math.sin(node.angle), Math.cos(node.angle));
  const flipped = Math.abs(angle) > Math.PI / 2;
  const x = (flipped ? -1 : 1) * (node.radius + 6);
  // `start` is the side a script is read from, so it swaps for Arabic.
  const anchor = flipped === (textDirection(name) === 'rtl') ? 'start' : 'end';
  const [firstLine] = wrapGraphemes(name, 22, 1);
  return (
    <g {...groupProps} transform={`translate(${node.x} ${node.y}) rotate(${(angle * 180) / Math.PI + (flipped ? 180 : 0)})`}>
      <rect x={flipped ? -140 : -12} y={-13} width={152} height={26} fill="transparent" />
      <circle
        data-ring=""
        r={node.radius}
        fill={tint}
        fillOpacity={node.person?.deathDate ? 0.6 : 1}
        stroke={selected ? 'hsl(var(--ring))' : 'none'}
        strokeWidth={3}
      />
      <text x={x} y={dates ? -1 : 4} textAnchor={anchor} direction={textDirection(name)} fontSize={12} fontWeight={500} fill="hsl(var(--foreground))">{firstLine}</text>
      {dates ? <text x={x} y={11} textAnchor={flipped ? 'end' : 'start'} direction="ltr" fontSize={10} fill="hsl(var(--muted-foreground))">{dates}</text> : null}
    </g>
  );
}

export default SunTreeView;
