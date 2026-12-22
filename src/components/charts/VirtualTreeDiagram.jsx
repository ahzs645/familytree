/**
 * VirtualTreeDiagram — generic hierarchical diagram with configurable orientation
 * and spacing. Accepts either a descendant tree or an ancestor tree and converts
 * it to a flat hierarchy via the layout helpers.
 */
import React, { useMemo } from 'react';
import { ChartCanvas } from './ChartCanvas.jsx';
import { ChartEmptyState } from './ChartEmptyState.jsx';
import { PersonNode } from './PersonNode.jsx';
import { ChartConnection } from './ChartConnection.jsx';
import { DEFAULT_THEME } from './theme.js';
import {
  layoutVirtualTree,
  hierarchyFromDescendants,
  hierarchyFromAncestors,
} from './layouts/virtualTreeLayout.js';

const PADDING = 30;

export function VirtualTreeDiagram({ tree, source = 'descendant', onPersonClick, theme = DEFAULT_THEME, options = {}, page, overlays, onOverlaysChange, chartCanvasRef, colorForPerson, ...overlayProps }) {
  const hierarchy = useMemo(() => {
    if (!tree) return null;
    return source === 'ancestor' ? hierarchyFromAncestors(tree) : hierarchyFromDescendants(tree);
  }, [tree, source]);
  const { nodes, links } = useMemo(() => layoutVirtualTree(hierarchy, theme, options), [hierarchy, theme, options]);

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
        {links.map((l, i) => (
          <ChartConnection key={i} id={`virtual-${i}`} d={l.d} theme={theme} />
        ))}
        {nodes.map((n) => (
          <PersonNode
            key={n.id}
            x={n.x}
            y={n.y}
            person={n.person}
            placeholder={n.placeholder}
            theme={theme}
            onClick={onPersonClick}
            colorOverride={colorForPerson?.(n.person)}
          />
        ))}
      </g>
    </ChartCanvas>
  );
}

export default VirtualTreeDiagram;
