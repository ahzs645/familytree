import React, { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { WrongPasswordError } from '../lib/lockedFile.js';
import { Button } from './ui/Button.jsx';
import { Sheet } from './ui/Sheet.jsx';
import { PasswordField } from './PasswordField.jsx';

/**
 * Asked when a file being imported is locked. Stays open until the password
 * fits or the person cancels.
 *
 *   unlock(password)  resolves to the file inside, or rejects
 *   onUnlocked(file) / onCancel()
 */
export function UnlockFileSheet({ fileName, unlock, onUnlocked, onCancel }) {
  const { t } = useTranslation();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const canceled = useRef(false);
  const inputRef = useRef(null);
  const id = useId();

  const cancel = () => {
    canceled.current = true;
    onCancel();
  };
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape') cancelRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError('');
    try {
      const file = await unlock(password);
      if (!canceled.current) onUnlocked(file);
    } catch (failure) {
      if (canceled.current) return;
      setError(failure instanceof WrongPasswordError
        ? t('lockedFile.wrongPassword')
        : t('import.failed', { message: failure?.message || String(failure) }));
      setBusy(false);
      inputRef.current?.select();
    }
  };

  return (
    <Sheet
      title={t('lockedFile.openTitle')}
      subtitle={<bdi className="block truncate">{fileName}</bdi>}
      ariaLabel={t('lockedFile.openTitle')}
      align="center"
      maxWidth="max-w-md"
      scroll="card"
      maxHeight="max-h-[calc(100dvh-2rem)]"
      footer={(
        <>
          <Button size="md" onClick={cancel}>{t('common.cancel')}</Button>
          <Button size="md" variant="primary" type="submit" form={`${id}-form`} disabled={!password || busy}>
            {t(busy ? 'lockedFile.opening' : 'common.open')}
          </Button>
        </>
      )}
    >
      <form id={`${id}-form`} onSubmit={submit} className="space-y-3">
        <p className="text-sm text-muted-foreground">{t('lockedFile.openBody')}</p>
        <PasswordField
          ref={inputRef}
          label={t('lockedFile.password')}
          value={password}
          onChange={(value) => { setPassword(value); setError(''); }}
          error={error}
          errorId={`${id}-error`}
          autoComplete="off"
        />
      </form>
    </Sheet>
  );
}

export default UnlockFileSheet;
