import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { onFileWaiting } from '../lib/openedFiles.js';

/**
 * A file opened from the desktop is imported by the ImportDropZone on screen.
 * Where there is none, this goes to the page that always has one; the file
 * waits in lib/openedFiles.js until that box is there to take it.
 */
export function OpenedFileHandler() {
  const navigate = useNavigate();
  useEffect(() => onFileWaiting(() => navigate('/export')), [navigate]);
  return null;
}

export default OpenedFileHandler;
