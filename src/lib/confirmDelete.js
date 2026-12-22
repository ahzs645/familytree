import { confirmsDeletes } from './appPreferences.js';

/**
 * Ask before deleting one record, unless Settings > General turns that off.
 * Bulk deletes, whole trees and unsaved edits always ask: call modal.confirm.
 */
export function confirmDelete(modal, message, options = {}) {
  if (!confirmsDeletes()) return Promise.resolve(true);
  return modal.confirm(message, { ...options, destructive: true });
}
