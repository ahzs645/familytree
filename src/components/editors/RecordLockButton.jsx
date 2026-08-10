/**
 * Lock / unlock toggle for a record's editor toolbar.
 *
 * The label used to be the record's *state* — "Locked" / "Unlocked" — sitting
 * on a button, where a bare state word is unreadable: "Unlocked" could equally
 * be reporting that the record is open or offering to open it. Buttons are
 * named for what they do, so the label is now the action ("Lock Record" /
 * "Unlock Record") and the current state is carried by the padlock icon, the
 * amber tint, and the tooltip — none of which can be mistaken for a command.
 */
import React from 'react';
import { Lock, LockOpen } from 'lucide-react';
import { Button } from '../ui/Button.jsx';
import { isRecordLocked } from '../../lib/recordLock.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';

export function RecordLockButton({ record, saving = false, onToggle }) {
  const { t } = useTranslation();
  if (!record) return null;
  const locked = isRecordLocked(record);
  const StateIcon = locked ? Lock : LockOpen;
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={onToggle}
      disabled={saving}
      className={locked ? 'bg-amber-500/10 text-warning-text' : undefined}
      title={locked
        ? t('editor.lock.lockedHint', { defaultValue: 'Record is locked. Unlock it before editing.' })
        : t('editor.lock.unlockedHint', { defaultValue: 'Lock this record to prevent accidental edits.' })}
    >
      <StateIcon size={14} aria-hidden="true" className="shrink-0" />
      {locked
        ? t('editor.lock.unlockAction', { defaultValue: 'Unlock Record' })
        : t('editor.lock.lockAction', { defaultValue: 'Lock Record' })}
    </Button>
  );
}

export default RecordLockButton;
