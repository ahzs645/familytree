import React, { useId, useRef, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { formatInteger } from '../lib/i18n.js';
import { MIN_PASSWORD_LENGTH } from '../lib/lockedFile.js';
import { PasswordField } from './PasswordField.jsx';
import { Switch } from './ui/Switch.jsx';

/**
 * "Lock with a password" for a download.
 *
 *   const lock = useFileLock();
 *   …render {lock.field}
 *   if (lock.check()) await downloadBackup({ password: lock.password });
 *
 * `password` is empty while the switch is off. `check()` is false, and says
 * why, while the switch is on and the password is too short.
 */
export function useFileLock() {
  const { t, localization } = useTranslation();
  const [on, setOn] = useState(false);
  const [typed, setTyped] = useState('');
  const [tooShort, setTooShort] = useState(false);
  const inputRef = useRef(null);
  const id = useId();
  // Browsers only offer encryption on https and localhost.
  const available = Boolean(globalThis.crypto?.subtle);
  const minimum = { count: MIN_PASSWORD_LENGTH, formatted: formatInteger(MIN_PASSWORD_LENGTH, localization) };

  const check = () => {
    const ok = !on || typed.length >= MIN_PASSWORD_LENGTH;
    setTooShort(!ok);
    if (!ok) inputRef.current?.focus();
    return ok;
  };

  const field = available ? (
    <div className="mt-4">
      <Switch
        label={t('lockedFile.lock')}
        checked={on}
        onChange={(next) => { setOn(next); setTooShort(false); }}
        className="border-0 bg-secondary"
      />
      {on ? (
        <div className="mt-3">
          <PasswordField
            ref={inputRef}
            label={t('lockedFile.passwordMinimum', minimum)}
            value={typed}
            onChange={(value) => { setTyped(value); setTooShort(false); }}
            error={tooShort ? t('lockedFile.tooShort', minimum) : ''}
            errorId={`${id}-error`}
            autoComplete="new-password"
          />
          <p className="mt-2 text-sm text-muted-foreground">{t('lockedFile.lockHint')}</p>
        </div>
      ) : null}
    </div>
  ) : null;

  return { field, check, password: on ? typed : '' };
}

export default useFileLock;
