/**
 * TreeChart — horizontal multi-generational view.
 * Ancestors extend to the LEFT of the proband; descendants extend to the RIGHT.
 * Distinct from Hourglass (which is vertical).
 */
import React, { useMemo } from 'react';
import { ChartCanvas } from './ChartCanvas.jsx';
import { ChartEmptyState } from './ChartEmptyState.jsx';
import { PersonNode } from './PersonNode.jsx';
import { ChartConnection } from './ChartConnection.jsx';
import { DEFAULT_THEME } from './theme.js';
import { layoutAncestorsUpward } from './layouts/ancestorUpwardLayout.js';
import { layoutDescendants } from './layouts/descendantLayout.js';
import { mirrorLayout, translateSvgPath } from './layouts/pathUtils.js';
import { layoutCompleteTree } from '../../lib/chartData/completeTreeBuilder.js';

const PADDING = 30;

export function TreeChart({ ancestorTree, descendantTree, completeTreeData, options, generations = 4, onPersonClick, theme = DEFAULT_THEME, page, overlays, onOverlaysChange, variant = 'horizontal', chartCanvasRef, colorForPerson, ...overlayProps }) {
  if (variant === 'symmetrical') {
    return (
      <SymmetricalTree
        ancestorTree={ancestorTree}
        descendantTree={descendantTree}
        generations={generations}
        onPersonClick={onPersonClick}
        theme={theme}
        page={page}
        overlays={overlays}
        onOverlaysChange={onOverlaysChange}
        chartCanvasRef={chartCanvasRef}
        colorForPerson={colorForPerson}
        {...overlayProps}
      />
    );
  }
  return (
    <CompleteTree
      completeTreeData={completeTreeData}
      options={options}
      onPersonClick={onPersonClick}
      theme={theme}
      page={page}
      overlays={overlays}
      onOverlaysChange={onOverlaysChange}
      chartCanvasRef={chartCanvasRef}
      colorForPerson={colorForPerson}
      {...overlayProps}
    />
  );
}

function CompleteTree({ completeTreeData, options, onPersonClick, theme, page, overlays, onOverlaysChange, chartCanvasRef, colorForPerson, ...overlayProps }) {
  const layout = useMemo(() => layoutCompleteTree(completeTreeData, theme, { alignment: options?.subtreeAlignment }), [completeTreeData, theme, options]);
  if (!completeTreeData) return <ChartEmptyState theme={theme} />;
  return (
    <ChartCanvas ref={chartCanvasRef} theme={theme} page={page} overlays={overlays} onOverlaysChange={onOverlaysChange} {...overlayProps}>
      <g transform={`translate(${PADDING},${PADDING})`}>
        {layout.edges.map((edge) => (
          <path key={edge.id} d={edge.d} fill="none" stroke={theme.connector} strokeWidth={edge.kind === 'partner' ? theme.connectorWidth * 1.4 : theme.connectorWidth} />
        ))}
        {layout.nodes.map((node) => (
          <PersonNode key={node.id} x={node.x} y={node.y} person={node.person} theme={theme} onClick={onPersonClick} colorOverride={colorForPerson?.(node.person)} />
        ))}
      </g>
    </ChartCanvas>
  );
}

function SymmetricalTree({ ancestorTree, descendantTree, generations, onPersonClick, theme, compact = false, mirrored = false, page, overlays, onOverlaysChange, chartCanvasRef, colorForPerson, ...overlayProps }) {
  const layout = useMemo(() => {
    const upper = layoutAncestorsUpward(ancestorTree, generations, theme, { compact });
    const descendants = layoutDescendants(descendantTree, theme);

    const rootNode = descendants.nodes[0];
    const rootId = rootNode?.id;
    const dx = rootNode ? (upper.probandX - theme.nodeWidth / 2) - rootNode.x : 0;
    const dy = rootNode ? upper.probandY - rootNode.y : upper.probandY;
    const lowerNodes = descendants.nodes
      .filter((n) => n.id !== rootId)
      .map((n) => ({ ...n, x: n.x + dx, y: n.y + dy }));
    const lowerLinks = descendants.links.map((l) => ({
      d: translateSvgPath(l.d, dx, dy),
    }));

    const whole = {
      nodes: [...upper.nodes, ...lowerNodes],
      links: [...upper.links, ...lowerLinks],
    };
    return mirrored ? mirrorLayout(whole, theme) : whole;
  }, [ancestorTree, descendantTree, generations, theme, compact, mirrored]);

  if (!ancestorTree) return <ChartEmptyState theme={theme} />;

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
        {layout.links.map((l, i) => (
          <ChartConnection key={i} id={`symmetrical-${i}`} d={l.d} theme={theme} />
        ))}
        {layout.nodes.map((n, i) => (
          <PersonNode
            key={n.id + '-' + i}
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

export default TreeChart;
