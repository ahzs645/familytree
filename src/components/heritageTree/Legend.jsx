/**
 * Canvas key. Chrome, so it uses the app's card surface and type scale; the
 * line swatches read the same variables the connectors are drawn with, so the
 * key always matches whichever canvas theme is active.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import { originColor, originLabel } from './constants.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';

export default function Legend({ nodes, onMeasure }) {
  const { t } = useTranslation();
  const cardRef = useRef(null);
  // On a phone the open key covers the people it explains.
  const [open, setOpen] = useState(() => !window.matchMedia?.('(max-width: 767px)').matches);

  // The card floats over the canvas, so the view has to know how much of the
  // bottom-start corner it owns — otherwise the fitted tree is laid underneath
  // it and a person card ends up behind the key.
  useEffect(() => {
    const card = cardRef.current;
    if (!card || !onMeasure) return undefined;
    const report = () => {
      const rect = card.getBoundingClientRect();
      onMeasure({ width: Math.round(rect.width), height: Math.round(rect.height) });
    };
    report();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(report);
    observer.observe(card);
    return () => observer.disconnect();
  }, [onMeasure, open]);

  // Find all unique origins present in the current dataset
  const presentOrigins = new Set();
  nodes?.forEach((node) => {
    if (node.origin) presentOrigins.add(node.origin);
  });

  const uniqueOrigins = Array.from(presentOrigins).sort();

  if (!open) {
    return (
      <button
        ref={cardRef}
        type="button"
        aria-expanded={false}
        aria-label={t('heritageTree.legend.title')}
        title={t('heritageTree.legend.title')}
        onClick={() => setOpen(true)}
        className="absolute bottom-3 start-3 z-30 grid h-11 w-11 place-items-center rounded-xl bg-popover text-popover-foreground shadow-md"
      >
        <Info className="h-5 w-5" aria-hidden="true" />
      </button>
    );
  }

  return (
    // max-h: a dataset with two dozen origins would otherwise grow a key
    // taller than the canvas it annotates.
    <div
      ref={cardRef}
      className="legend absolute bottom-3 start-3 z-30 max-h-[45%] max-w-[calc(100%-13rem)] overflow-auto rounded-xl bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
    >
      <button
        type="button"
        aria-expanded
        onClick={() => setOpen(false)}
        className="-mx-3 -mt-2 flex min-h-11 w-[calc(100%+1.5rem)] items-center justify-between gap-2 px-3 text-start font-semibold md:min-h-8"
      >
        {t('heritageTree.legend.title')}
        <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
      </button>
      <div className="flex items-center gap-2 py-0.5">
        <div className="legend-line descent" />
        <span className="text-muted-foreground">{t('heritageTree.legend.descent')}</span>
      </div>
      <div className="flex items-center gap-2 py-0.5">
        <div className="legend-line marriage" />
        <span className="text-muted-foreground">{t('heritageTree.legend.marriage')}</span>
      </div>

      {uniqueOrigins.length > 0 && (
        <>
          <div className="mt-2 border-t border-border pt-2 text-2xs font-semibold text-muted-foreground">
            {t('heritageTree.legend.origins')}
          </div>
          <div className="mt-1 flex flex-col gap-1">
            {uniqueOrigins.map((origin) => (
              <span key={origin} className="origin-tag w-28 text-center" style={{ marginTop: 0, background: originColor(origin) }}>
                {originLabel(t, origin)}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
