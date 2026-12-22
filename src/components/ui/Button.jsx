import React from 'react';
import { cn } from '../../lib/utils.js';

/**
 * Button — the app's canonical button. Every action button should be one of
 * these variants; do not hand-roll button styles with inline `style` objects
 * or ad-hoc class strings.
 *
 * Variants:
 *   primary            solid brand action (Save, Scan, Create)
 *   secondary          filled neutral (default; most toolbar/editor actions)
 *   outline            bordered, transparent background
 *   ghost              borderless, transparent; for icon/toolbar buttons
 *   destructive        solid red (confirm-delete actions)
 *   destructiveOutline red text, no fill (initiate-delete actions)
 *
 * Sizes: sm (dense lists/toolbars, default) · md (forms, dialogs) · icon
 * (square, for icon-only buttons — pass aria-label).
 *
 * `buttonClasses()` is exported for elements that must look like a button but
 * aren't one (e.g. <label> for file inputs, router <Link>).
 */
// Buttons are filled, not outlined: outlines are kept for the things you type
// or tick into, so a toolbar does not read as a row of empty boxes. `outline`
// remains for the few places a button sits on a fill of its own colour, and
// uses `border-input` (3:1) because there the edge is what identifies it.
const VARIANTS = {
  primary: 'bg-primary text-primary-foreground border border-transparent hover:bg-primary/90',
  secondary: 'bg-secondary text-secondary-foreground border border-transparent hover:bg-accent',
  outline: 'bg-transparent text-foreground border border-input hover:bg-accent',
  ghost: 'bg-transparent text-foreground border border-transparent hover:bg-accent',
  destructive: 'bg-destructive text-destructive-foreground border border-transparent hover:bg-destructive/90',
  destructiveOutline: 'bg-transparent text-destructive-text border border-transparent hover:bg-destructive/10',
};

/**
 * Two rungs, and every other control in the app sits on one of them:
 *
 *   32px  compact — `sm`, `icon`, and the list toolbars (listToolbarClasses.js)
 *   40px  standard — `md`, the Select trigger, PersonPicker, and the height a
 *                    touch target needs (see the `pointer: coarse` block in
 *                    index.css)
 *
 * The heights are explicit rather than implied by padding. Derived from
 * padding, `sm` landed on 30px and `md` on 38px — so a Button next to a Select
 * was 2px short of it, and a Button next to a list-toolbar button was 2px short
 * of that. An audit of the chrome on all 90 routes found twelve distinct
 * control heights on desktop, and most of the near-misses traced back here.
 */
const SIZES = {
  sm: 'h-8 px-2.5 text-xs rounded-md',
  md: 'h-10 px-3 text-sm rounded-md',
  icon: 'h-8 w-8 p-0 rounded-md',
};

export function buttonClasses({ variant = 'secondary', size = 'sm', className } = {}) {
  return cn(
    'inline-flex items-center justify-center gap-1.5 font-medium select-none whitespace-nowrap',
    'cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
    VARIANTS[variant] || VARIANTS.secondary,
    SIZES[size] || SIZES.sm,
    className,
  );
}

export const Button = React.forwardRef(function Button(
  { variant = 'secondary', size = 'sm', type = 'button', className, ...props },
  ref,
) {
  return <button ref={ref} type={type} className={buttonClasses({ variant, size, className })} {...props} />;
});

export default Button;
