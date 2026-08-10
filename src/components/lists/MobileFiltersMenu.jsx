import React, { useEffect, useId, useRef, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { AnchoredPopover } from '../ui/AnchoredPopover.jsx';
import { Button } from '../ui/Button.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { cn } from '../../lib/utils.js';

/**
 * The stacked layout for the controls inside the menu.
 *
 * Every control these toolbars share — ScopeFilterSelect, GroupBySelect, the
 * sort <Select> — is a `<label>` that puts its caption *beside* the control.
 * That reads fine in a wide toolbar row and badly in a narrow column: each
 * caption is a different width, so each control started at a different x and
 * the column was visibly ragged (/places: "Smart filter", "Sort profile",
 * "Group by", each pushing its select somewhere else).
 *
 * Inside the menu the caption moves above its own control instead, so the
 * column has one left edge and every control is the same width. The rule is
 * deliberately a direct-child selector: a nested `<label>` (a checkbox row
 * inside a card, say) keeps its own layout.
 */
const FILTER_STACK_CLASS = cn(
  'grid grid-cols-1 gap-3',
  '[&>*]:min-w-0',
  '[&>label]:flex [&>label]:flex-col [&>label]:items-stretch [&>label]:gap-1',
);

/**
 * MobileFiltersMenu — a list route's filter controls behind a single button.
 *
 * A phone cannot hold a desktop list toolbar. Stacked vertically it ate a
 * third of the screen before the first row of data (/places 292px, /sources
 * 309px, /events 401px of chrome on an 844px-tall viewport) while /persons,
 * the one route that already folded its controls in here, spent 149px.
 * The search field keeps its row; everything else lives behind this button.
 *
 *   actions   buttons that belong with the controls but aren't controls
 *             (export, "new record"…), laid out as a wrapping row on top
 *   children  the controls themselves, stacked and left-aligned
 *
 * Behaviour: click outside closes, Escape closes and returns focus to the
 * trigger, opening moves focus into the panel.
 *
 * Popover-based controls do not belong in here — a ColumnChooser or report
 * workbench inside this panel is a popover inside a popover on a 390px
 * screen. Those routes leave them to desktop, as /persons does.
 */
export function MobileFiltersMenu({ label, actions = null, children, className }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = `mobile-filters-${useId()}`;
  const resolvedLabel = label || t('lists.filters', { defaultValue: 'Filters' });

  useEffect(() => {
    if (!open) return undefined;
    // The panel is portaled out of this subtree, so a press inside it also
    // reaches document — AnchoredPopover stops its own mousedown for exactly
    // this, which is why an inside press does not close the menu here.
    const onDocClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Focus follows the panel open. It is a dialog, and the panel is portaled to
  // the end of <body>, so leaving focus on the trigger meant a keyboard user
  // had to tab through the whole page to reach the controls they just opened.
  // Escape puts focus back on the trigger.
  useEffect(() => {
    if (open) panelRef.current?.focus();
  }, [open]);

  return (
    <div ref={rootRef} className={cn('shrink-0', className)}>
      <Button
        ref={buttonRef}
        variant="secondary"
        size="icon"
        className="h-10 w-10"
        onClick={() => setOpen((value) => !value)}
        aria-label={resolvedLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={resolvedLabel}
      >
        <SlidersHorizontal size={17} aria-hidden="true" />
      </Button>
      {open ? (
        <AnchoredPopover
          ref={panelRef}
          id={panelId}
          anchorRef={buttonRef}
          align="end"
          gap={8}
          maxHeight="80vh"
          role="dialog"
          aria-label={resolvedLabel}
          tabIndex={-1}
          className="w-[min(22rem,calc(100vw-1.5rem))] rounded-md border border-border bg-card p-3 text-card-foreground shadow-xl outline-none"
        >
          {actions ? <div className="mb-3 flex flex-wrap items-center gap-2">{actions}</div> : null}
          <div className={FILTER_STACK_CLASS}>{children}</div>
        </AnchoredPopover>
      ) : null}
    </div>
  );
}

export default MobileFiltersMenu;
