import { useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useEditorMode } from '../editors/useEditorMode.js';

/** Any of these in the query opens the form: `?new=1`, `?edit=<section>`, `?addRelative=<kind>`… */
const EDIT_PARAMS = ['new', 'edit', 'section', 'addRelative', 'linkFailed'];

/**
 * A record page that reads as a profile and turns into its edit form.
 *
 *   path      the page's own path, without a query
 *   onSaved   called after the form closes, to load the record again
 *
 * Returns the editor mode, and the ref through which the form registers how
 * to save (`finishRef.current = async () => boolean`).
 */
export function useProfilePage({ id, path, locked, onSaved }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const finishRef = useRef(null);
  const wantsEdit = EDIT_PARAMS.some((name) => searchParams.has(name));
  const mode = useEditorMode({
    recordId: id, isNew: wantsEdit, disabled: locked, onFinish: () => finishRef.current?.(),
  });
  const { editing } = mode;
  const latest = useRef(null);
  latest.current = { mode, onSaved };

  // "Add a note" on the profile changes the query, not the record.
  useEffect(() => {
    if (wantsEdit) latest.current.mode.beginEditing();
  }, [searchParams, wantsEdit]);

  // Once the form closes, drop the query so a reload shows the profile.
  const wasEditing = useRef(editing);
  useEffect(() => {
    if (wasEditing.current && !editing) {
      latest.current.onSaved();
      if (wantsEdit) navigate(path, { replace: true });
    }
    wasEditing.current = editing;
  }, [editing, navigate, path, wantsEdit]);

  return { mode, finishRef };
}
