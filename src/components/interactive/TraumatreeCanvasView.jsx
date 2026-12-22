/** Everyone in the family graph on one canvas, with their group boxes. */
import React, { useMemo } from 'react';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { lifeSpanLabel } from '../../models/index.js';
import { buildCanvasLayout } from './canvasTreeLayout.js';
import { generationName } from './threeDTree/canvasLabels.js';
import { makePalette } from './threeDTree/palette.js';
import { colorsForGender } from './threeDTree/personColors.js';
import { TreeCanvas } from './TreeCanvas.jsx';
import { useKinshipTo } from './useKinshipTo.js';

export function TraumatreeCanvasView({ graph, activeId, selectedId, actions, menu, covered }) {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const palette = useMemo(() => makePalette(theme === 'dark'), [theme]);
  const layout = useMemo(() => buildCanvasLayout(graph), [graph]);
  const kinshipOf = useKinshipTo(activeId);
  const cards = useMemo(() => layout.cards.map((card) => ({
    ...card,
    tint: colorsForGender(card.person?.gender, palette).base,
    details: [lifeSpanLabel(card.person), card.id === activeId ? t('interactiveTree.isFocus') : kinshipOf?.(card.id)].filter(Boolean),
    badge: ['High', 'Medium'].includes(card.node.status?.duplicateRisk) ? t('interactiveTree.maybeDuplicate') : '',
  })), [layout, palette, kinshipOf, activeId, t]);

  return (
    <TreeCanvas
      cards={cards}
      lines={layout.lines}
      bounds={layout.bounds}
      labels={layout.generations.map(({ generation, y }) => ({
        key: generation,
        minX: layout.bounds.minX,
        maxX: layout.bounds.maxX,
        y: y - 26,
        text: generationName(generation),
        color: palette.muted,
      }))}
      under={layout.groups.map((group) => (
        <g key={group.id}>
          <rect
            x={group.x}
            y={group.y}
            width={group.width}
            height={group.height}
            rx={16}
            fill="hsl(var(--interactive) / 0.06)"
            stroke="hsl(var(--interactive) / 0.5)"
            strokeDasharray="6 6"
          />
          <text x={group.x + group.width / 2} y={group.y + 11} textAnchor="middle" fontSize={11} fill="hsl(var(--interactive))">{group.name}</text>
        </g>
      ))}
      activeId={activeId}
      selectedId={selectedId}
      actions={actions}
      menu={menu}
      covered={covered}
      emptyText={t('interactiveTree.noRelatives')}
    />
  );
}

export default TraumatreeCanvasView;
