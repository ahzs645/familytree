import React from 'react';
import { Maximize, Minus, Plus } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../lib/i18n.js';
import { cn } from '../../lib/utils.js';

const BUTTON = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-foreground hover:bg-accent disabled:opacity-40 max-md:h-11 max-md:w-11';

/** One square button of the cluster, for an extra action beside the zoom. */
export function CanvasControlButton({ icon: Icon, label, className, ...props }) {
  return (
    <button type="button" aria-label={label} title={label} className={cn(BUTTON, className)} {...props}>
      <Icon size={17} aria-hidden="true" />
    </button>
  );
}

/**
 * CanvasControls — the one zoom cluster every canvas shares (tree views,
 * charts, maps). It sits in the bottom inline-end corner of the nearest
 * positioned ancestor, so it never meets a toolbar above the canvas.
 *
 *   zoomPercent  shown between the buttons where there is room; omit on maps
 *   onFit        "fit to screen"; omit to leave the button out
 *   children     extra <CanvasControlButton>s, drawn after the zoom buttons
 */
export function CanvasControls({ onZoomIn, onZoomOut, onFit, fitLabel, zoomPercent, children, className }) {
  const { t, localization } = useTranslation();
  const label = fitLabel || t('interactiveTree.sizeToFit');
  return (
    <div
      role="group"
      aria-label={t('interactiveTree.zoom')}
      data-canvas-controls=""
      className={cn(
        'absolute bottom-3 end-3 z-20 flex items-center gap-0.5 rounded-xl bg-popover p-1 text-popover-foreground shadow-md print:hidden',
        className,
      )}
    >
      <CanvasControlButton icon={Minus} label={t('interactiveTree.zoomOut')} onClick={onZoomOut} />
      {Number.isFinite(zoomPercent) ? (
        <span className="hidden min-w-11 text-center text-xs tabular-nums text-muted-foreground md:block">
          {t('canvas.percent', { value: formatInteger(Math.round(zoomPercent), localization) })}
        </span>
      ) : null}
      <CanvasControlButton icon={Plus} label={t('interactiveTree.zoomIn')} onClick={onZoomIn} />
      {onFit ? <CanvasControlButton icon={Maximize} label={label} onClick={onFit} /> : null}
      {children}
    </div>
  );
}

export default CanvasControls;
