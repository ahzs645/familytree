/**
 * Read-side helpers for ChangeLogEntry + ChangeLogSubEntry records.
 *
 * Handles two field-name conventions:
 *  - Legacy MFT format: objectEntityName, objectUniqueID, objectNameKeyValuesForFormatString,
 *    earliestChangeDate / latestChangeDate / changeDate (numeric ms),
 *    sub-entries linked via `superEntry`.
 *  - Records written by our editor (saveWithChangeLog): targetType, target,
 *    summary, timestamp (ISO string), sub-entries linked via `changeLogEntry`.
 */
import { getAppDataClient } from './data/AppDataClient.js';
import { refToRecordName } from './recordRef.js';
import { fieldName as fieldText, recordTypeName } from './recordText.js';

function timestampOf(entry) {
  const f = entry.fields || {};
  return (
    f.changeDate?.value ||
    f.latestChangeDate?.value ||
    f.earliestChangeDate?.value ||
    f.timestamp?.value ||
    f.mft_changeDate?.value ||
    entry.modified?.timestamp ||
    entry.created?.timestamp ||
    0
  );
}

export function entityTypeOf(entry) {
  return entry.fields?.objectEntityName?.value || entry.fields?.targetType?.value || '';
}

export function targetLabelOf(entry) {
  const f = entry.fields || {};
  return f.objectNameKeyValuesForFormatString?.value || f.summary?.value || '';
}

export function targetIdOf(entry) {
  const f = entry.fields || {};
  return f.objectUniqueID?.value || refToRecordName(f.target?.value) || '';
}

export function changeKindOf(entry) {
  const f = entry.fields || {};
  if (f.changeType?.value !== undefined) {
    const t = f.changeType.value;
    if (typeof t === 'number') return ['Change', 'Add', 'Delete', 'ResolvedConflict'][t] || 'Change';
    return t;
  }
  return '';
}

export function authorOf(entry) {
  return entry.fields?.author?.value || entry.fields?.userName?.value || '';
}

/** Newest first. `limit` is for callers that show a page of them; the total is `length` without it. */
export async function listChangeLogEntries({ entityType, limit = Infinity } = {}) {
  const db = getAppDataClient().records;
  const { records } = await db.query('ChangeLogEntry', { limit: 100000 });
  const filtered = entityType ? records.filter((r) => entityTypeOf(r) === entityType) : [...records];
  filtered.sort((a, b) => numericTimestamp(timestampOf(b)) - numericTimestamp(timestampOf(a)));
  return Number.isFinite(limit) ? filtered.slice(0, limit) : filtered;
}

/**
 * Records the entries are about, by the id each entry uses for them.
 *
 * Entries written here name a recordName. Imported ones carry
 * MacFamilyTree's own UUID, which the importer keeps in `uniqueID` and which
 * no recordName ever matches; looked up as one, every imported change read as
 * a UUID with "this record no longer exists".
 */
export async function loadChangeLogTargets(entries) {
  const db = getAppDataClient().records;
  const targets = new Map();
  const ids = new Set(entries.map(targetIdOf).filter(Boolean));
  if (ids.size === 0) return targets;
  for (const record of await db.getMany([...ids])) targets.set(record.recordName, record);
  if (targets.size === ids.size) return targets;
  const types = new Set(entries.map(entityTypeOf).filter(Boolean));
  for (const type of types) {
    const { records } = await db.query(type, { limit: 100000 });
    for (const record of records) {
      const uuid = record.fields?.uniqueID?.value;
      if (uuid && ids.has(uuid)) targets.set(uuid, record);
    }
  }
  return targets;
}

function numericTimestamp(v) {
  if (v == null) return 0;
  if (typeof v === 'number') return v;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : 0;
}

export async function getSubEntriesForEntry(entryRecordName) {
  const db = getAppDataClient().records;
  // Legacy uses `superEntry`, our writer uses `changeLogEntry`. Try both.
  const [legacy, modern] = await Promise.all([
    db.query('ChangeLogSubEntry', { referenceField: 'superEntry', referenceValue: entryRecordName, limit: 500 }),
    db.query('ChangeLogSubEntry', { referenceField: 'changeLogEntry', referenceValue: entryRecordName, limit: 500 }),
  ]);
  return [...legacy.records, ...modern.records];
}

/**
 * Pull the field name + before/after pair out of a sub-entry that may follow
 * either the legacy MFT shape (changeKey + changeKeyValuesForFormatString
 * packed as "old#####new") or our writer's shape (oldValue / newValue).
 */
function subEntrySummary(sub) {
  const f = sub.fields || {};
  const split = f.changeKeyValuesForFormatString?.value;
  const fieldName = propertyKey(f.changeKey?.value || f.changedKeyInChangeObject?.value || f.fieldName?.value);
  let oldValue = f.oldValue?.value ?? '';
  let newValue = f.newValue?.value ?? '';
  if (split && typeof split === 'string' && split.includes('#####')) {
    const parts = split.split('#####');
    oldValue = parts[0] || '';
    newValue = parts[1] || '';
  } else if (split && !oldValue && !newValue) {
    newValue = split;
  }
  return { fieldName, oldValue, newValue };
}

/**
 * Convert a sub-entry's changeType (numeric in legacy, string in our writer)
 * into a canonical kind.
 */
function subEntryKind(sub) {
  const v = sub.fields?.changeType?.value;
  if (typeof v === 'number') return ['Change', 'Add', 'Delete', 'ResolvedConflict'][v] || 'Change';
  return v || 'Change';
}

/**
 * One-line description of a sub-entry in the reader's language, e.g.
 *   "Last name: Oak → Elm" · "Birth added" · "Person deleted"
 */
export function subEntryDescription(sub, fallbackEntityName, t) {
  const kind = subEntryKind(sub);
  const f = sub.fields || {};
  const { fieldName, oldValue, newValue } = subEntrySummary(sub);
  const key = f.changeKey?.value || '';
  // Whole-record entries: "_Person_ChangeLog_Added", "Fact '%@' added", or no key at all.
  const isRecordLevel = !fieldName || /%@/.test(key) || /_ChangeLogKey$|_ChangeLog_(Added|Deleted)$/.test(key) || / (added|deleted|removed)$/.test(key);
  const type = recordTypeName(t, f.changeObjectEntityName?.value || fallbackEntityName);
  const name = isRecordLevel
    ? [type, readableName(oldValue || newValue)].filter(Boolean).join(' ')
    : fieldText(t, fieldName);

  if (kind === 'Add') {
    return !isRecordLevel && newValue
      ? t('changeLogPage.addedValue', { field: name, value: newValue })
      : t('changeLogPage.added', { name });
  }
  if (kind === 'Delete') {
    return !isRecordLevel && oldValue
      ? t('changeLogPage.deletedValue', { field: name, value: oldValue })
      : t('changeLogPage.deleted', { name });
  }
  if (kind === 'ResolvedConflict') return t('changeLogPage.conflictResolved', { field: name });
  if (isRecordLevel) return t('changeLogPage.changed', { name });
  if (!oldValue && newValue) return t('changeLogPage.setValue', { field: name, value: newValue });
  if (oldValue && !newValue) return t('changeLogPage.clearedValue', { field: name, value: oldValue });
  if (!oldValue && !newValue) return t('changeLogPage.changed', { name });
  return t('changeLogPage.changedValue', { field: name, from: oldValue, to: newValue });
}

/** Imported placeholders and ids are not names. */
function readableName(value) {
  const text = String(value || '').trim();
  return /^_|%@|^[0-9A-F]{8}-/i.test(text) ? '' : text;
}

/** "_Person_ChangeLogPropertyKey_FirstName" and "firstName" are one field. */
function propertyKey(raw) {
  const key = String(raw || '').replace(/^_?[A-Za-z]+_ChangeLogPropertyKey_/, '');
  return key.charAt(0).toLowerCase() + key.slice(1);
}

export function timestampMillis(entry) {
  return numericTimestamp(timestampOf(entry));
}
