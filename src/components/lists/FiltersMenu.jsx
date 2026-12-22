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
 * FiltersMenu — a list route's filter, sort and grouping controls behind one
 * button, at every width.
 *
 * Laid out in the page, they cost a phone a third of its screen and pushed the
 * first row of /persons 364px down a 900px desktop window, for controls most
 * visits never touch. The search field keeps its place; the rest lives here.
 *
 *   actions      buttons that belong with the controls but aren't controls
 *                (export, "new record"…), laid out as a wrapping row on top
 *   children     the controls themselves, stacked and left-aligned
 *   showLabel    name the button (desktop toolbars); icon-only otherwise
 *   activeCount  how many controls differ from their default. Shown on the
 *                button, because a hidden filter that is still on looks like
 *                missing data.
 *
 *   onReset      clears the filters; offered while any are on
 *
 * Behaviour: click outside closes, Escape closes and returns focus to the
 * trigger, opening moves focus into the panel.
 *
 * Popover-based controls do not belong in here — a ColumnChooser or report
 * workbench inside this panel is a popover inside a popover.
 */
export function FiltersMenu({ label, actions = null, children, className, showLabel = false, activeCount = 0, onReset = null }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = `list-filters-${useId()}`;
  const resolvedLabel = label || t('lists.filters', { defaultValue: 'Filters' });
  const accessibleLabel = activeCount
    ? t('lists.filtersActive', { label: resolvedLabel, count: activeCount })
    : resolvedLabel;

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
        size={showLabel ? 'sm' : 'icon'}
        className={cn('relative', showLabel ? 'h-10 fine:h-8' : 'h-10 w-10', activeCount > 0 && 'bg-selected text-interactive')}
        onClick={() => setOpen((value) => !value)}
        aria-label={accessibleLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={resolvedLabel}
      >
        <SlidersHorizontal size={showLabel ? 15 : 17} aria-hidden="true" />
        {showLabel ? resolvedLabel : null}
        {activeCount > 0 ? (
          <span
            aria-hidden="true"
            className={cn(
              'inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-2xs font-semibold text-primary-foreground',
              !showLabel && 'absolute -end-1 -top-1',
            )}
          >
            {activeCount}
          </span>
        ) : null}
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
          className="w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-xl outline-none"
        >
          {actions ? <div className="mb-3 flex flex-wrap items-center gap-2">{actions}</div> : null}
          <div className={FILTER_STACK_CLASS}>{children}</div>
          {onReset && activeCount > 0 ? (
            <Button className="mt-3 h-10 w-full" onClick={onReset}>{t('lists.clearFilters')}</Button>
          ) : null}
        </AnchoredPopover>
      ) : null}
    </div>
  );
}

export default FiltersMenu;
