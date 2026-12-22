/** The family graph as rows of cards, one coloured band for each generation. */
import React, { useMemo } from 'react';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { generationLabel, labelDetailRows, personLabel } from './threeDTree/canvasLabels.js';
import { bandColor } from './threeDTree/generationBands.js';
import { makePalette } from './threeDTree/palette.js';
import { colorsForNode } from './threeDTree/personColors.js';
import { TreeCanvas } from './TreeCanvas.jsx';
import { cardBounds, familyLines } from './treeLines.js';
import { useTreeLayout } from './useTreeLayout.js';

const CARD_W = 158;
const CARD_H = 60;
const DETAIL_H = 14;
/** The layout spaces figures; cards are wider than figures. */
const SPREAD = 1.34;
const BAND_TOP = 28;
const BAND_BOTTOM = 14;
const BAND_GAP = 46;
const BAND_SIDE = 28;

const BACKGROUNDS = {
  gray: ['#e8e8ec'],
  blue: ['#dbe6f4'],
  whiteSpotlight: ['#dddde4', '#ffffff'],
  lightBlueSpotlight: ['#bdd2ea', '#f4f9ff'],
  lightOrangeSpotlight: ['#eed2b1', '#fff8f0'],
};

/** A chosen background, deepened on a dark theme unless it is the person's own colour. */
export function flatBackground(style, customColor, dark) {
  const spotlight = (edge, middle) => `radial-gradient(ellipse 120% 90% at 50% 34%, ${middle} 0%, ${edge} 90%)`;
  if (style === 'customColor') return customColor;
  if (style === 'customGradient') return `linear-gradient(180deg, color-mix(in srgb, ${customColor}, white 45%) 0%, ${customColor} 100%)`;
  if (style === 'customSpotlight') return spotlight(customColor, `color-mix(in srgb, ${customColor}, white 60%)`);
  const [edge, middle] = (BACKGROUNDS[style] || []).map((color) => (
    dark ? `color-mix(in srgb, ${color} 14%, hsl(var(--background)))` : color
  ));
  if (!edge) return undefined;
  return middle ? spotlight(edge, middle) : edge;
}

export function FlatInteractiveTreeView({ familyGraph, activeId, selectedId, options, actions, menu, covered }) {
  const { theme } = useTheme();
  const { localization } = useTranslation();
  const dark = theme === 'dark';
  const palette = useMemo(() => makePalette(dark), [dark]);
  const layout = useTreeLayout({ familyGraph, activeId, options, flat: true });

  const showBands = options.generationBandStyle !== 'none';
  const { cards, lines, bands, bounds } = useMemo(() => {
    const height = CARD_H + Math.max(0, labelDetailRows({ ...options, displayNotesIcon: false, displayMediaIcon: false }) - 1) * DETAIL_H;
    const row = BAND_TOP + height + BAND_BOTTOM;
    const pitch = row + BAND_GAP * (options.parentsChildrenSpacing || 1);
    const generations = [...new Set(layout.nodes.map((node) => node.generation))].sort((a, b) => a - b);
    const top = new Map(generations.map((generation, index) => [generation, index * pitch]));
    const placed = layout.nodes.map((node) => ({
      id: node.id,
      person: node.person,
      node,
      x: node.x * SPREAD - CARD_W / 2,
      y: top.get(node.generation) + BAND_TOP,
      width: CARD_W,
      height,
      tint: colorsForNode(node, palette, options.personColoringMode, options).base,
      details: personLabel(node, options).details,
    }));
    const all = cardBounds(placed);
    const rows = layout.bands.map((band) => {
      const inside = placed.filter((card) => card.node.generation === band.generation);
      const own = options.generationBandsFullWidth !== false ? all : cardBounds(inside);
      return { band, y: top.get(band.generation), height: row, minX: own.minX - BAND_SIDE, maxX: own.maxX + BAND_SIDE };
    });
    return {
      cards: placed,
      lines: familyLines(familyGraph?.families, new Map(placed.map((card) => [card.id, card]))),
      bands: rows,
      bounds: { minX: all.minX - BAND_SIDE, maxX: all.maxX + BAND_SIDE, minY: 0, maxY: generations.length * pitch - (pitch - row) || row },
    };
    // The language is a dependency because the details are translated here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, options, palette, familyGraph, localization]);

  return (
    <TreeCanvas
      cards={cards}
      lines={lines}
      bounds={bounds}
      lineWidth={1.5 * options.connectionThickness}
      style={{ background: flatBackground(options.flatBackgroundStyle, options.flatBackgroundCustomColor, dark) }}
      labels={bands.map(({ band, y, minX, maxX }) => ({
        key: band.generation,
        minX,
        maxX,
        y: y + 6,
        text: generationLabel(band, options),
        background: showBands ? bandColor(band, palette, options) : undefined,
        color: palette.bandText,
      }))}
      under={showBands ? bands.map(({ band, y, height, minX, maxX }) => (
        <rect
          key={band.generation}
          x={minX}
          y={y}
          width={maxX - minX}
          height={height}
          rx={16}
          fill={bandColor(band, palette, options)}
          opacity={Math.min(1, options.generationBandOpacity / 0.62)}
        />
      )) : null}
      activeId={activeId}
      selectedId={selectedId}
      actions={actions}
      menu={menu}
      covered={covered}
      showAvatar={options.personImageStyle !== 'none'}
    />
  );
}

export default FlatInteractiveTreeView;
