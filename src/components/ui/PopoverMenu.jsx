import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Ellipsis } from 'lucide-react';
import { cn } from '../../lib/utils.js';
import { AnchoredPopover } from './AnchoredPopover.jsx';
import { Button } from './Button.jsx';

/**
 * PopoverMenu — a button that opens a small panel of actions or controls.
 *
 * The panel is portaled, so a canvas or a scrolling toolbar cannot clip it. It
 * closes on Escape (focus returns to the button), on a press outside, and when
 * a child calls the `close` it is handed.
 *
 *   trigger   what the button shows; omit for the "…" overflow button
 *   label     accessible name of the button and of the panel
 *   chevron   draw a down arrow after `trigger`
 */
export function PopoverMenu({
  label,
  trigger,
  chevron = false,
  active = false,
  align = 'end',
  size = 'sm',
  variant = 'secondary',
  className,
  panelClassName,
  children,
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const panelId = `menu-${useId()}`;
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.focus();
    const onPress = (event) => {
      if (!buttonRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    // `pointerdown` as well as `mousedown`: canvases capture the pointer and
    // never let the mouse event through. AnchoredPopover stops only the mouse
    // event, so an inside pointer press is excluded here.
    const onPointer = (event) => {
      if (panelRef.current?.contains(event.target)) return;
      onPress(event);
    };
    document.addEventListener('mousedown', onPress);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onPress);
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <>
      <Button
        ref={buttonRef}
        variant={variant}
        size={trigger ? size : 'icon'}
        className={cn('max-md:h-10', !trigger && 'max-md:w-10', active && 'bg-selected text-interactive', className)}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={trigger ? undefined : label}
        onClick={() => setOpen((value) => !value)}
      >
        {trigger || <Ellipsis size={18} aria-hidden="true" />}
        {chevron ? <ChevronDown size={14} aria-hidden="true" className="shrink-0 text-muted-foreground" /> : null}
      </Button>
      {open ? (
        <AnchoredPopover
          ref={panelRef}
          id={panelId}
          anchorRef={buttonRef}
          align={align}
          gap={6}
          maxHeight="75vh"
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          className={cn(
            'w-max min-w-48 max-w-[min(20rem,calc(100vw-1rem))] rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl outline-none',
            panelClassName,
          )}
        >
          {typeof children === 'function' ? children({ close }) : children}
        </AnchoredPopover>
      ) : null}
    </>
  );
}

/** One action in the panel. `checked` turns it into an on/off row. */
export function PopoverItem({ icon: Icon, checked, destructive = false, className, children, ...props }) {
  const isCheck = typeof checked === 'boolean';
  return (
    <button
      type="button"
      aria-pressed={isCheck ? checked : undefined}
      className={cn(
        'flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-sm hover:bg-accent disabled:opacity-50 max-md:min-h-11',
        destructive && 'text-destructive-text',
        className,
      )}
      {...props}
    >
      {Icon ? <Icon size={16} aria-hidden="true" className={cn('shrink-0', !destructive && 'text-muted-foreground')} /> : null}
      <span className="min-w-0 flex-1">{children}</span>
      {isCheck ? <Check size={16} aria-hidden="true" className={cn('shrink-0 text-interactive', !checked && 'invisible')} /> : null}
    </button>
  );
}

export function PopoverHeading({ children }) {
  return <div className="px-2.5 pb-1 pt-2 text-xs text-muted-foreground">{children}</div>;
}

export function PopoverDivider() {
  return <div role="separator" className="mx-1 my-1 h-px bg-border" />;
}

export default PopoverMenu;
