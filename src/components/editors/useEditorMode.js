import { useCallback, useEffect, useRef, useState } from 'react';
import { isEditModeShortcut, readAlwaysEditPreference } from '../../lib/editorMode.js';

/**
 * Whether a record is open for editing: the profile ↔ form switch, its
 * keyboard shortcut, and the "always edit" setting. A form marks its fields
 * with `data-editor-form`, so an invalid one stops Save.
 */

export function useEditorMode({ recordId, isNew = false, onFinish, disabled = false }) {
  const [editing, setEditing] = useState(() => isNew || readAlwaysEditPreference());
  const [finishing, setFinishing] = useState(false);
  const nextRecordIsNew = useRef(false);
  const previousRecordId = useRef(recordId);

  useEffect(() => {
    if (recordId === previousRecordId.current) return;
    previousRecordId.current = recordId;
    setEditing(isNew || nextRecordIsNew.current || readAlwaysEditPreference());
    nextRecordIsNew.current = false;
  }, [isNew, recordId]);

  useEffect(() => {
    if (disabled) setEditing(false);
  }, [disabled]);

  const finishEditing = useCallback(async () => {
    if (disabled || finishing) return false;
    const invalidControl = document.querySelector('[data-editor-form] :invalid');
    if (invalidControl) {
      invalidControl.reportValidity?.();
      invalidControl.focus?.();
      return false;
    }
    setFinishing(true);
    try {
      const result = await onFinish?.();
      if (result === false) return false;
      setEditing(false);
      return true;
    } finally {
      setFinishing(false);
    }
  }, [disabled, finishing, onFinish]);

  const toggleEditing = useCallback(() => {
    if (editing) return finishEditing();
    if (!disabled) setEditing(true);
    return Promise.resolve(true);
  }, [disabled, editing, finishEditing]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (!isEditModeShortcut(event)) return;
      event.preventDefault();
      void toggleEditing();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [toggleEditing]);

  return {
    editing,
    finishing,
    beginEditing: () => !disabled && setEditing(true),
    /** Leave edit mode without saving; the caller asks first if needed. */
    cancelEditing: () => setEditing(false),
    markNextRecordNew: () => { nextRecordIsNew.current = true; },
    finishEditing,
    toggleEditing,
  };
}
