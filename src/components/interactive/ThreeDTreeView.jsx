import React, { forwardRef, useCallback, useImperativeHandle, useMemo } from 'react';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { CanvasControls } from '../ui/CanvasControls.jsx';
import { makePalette } from './threeDTree/palette.js';
import { PersonContextMenu, PersonHoverCard } from './threeDTree/overlays.jsx';
import { useThreeTreeScene } from './threeDTree/useThreeTreeScene.js';
import { useTreeLayout } from './useTreeLayout.js';

/** The 3D stage. `ref.snapshot()` saves what is on screen as a picture. */
export const ThreeDTreeView = forwardRef(function ThreeDTreeView({
  familyGraph,
  activeId,
  selectedId,
  options,
  actions,
  covered = 0,
  expandedIds,
  onToggleExpand,
}, ref) {
  const { theme } = useTheme();
  const { t, localization } = useTranslation();
  const dark = options.appearanceMode === 'app' && theme === 'dark';
  // The language is a dependency because the labels are painted, not rendered.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const palette = useMemo(() => makePalette(dark, options.lightingMode), [dark, options.lightingMode, localization]);
  const layout = useTreeLayout({ familyGraph, activeId, options });

  const { actionsRef, containerRef, contextMenu, hoverCard, setContextMenu, zoomPercent } = useThreeTreeScene({
    activeId,
    dark,
    layout,
    onPick: actions.focus,
    onSelect: actions.select,
    onToggleExpand,
    expandedIds,
    palette,
    rtl: localization.direction === 'rtl',
    selectedId,
    covered,
    viewerOptions: options,
  });

  const closeMenu = useCallback(() => setContextMenu(null), [setContextMenu]);
  useImperativeHandle(ref, () => ({
    snapshot: () => actionsRef.current?.snapshot?.(`${t('nav.tree')}.png`),
  }), [actionsRef, t]);

  return (
    <div className="relative h-full min-h-0 w-full overflow-hidden bg-background">
      <div ref={containerRef} className="h-full w-full" role="application" aria-label={t('interactiveTree.canvasLabel')} tabIndex={0} />
      <CanvasControls
        onZoomIn={() => actionsRef.current.zoom(0.8)}
        onZoomOut={() => actionsRef.current.zoom(1.25)}
        onFit={() => actionsRef.current.fit()}
        zoomPercent={zoomPercent}
      />
      {hoverCard && !contextMenu ? <PersonHoverCard person={hoverCard.person} x={hoverCard.x} y={hoverCard.y} /> : null}
      {contextMenu ? (
        <PersonContextMenu
          node={contextMenu.node}
          person={contextMenu.person}
          x={contextMenu.x}
          y={contextMenu.y}
          actions={actions}
          onClose={closeMenu}
        />
      ) : null}
    </div>
  );
});

export default ThreeDTreeView;
