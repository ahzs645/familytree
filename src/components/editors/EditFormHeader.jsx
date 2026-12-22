import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { confirmUnsavedChanges } from '../../lib/editorState.js';
import { useModal } from '../../contexts/ModalContext.jsx';
import { Button } from '../ui/Button.jsx';

/** What is being edited, whether it is saved, Cancel and Save. */
export function EditFormHeader({ title, status, dirty, mode }) {
  const { t } = useTranslation();
  const modal = useModal();
  const onCancel = async () => {
    if (await confirmUnsavedChanges(dirty, modal)) mode.cancelEditing();
  };
  return (
    <header className="flex items-center gap-2 px-4 py-2.5 md:px-6">
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-base font-semibold"><bdi>{title}</bdi></h2>
        <p className="truncate text-xs text-muted-foreground" aria-live="polite">
          {status || (dirty ? t('editor.unsavedChanges') : t('editor.allChangesSaved'))}
        </p>
      </div>
      <Button size="md" onClick={onCancel} className="max-md:min-h-11">{t('common.cancel')}</Button>
      <Button variant="primary" size="md" disabled={mode.finishing} onClick={mode.finishEditing} title={t('editor.mode.shortcut')} className="max-md:min-h-11">
        {mode.finishing ? t('common.saving') : t('common.save')}
      </Button>
    </header>
  );
}
