import React, { useEffect, useRef, useState } from 'react';
import { Check, Ellipsis } from 'lucide-react';
import { AnchoredPopover } from '../ui/AnchoredPopover.jsx';
import { Button } from '../ui/Button.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { cn } from '../../lib/utils.js';

/**
 * The "…" button of a list page: everything the page can do that is not worth
 * a button of its own.
 *
 *   sections  [{ key, label?, items: [{ key, label, icon, onSelect, checked,
 *             disabled, destructive } | falsy] }]. Empty sections are skipped,
 *             so callers can write `condition && item`.
 *   triggerRef  optional; lets a caller anchor a follow-up panel to the button
 *
 * Unlike ToolbarOverflow this is a real menu: it closes on an outside press,
 * on Escape and after a choice, and arrow keys move through it.
 */
export function OverflowMenu({ label, sections = [], triggerRef, className, children = null }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ownRef = useRef(null);
  const buttonRef = triggerRef || ownRef;
  const menuRef = useRef(null);
  const resolvedLabel = label || t('lists.more');

  const groups = sections
    .filter(Boolean)
    .map((section) => ({ ...section, items: (section.items || []).filter(Boolean) }))
    .filter((section) => section.items.length > 0);

  useEffect(() => {
    if (!open) return undefined;
    menuRef.current?.querySelector('[role^="menuitem"]')?.focus();
    const onDocClick = (event) => {
      if (!buttonRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open, buttonRef]);

  const onKeyDown = (event) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    const items = [...(menuRef.current?.querySelectorAll('[role^="menuitem"]:not(:disabled)') || [])];
    const index = items.indexOf(document.activeElement);
    let next = null;
    if (event.key === 'ArrowDown') next = items[(index + 1) % items.length];
    else if (event.key === 'ArrowUp') next = items[(index - 1 + items.length) % items.length];
    else if (event.key === 'Home') next = items[0];
    else if (event.key === 'End') next = items[items.length - 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  if (!groups.length && !children) return null;

  return (
    <div className={cn('relative shrink-0', className)}>
      <Button
        ref={buttonRef}
        size="icon"
        className="h-10 w-10 fine:h-8 fine:w-8"
        onClick={() => setOpen((value) => !value)}
        aria-label={resolvedLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        title={resolvedLabel}
      >
        <Ellipsis size={18} aria-hidden="true" />
      </Button>
      {open ? (
        <AnchoredPopover
          ref={menuRef}
          anchorRef={buttonRef}
          align="end"
          gap={6}
          maxHeight="80vh"
          role="menu"
          aria-label={resolvedLabel}
          onKeyDown={onKeyDown}
          className="w-max min-w-52 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
        >
          {groups.map((section, index) => (
            <div key={section.key || index} role="group" aria-label={section.label} className={index > 0 ? 'mt-1.5 border-t border-border pt-1.5' : undefined}>
              {section.label ? <div className="px-2.5 pb-1 pt-1.5 text-xs text-muted-foreground">{section.label}</div> : null}
              {section.items.map((item) => {
                const Icon = item.icon;
                const checkable = item.checked !== undefined;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role={checkable ? 'menuitemcheckbox' : 'menuitem'}
                    aria-checked={checkable ? Boolean(item.checked) : undefined}
                    disabled={item.disabled}
                    onClick={() => {
                      setOpen(false);
                      buttonRef.current?.focus();
                      item.onSelect?.();
                    }}
                    className={cn(
                      'flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-sm max-md:min-h-11 hover:bg-accent disabled:opacity-50',
                      item.destructive && 'text-destructive-text',
                    )}
                  >
                    {Icon ? <Icon size={16} aria-hidden="true" className={cn('shrink-0', !item.destructive && 'text-muted-foreground')} /> : null}
                    <span className="min-w-0 flex-1">{item.label}</span>
                    {item.checked ? <Check size={16} aria-hidden="true" className="shrink-0 text-interactive" /> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </AnchoredPopover>
      ) : null}
      {children}
    </div>
  );
}

export default OverflowMenu;
