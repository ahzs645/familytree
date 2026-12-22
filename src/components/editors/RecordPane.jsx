/**
 * The record side of a list-and-record page whose fields are always editable:
 * labels, groups, lineages, templates… Its name, whether it is saved, Save, and
 * a "…" menu for the rest; then cards of fields.
 */
import React, { useId, useState } from 'react';
import { Link } from 'react-router';
import { Lock, LockOpen, Trash2 } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../lib/i18n.js';
import { isRecordLocked } from '../../lib/recordLock.js';
import { cn } from '../../lib/utils.js';
import { ListRowText } from '../lists/ListHeader.jsx';
import { Button } from '../ui/Button.jsx';
import { PopoverItem, PopoverMenu } from '../ui/PopoverMenu.jsx';

/**
 *   status      a message to show for now ("Saved"); otherwise says whether
 *               there are unsaved changes when `dirty` is given
 *   record, onToggleLock   offers locking; a locked record cannot be saved or
 *               deleted, and Unlock takes the place of Save
 *   menuItems   [{ label, icon, onClick, disabled }] ahead of lock and delete
 */
export function RecordPane({
  title, leading = null, meta = null, status, dirty, saving = false,
  onSave, saveLabel, canSave = true, record = null, onToggleLock = null, onDelete = null, menuItems = [], children,
}) {
  const { t } = useTranslation();
  const locked = Boolean(record) && isRecordLocked(record);
  const line = status || (locked ? t('recordPane.locked') : dirty == null ? meta : t(dirty ? 'editor.unsavedChanges' : 'editor.allChangesSaved'));
  const items = [
    ...menuItems,
    onToggleLock && !locked ? { label: t('recordPane.lock'), icon: Lock, onClick: onToggleLock } : null,
    onDelete ? { label: t('common.delete'), icon: Trash2, onClick: onDelete, disabled: locked, destructive: true } : null,
  ].filter(Boolean);
  return (
    <div className="max-w-3xl px-4 pb-8 md:px-6 md:pt-2">
      <header className="sticky top-0 z-10 mb-1 flex items-center gap-2 bg-background py-2">
        {leading}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold"><bdi>{title}</bdi></h2>
          {line ? <p className="truncate text-xs text-muted-foreground" aria-live="polite">{line}</p> : null}
        </div>
        {locked && onToggleLock ? (
          <Button size="md" onClick={onToggleLock} disabled={saving} className="max-md:min-h-11">
            <LockOpen size={16} aria-hidden="true" />{t('recordPane.unlock')}
          </Button>
        ) : onSave ? (
          <Button variant="primary" size="md" onClick={onSave} disabled={saving || !canSave || dirty === false} title={t('editor.saveShortcut')} className="max-md:min-h-11">
            {saving ? t('common.saving') : saveLabel || t('common.save')}
          </Button>
        ) : null}
        {items.length ? (
          <PopoverMenu label={t('lists.more')} size="md">
            {({ close }) => items.map(({ label, onClick, ...item }) => (
              <PopoverItem key={label} {...item} onClick={() => { close(); onClick(); }}>{label}</PopoverItem>
            ))}
          </PopoverMenu>
        ) : null}
      </header>
      <div className="flex flex-col gap-4">{children}</div>
    </div>
  );
}

export function PaneCard({ title, hint, children, className }) {
  return (
    <section className={cn('rounded-xl bg-card p-4', className)}>
      {title ? <h3 className="text-base font-semibold">{title}</h3> : null}
      {hint ? <p className="mt-1 max-w-prose text-sm text-muted-foreground">{hint}</p> : null}
      <div className={cn('flex flex-col gap-4', title && 'mt-3')}>{children}</div>
    </section>
  );
}

export function PaneGrid({ children }) {
  return <div className="grid grid-cols-1 gap-4 wide:grid-cols-2">{children}</div>;
}

/** A caption above one control. The control gets the id, so the caption names it. */
export function PaneField({ label, hint, children, className }) {
  const id = useId();
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className="mb-1 block text-xs text-muted-foreground">{label}</label>
      {React.cloneElement(children, { id })}
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** A Switch as one line of a card, without a box of its own. */
export const paneSwitchClass = 'border-0 bg-transparent px-0 hover:bg-transparent';

/** A colour to pick. Its value is shown by the swatch, not as a code. */
export function ColorInput({ id, value, onChange, disabled, ariaLabel }) {
  return (
    <input
      id={id}
      type="color"
      value={value}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(event) => onChange(event.target.value)}
      className="h-10 w-16 cursor-pointer rounded-md border border-input bg-card p-1"
    />
  );
}

/** Rows inside a card: people in a group, records with a label. */
export function PaneRow({ to, title, meta, actions = null }) {
  const text = <ListRowText title={title} meta={meta} />;
  return (
    <li className="flex min-h-11 items-center gap-2">
      {to
        ? <Link to={to} className="-mx-2 min-w-0 flex-1 rounded-md px-2 py-1.5 hover:bg-accent">{text}</Link>
        : <div className="min-w-0 flex-1 py-1.5">{text}</div>}
      {actions}
    </li>
  );
}

const ROWS_SHOWN = 30;

/** Long lists start short; the rest is one press away. */
export function PaneRows({ items, renderItem, empty }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const shown = all ? items : items.slice(0, ROWS_SHOWN);
  return (
    <div>
      <ul className="-my-1.5 flex flex-col">{shown.map(renderItem)}</ul>
      {shown.length < items.length ? (
        <Button size="md" className="mt-3" onClick={() => setAll(true)}>{t('recordPane.showAll', { count: items.length, total: formatInteger(items.length) })}</Button>
      ) : null}
    </div>
  );
}

export default RecordPane;
