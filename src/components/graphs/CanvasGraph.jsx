/**
 * A data graph on the chart canvas, in the colours of the chart's theme. Title,
 * subtitle and note are part of the drawing, so they are printed and exported
 * with it.
 */
import React, { useMemo } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { graphThemeOnCanvas } from '../../lib/graphs/theme.js';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { useGraphArtwork } from './graphKit.js';
import { GraphMarks } from './GraphMarks.jsx';

export function CanvasGraph({ kit, graph, canvasTheme, width, height, shape, textSize, onOpen }) {
  const { t, localization } = useTranslation();
  const isMobile = useIsMobile();
  const theme = useMemo(() => graphThemeOnCanvas(canvasTheme), [canvasTheme]);
  const artwork = useGraphArtwork(kit, graph, { theme, localization, width, height, shape, textSize, rowHeight: isMobile ? 40 : 32, heading: true, transparent: true });
  if (!artwork) return null;
  return (
    <g transform="translate(20,20)">
      <GraphMarks graph={graph} artwork={artwork} theme={theme} shape={shape} onOpen={onOpen} openLabel={t('graphs.showList')} />
    </g>
  );
}
