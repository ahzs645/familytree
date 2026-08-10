/**
 * Labeled field used by every editor. Accepts any child input-like element.
 *
 * Pass `value` to opt the field into the read-mode em-dash: read mode strips
 * an input's chrome (see `.record-editor-read` in index.css), so an empty one
 * renders as a caption above a blank line and a record with a few filled
 * fields reads as mostly whitespace. With `value` supplied, an empty field
 * shows a muted "—" in the control's place instead.
 */
import React from 'react';
import { useEditorReadMode } from './EditorMode.jsx';

/** Shared by FieldRow and the person-editor Field so both read the same. */
export function EmptyFieldValue() {
  return <span className="text-sm text-muted-foreground">—</span>;
}

export function isBlankFieldValue(value) {
  return value == null || String(value).trim() === '';
}

export function FieldRow({ label, children, hint, value }) {
  const readMode = useEditorReadMode();
  const showDash = readMode && value !== undefined && isBlankFieldValue(value);
  return (
    <label className="block mb-3.5">
      <span className="block text-muted-foreground text-xs font-semibold uppercase tracking-wide mb-1">
        {label}
      </span>
      {showDash ? <EmptyFieldValue /> : children}
      {hint && <span className="block text-muted-foreground text-xs mt-1">{hint}</span>}
    </label>
  );
}

export default FieldRow;
