/**
 * AncestorChart — pedigree layout. The person at the side reading starts from,
 * their ancestors in columns after them.
 */
import React, { useMemo } from 'react';
import { ChartCanvas } from './ChartCanvas.jsx';
import { ChartEmptyState } from './ChartEmptyState.jsx';
import { PersonNode } from './PersonNode.jsx';
import { ChartConnection } from './ChartConnection.jsx';
import { DEFAULT_THEME } from './theme.js';
import { layoutAncestors } from './layouts/ancestorLayout.js';
import { mirrorLayout } from './layouts/pathUtils.js';

const PADDING = 30;

export function AncestorChart({ tree, generations = 5, options, onPersonClick, theme = DEFAULT_THEME, compact = false, mirrored = false, page, overlays, onOverlaysChange, chartCanvasRef, colorForPerson, ...overlayProps }) {
  const { nodes, links } = useMemo(() => {
    const layout = layoutAncestors(tree, generations, theme, { ...options, compact });
    return mirrored ? mirrorLayout(layout, theme) : layout;
  }, [tree, generations, theme, options, compact, mirrored]);
  if (!tree) return <ChartEmptyState theme={theme} />;

  return (
    <ChartCanvas
      ref={chartCanvasRef}
      theme={theme}
      page={page}
      overlays={overlays}
      onOverlaysChange={onOverlaysChange}
      {...overlayProps}
    >
      <g transform={`translate(${PADDING},${PADDING})`}>
        {links.map((l, i) => {
          const midX = (l.from.x + l.toFather.x) / 2;
          return (
            <ChartConnection
              key={i}
              id={`ancestor-${l.id || i}`}
              paths={[
                `M ${l.from.x} ${l.from.y} H ${midX}`,
                `M ${midX} ${l.toFather.y} H ${l.toFather.x}`,
                `M ${midX} ${l.toMother.y} H ${l.toMother.x}`,
                `M ${midX} ${l.toFather.y} V ${l.toMother.y}`,
              ]}
              theme={theme}
            />
          );
        })}
        {nodes.map((n) => n.scale ? (
          <g key={n.id} transform={`translate(${n.x},${n.y}) scale(${n.scale})`}>
            <PersonNode x={0} y={0} person={n.person} placeholder={n.placeholder} theme={theme} onClick={onPersonClick} colorOverride={colorForPerson?.(n.person)} />
          </g>
        ) : (
          <PersonNode key={n.id} x={n.x} y={n.y} person={n.person} placeholder={n.placeholder} theme={theme} onClick={onPersonClick} colorOverride={colorForPerson?.(n.person)} />
        ))}
      </g>
    </ChartCanvas>
  );
}

export default AncestorChart;
