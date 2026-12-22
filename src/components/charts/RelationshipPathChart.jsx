/**
 * RelationshipPathChart — horizontal chain showing the BFS path between two persons,
 * with edge labels (parent / child / spouse).
 */
import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../lib/i18n.js';
import { ChartCanvas } from './ChartCanvas.jsx';
import { ChartEmptyState } from './ChartEmptyState.jsx';
import { PersonNode } from './PersonNode.jsx';
import { ChartConnection } from './ChartConnection.jsx';
import { DEFAULT_THEME } from './theme.js';

const PADDING = 30;
const STEP_GAP = 96;

export function RelationshipPathChart({ result, pathCount = 0, secondPicked, onPersonClick, theme = DEFAULT_THEME, page, overlays, onOverlaysChange, chartCanvasRef, colorForPerson, ...overlayProps }) {
  const { t, localization } = useTranslation();
  if (!secondPicked) {
    return <ChartEmptyState theme={theme}>{t('chartText.pickSecond')}</ChartEmptyState>;
  }
  if (!result || !result.steps || result.steps.length === 0) {
    return <ChartEmptyState theme={theme}>{t('chartText.noPath')}</ChartEmptyState>;
  }

  // Read from the first person to the second, in the direction of the language.
  const rtl = localization.direction === 'rtl';
  const stepWidth = theme.nodeWidth + STEP_GAP;
  const y = pathCount > 1 ? 64 : 40;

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
        <text x={0} y={20} fill={theme.text} fontSize={16} fontWeight={600} fontFamily={theme.fontFamily}>
          {result.label}
        </text>
        {pathCount > 1 && (
          <text x={0} y={40} fill={theme.textMuted} fontSize={12} fontFamily={theme.fontFamily}>
            {t('chartText.otherPaths', { count: pathCount, formatted: formatInteger(pathCount, localization) })}
          </text>
        )}
        {result.steps.map((step, i) => {
          const x = (rtl ? result.steps.length - 1 - i : i) * stepWidth;
          const gapX = rtl ? x + theme.nodeWidth : x - STEP_GAP;
          return (
            <g key={i}>
              <PersonNode x={x} y={y} person={step.person} theme={theme} onClick={onPersonClick} colorOverride={colorForPerson?.(step.person)} />
              {i > 0 && step.edgeFromPrev && (
                <g>
                  <ChartConnection
                    id={`relationship-${i}`}
                    d={rtl
                      ? `M ${gapX + STEP_GAP - 4} ${y + theme.nodeHeight / 2} H ${gapX + 4}`
                      : `M ${gapX + 4} ${y + theme.nodeHeight / 2} H ${gapX + STEP_GAP - 4}`}
                    theme={theme}
                    markerEnd="url(#rp-arrow)"
                  />
                  <text
                    x={gapX + STEP_GAP / 2}
                    y={y + theme.nodeHeight / 2 - 6}
                    fill={theme.textMuted}
                    fontSize={11}
                    fontFamily={theme.fontFamily}
                    textAnchor="middle"
                  >
                    {t(`chartText.edge.${step.edgeFromPrev}`)}
                  </text>
                  {step.evidence && (
                    <text
                      x={gapX + STEP_GAP / 2}
                      y={y + theme.nodeHeight / 2 + 16}
                      fill={evidenceColor(step.evidence.state, theme)}
                      fontSize={10}
                      fontFamily={theme.fontFamily}
                      textAnchor="middle"
                    >
                      {t(`chartText.evidence.${step.evidence.state}`)}
                    </text>
                  )}
                </g>
              )}
            </g>
          );
        })}
        <defs>
          <marker id="rp-arrow" viewBox="0 0 8 8" refX={6} refY={4} markerWidth={6} markerHeight={6} orient="auto">
            <path d="M 0 0 L 8 4 L 0 8 Z" fill={theme.connector} />
          </marker>
        </defs>
      </g>
    </ChartCanvas>
  );
}

function evidenceColor(state, theme) {
  if (state === 'Supported') return '#1f8a5b';
  if (state === 'Weak') return '#b7791f';
  return theme.textMuted;
}

export default RelationshipPathChart;
