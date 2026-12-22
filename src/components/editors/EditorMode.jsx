import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button.jsx';
import { Switch } from '../ui/Switch.jsx';
import { ToolbarOverflow } from '../ui/ToolbarOverflow.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import {
  isEditModeShortcut,
  readAlwaysEditPreference,
  writeAlwaysEditPreference,
} from '../../lib/editorMode.js';

export function useEditorMode({ recordId, isNew = false, onFinish, disabled = false }) {
  const [alwaysEdit, setAlwaysEditState] = useState(readAlwaysEditPreference);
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

  const setAlwaysEdit = useCallback((value) => {
    setAlwaysEditState(value);
    writeAlwaysEditPreference(value);
    if (value && !disabled) setEditing(true);
  }, [disabled]);

  const finishEditing = useCallback(async () => {
    if (disabled || finishing) return false;
    const invalidControl = document.querySelector('[data-editor-mode="edit"] :invalid');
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
    alwaysEdit,
    setAlwaysEdit,
    beginEditing: () => !disabled && setEditing(true),
    /** Leave edit mode without saving; the caller asks first if needed. */
    cancelEditing: () => setEditing(false),
    markNextRecordNew: () => { nextRecordIsNew.current = true; },
    finishEditing,
    toggleEditing,
  };
}

/**
 * "Always open editors in Edit mode" as a standalone control.
 *
 * This is an application preference — it is stored globally under its own
 * localStorage key (EDITOR_ALWAYS_EDIT_KEY in lib/editorMode.js) and changes
 * the behaviour of every editor, not the record on screen. Its home is
 * Settings ▸ General, beside the related `autoSaveEditors` switch. It does not
 * need to move into `prefs.general` to get there — the panel can read and
 * write the existing key directly:
 *
 *   <Switch
 *     label={t('editor.mode.alwaysEdit')}
 *     checked={alwaysEdit}
 *     onChange={(value) => { setAlwaysEdit(value); writeAlwaysEditPreference(value); }}
 *   />
 *
 * Until that lands, {@link EditorModeControls} keeps it reachable from an
 * overflow menu rather than from a checkbox competing with Edit. Exported so
 * whoever wires the Settings row can reuse this control as-is when they have a
 * `mode` object, and delete the overflow here.
 */
export function AlwaysEditPreferenceSwitch({ mode, disabled = false, className }) {
  const { t } = useTranslation();
  return (
    <Switch
      className={className}
      label={t('editor.mode.alwaysEdit')}
      checked={!!mode.alwaysEdit}
      disabled={disabled}
      onChange={(value) => mode.setAlwaysEdit(value)}
    />
  );
}

/**
 * Per-record editor toolbar: Edit / Finish, and nothing that outranks it.
 *
 * The always-edit preference used to sit inline as a checkbox immediately
 * before the Edit button, so a global setting shared the toolbar's most
 * valuable spot with the record's primary action. It is a preference, so it is
 * demoted to the overflow — see {@link AlwaysEditPreferenceSwitch} for where it
 * really belongs.
 */
export function EditorModeControls({ mode, locked = false }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {mode.editing ? (
        <Button
          variant="primary"
          size="md"
          disabled={locked || mode.finishing}
          onClick={mode.finishEditing}
          title={t('editor.mode.shortcut')}
        >
          {mode.finishing ? t('common.saving') : t('editor.mode.finish')}
        </Button>
      ) : (
        <Button
          variant="primary"
          size="md"
          disabled={locked}
          onClick={mode.beginEditing}
          title={t('editor.mode.shortcut')}
        >
          {t('editor.mode.edit')}
        </Button>
      )}
      <ToolbarOverflow label={t('editor.mode.preferences', { defaultValue: 'Editor preferences' })}>
        <AlwaysEditPreferenceSwitch mode={mode} disabled={locked} />
      </ToolbarOverflow>
    </div>
  );
}

/**
 * True while the surrounding editor is in read mode.
 *
 * Read mode is enforced with CSS (`.record-editor-read` in index.css strips
 * form chrome and hides buttons), which is why a field with no value renders
 * as a label above blank space and an "add" row renders as a lone select value
 * with its submit button hidden. Components that need to render differently —
 * rather than merely look different — read this.
 */
const EditorReadModeContext = createContext(false);

export function useEditorReadMode() {
  return useContext(EditorReadModeContext);
}

export function EditorModeBoundary({ editing, children, className = '' }) {
  return (
    <EditorReadModeContext.Provider value={!editing}>
      <fieldset
        disabled={!editing}
        data-editor-mode={editing ? 'edit' : 'read'}
        className={`min-w-0 border-0 p-0 ${editing ? '' : 'record-editor-read'} ${className}`}
      >
        {children}
      </fieldset>
    </EditorReadModeContext.Provider>
  );
}
