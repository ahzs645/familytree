import React from 'react';
import { Link } from 'react-router-dom';
import { Button, buttonClasses } from './Button.jsx';
import { cn } from '../../lib/utils.js';

/**
 * EmptyState — what a page puts in its main region when that region has
 * nothing to show.
 *
 * The pages that needed this were not empty by accident: /duplicates has not
 * scanned yet, /todos has no ToDos, /bookmarks has nothing starred. Each of
 * them said so in one line of muted grey text floating near the top of an
 * otherwise blank 1440x900 desktop — no heading, no explanation of what the
 * page is for, and nothing to click. The page that most needs to explain
 * itself was the page that explained itself least.
 *
 * So this is deliberately more than a caption: an icon for visual weight, a
 * heading, one sentence of body copy that says what the feature is for, and
 * the action that ends the empty state. Centred in its container rather than
 * pinned near the top, which is what made the old copy read as debris left
 * over from a failed load.
 *
 * Sibling to {@link NoDataYet}, which is a different case — "no tree is loaded
 * at all", shown by tree/charts/books before any import. Keep them separate:
 * "you have no ToDos" and "this browser has no family tree" want different
 * words and different actions.
 *
 * Props:
 *   icon             — a lucide-react component (not an element); decorative
 *   title            — heading; one complete translated string
 *   description      — body copy; one complete translated string
 *   action           — primary action, `{ label, onClick | to, disabled, icon }`
 *                      or a ready-made element
 *   secondaryAction  — same shape, rendered next to the primary
 *   children         — optional controls between copy and actions (e.g. the
 *                      entity picker /duplicates scans with)
 *
 * `title` and `description` are whole strings on purpose, never a sentence
 * assembled from sibling nodes. NoDataYet documents why: its predecessor built
 * one line out of three nodes ("No family data found." + a link + " first."),
 * which renders in source order, so under `dir="rtl"` the sentence came out
 * back-to-front. Passing complete strings — with `{placeholders}` where a
 * value has to appear mid-sentence — lets each line reorder as a unit. The
 * `dir="auto"` on each text node is the other half of that: an Arabic string
 * inside an LTR shell still resolves to RTL from its own first strong
 * character.
 */

function ActionButton({ action, variant }) {
  if (!action) return null;
  if (React.isValidElement(action)) return action;
  const { label, to, onClick, icon: Icon, ...rest } = action;
  if (!label) return null;
  const content = (
    <>
      {Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : null}
      <span dir="auto">{label}</span>
    </>
  );
  // A router link that has to look like a button is exactly what
  // buttonClasses() is exported for — no hand-rolled button styling here.
  if (to) {
    return <Link to={to} className={buttonClasses({ variant, size: 'md' })} {...rest}>{content}</Link>;
  }
  return <Button variant={variant} size="md" onClick={onClick} {...rest}>{content}</Button>;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  secondaryAction,
  children,
  className,
  ...props
}) {
  return (
    <div
      // min-h-full + centring, not a fixed top margin: the container this
      // lands in is a flex-1 scroll region on every route that uses it, so the
      // block sits in the middle of whatever height it is given and still
      // scrolls rather than clipping when a 390px phone runs out of room.
      className={cn('flex min-h-full w-full items-center justify-center px-6 py-12', className)}
      {...props}
    >
      <div className="flex w-full max-w-md flex-col items-center text-center">
        {Icon ? (
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Icon className="h-6 w-6" aria-hidden="true" />
          </span>
        ) : null}
        <h2 dir="auto" className="text-base font-semibold text-foreground">{title}</h2>
        {description ? (
          <p dir="auto" className="mt-2 text-sm text-muted-foreground">{description}</p>
        ) : null}
        {children ? <div className="mt-5 flex w-full flex-col items-center gap-2">{children}</div> : null}
        {action || secondaryAction ? (
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <ActionButton action={action} variant="primary" />
            <ActionButton action={secondaryAction} variant="secondary" />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default EmptyState;
