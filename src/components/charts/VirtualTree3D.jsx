/**
 * The virtual tree: the family in space, to walk around in. The tree itself is
 * src/lib/tree3d/virtual; this gives it a canvas and shows its buttons.
 */
import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { COLORINGS, SYMBOLS, createBlur, createVirtualTree } from '../../lib/tree3d/virtual/index.js';
import { Button } from '../ui/Button.jsx';
import { CanvasControlButton, CanvasControls } from '../ui/CanvasControls.jsx';
import { Select } from '../ui/Select.jsx';
import { generationName } from '../interactive/threeDTree/canvasLabels.js';
import { loadImage, measureText, mountTree, paint } from '../interactive/threeDTree/webHost.js';

export const SYMBOL_MODES = SYMBOLS;
export const COLOR_MODES = COLORINGS;
const TOUCH = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
/** Sharp at the point looked at, softer before and behind it. Phones start without it: it costs battery. */
export const DOF_DEFAULTS = Object.freeze({ enabled: !TOUCH, focus: 720, aperture: 0.00003, maxblur: 0.004 });

const VIEWS = ['iso', 'top', 'front', 'left', 'right'];
const NOBODY = [];

export function VirtualTree3D({
  virtualTreeData,
  symbolMode = 'photo',
  colorMode = 'gender',
  relationshipPathIds = NOBODY,
  photosById,
  dof = DOF_DEFAULTS,
  layoutOptions,
  showGenerationBands = false,
  onPick,
  onFlatView,
}) {
  const { t, localization } = useTranslation();
  const { theme } = useTheme();
  const containerRef = useRef(null);
  const treeRef = useRef(null);
  /** The people the tree was last given. */
  const givenRef = useRef(null);
  const [graphics, setGraphics] = useState('ready');
  const [view, setView] = useState('iso');
  const [zoomPercent, setZoomPercent] = useState(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const hasPeople = Boolean(virtualTreeData?.nodes?.length);

  // One tree for as long as the chart is open; the effect below fills it.
  useEffect(() => {
    const container = containerRef.current;
    if (!hasPeople || !container) return undefined;
    const mount = mountTree(container, (renderer) => createVirtualTree({
      renderer,
      paint,
      measureText,
      loadImage,
      createBlur,
      setCursor: (cursor) => { container.style.cursor = cursor; },
      on: {
        select: (id) => { if (id) onPickRef.current?.(id); },
        camera: ({ zoomPercent: percent }) => setZoomPercent(percent),
      },
    }), setGraphics);
    if (!mount) return undefined;
    treeRef.current = mount.tree;
    return () => {
      mount.unmount();
      treeRef.current = null;
      givenRef.current = null;
    };
  }, [hasPeople]);

  const { orientation, hSpacing, vSpacing } = { ...virtualTreeData?.config, ...layoutOptions };
  const path = relationshipPathIds || NOBODY;
  useEffect(() => {
    const tree = treeRef.current;
    if (!tree || !virtualTreeData) return;
    const changed = givenRef.current !== virtualTreeData;
    givenRef.current = virtualTreeData;
    const nodes = photosById?.size
      ? virtualTreeData.nodes.map((node) => ({ ...node, photo: photosById.get(node.id) || node.photo }))
      : virtualTreeData.nodes;
    tree.update({
      ...(changed ? { nodes, connections: virtualTreeData.connections } : null),
      options: {
        symbol: symbolMode, coloring: colorMode, dark: theme === 'dark', rtl: localization.direction === 'rtl', showBands: showGenerationBands,
        orientation, hSpacing, vSpacing, dof, path, title: ({ generation }) => generationName(generation),
      },
    });
  }, [virtualTreeData, hasPeople, symbolMode, colorMode, photosById, orientation, hSpacing, vSpacing, showGenerationBands, dof, path, theme, localization]);

  if (!hasPeople) return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">{t('charts.loading')}</div>;

  const lookFrom = (name) => {
    setView(name);
    treeRef.current?.lookFrom(name);
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-background">
      <div ref={containerRef} className="h-full w-full select-none" role="application" aria-label={t('chartText.virtualCanvas')} tabIndex={0} />
      {graphics === 'ready' ? (
        <>
          <div className="absolute start-3 top-3 w-36">
            <Select value={view} onChange={lookFrom} ariaLabel={t('chartText.view3d')} options={VIEWS.map((value) => ({ value, label: t(`chartText.viewFrom.${value}`) }))} />
          </div>
          <CanvasControls
            onZoomIn={() => treeRef.current?.zoomBy(1.25)}
            onZoomOut={() => treeRef.current?.zoomBy(0.8)}
            onFit={() => treeRef.current?.fit()}
            zoomPercent={zoomPercent}
          >
            <CanvasControlButton icon={RotateCcw} label={t('chartText.turnLeft')} onClick={() => treeRef.current?.turnBy(-30)} />
            <CanvasControlButton icon={RotateCw} label={t('chartText.turnRight')} onClick={() => treeRef.current?.turnBy(30)} />
          </CanvasControls>
        </>
      ) : (
        <div role="alert" className="absolute inset-0 grid place-items-center bg-background p-6">
          <div className="flex max-w-sm flex-col items-center gap-4 text-center">
            <p className="text-sm text-muted-foreground">{t(graphics === 'lost' ? 'chartText.graphicsLost' : 'chartText.graphicsMissing')}</p>
            {onFlatView ? <Button className="max-md:h-11" onClick={onFlatView}>{t('interactiveTree.openFlatTree')}</Button> : null}
          </div>
        </div>
      )}
    </div>
  );
}

export default VirtualTree3D;
