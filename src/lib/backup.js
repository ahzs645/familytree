/**
 * Full-database backup and restore. Reads every record out of IndexedDB, and
 * the work kept beside them (books, saved reports, the research journal…),
 * into a single JSON document; restore replaces all of it with the document's
 * contents.
 */
import { getAppDataClient } from './data/index.js';
import { getStoredDatasetSchemaVersion } from './datasetMigration.js';
import { generateId } from './ids.js';
import { saveFile } from './saveFile.js';
import { portableTreeMeta } from './treeMeta.js';

export async function exportBackup() {
  const client = getAppDataClient();
  const summary = await client.records.summary();
  const assets = await client.assets.listAll();
  const datasetSchemaVersion = await getStoredDatasetSchemaVersion();
  const records = {};
  for (const type of Object.keys(summary?.types || {})) {
    const { records: list } = await client.records.query(type, { limit: 1000000 });
    for (const r of list) records[r.recordName] = r;
  }
  return {
    format: 'cloudtreeweb-backup',
    version: 2,
    datasetSchemaVersion,
    exportedAt: new Date().toISOString(),
    counts: summary?.types || {},
    assetCount: assets.length,
    records,
    assets,
    treeMeta: portableTreeMeta(await client.meta.all()),
  };
}

/**
 * Filename stem for an export: tree name, whoever made it, and a timestamp
 * down to the second.
 *
 * Everything used to be `cloudtreeweb-<date>`, so two relatives returning
 * reviewed copies of the same tree on the same day handed back files with
 * identical names — one silently overwriting the other in a downloads folder.
 */
export function exportFileBaseName({ treeName = '', authorName = '', now = new Date(), fallback = 'cloudtreeweb' } = {}) {
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-') + '-' + [
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  const parts = [treeName, authorName]
    .map((part) => sanitizeFileNamePart(part))
    .filter(Boolean);
  if (!parts.length) parts.push(fallback);
  return `${parts.join('-')}-${stamp}`;
}

// Chromium ignores a download filename containing any non-ASCII character and
// saves the file as "download" instead — so an Arabic tree name produced the
// very filename collision this is meant to prevent. Transliterate instead of
// dropping, so the name stays recognisable.
const ARABIC_TRANSLITERATION = {
  'ء': '', 'آ': 'a', 'أ': 'a', 'ؤ': 'w', 'إ': 'i', 'ئ': 'y', 'ا': 'a', 'ب': 'b',
  'ة': 'h', 'ت': 't', 'ث': 'th', 'ج': 'j', 'ح': 'h', 'خ': 'kh', 'د': 'd',
  'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd',
  'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k',
  'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ى': 'a', 'ي': 'y',
  'ٱ': 'a', '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5',
  '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  // Latin letters NFKD leaves alone because they are not accented forms.
  'ß': 'ss', 'æ': 'ae', 'Æ': 'AE', 'œ': 'oe', 'Œ': 'OE', 'ø': 'o', 'Ø': 'O',
  'đ': 'd', 'Đ': 'D', 'ł': 'l', 'Ł': 'L', 'þ': 'th', 'Þ': 'Th', 'ð': 'd', 'Ð': 'D',
};

/** Readable ASCII for a filename part: transliterate, then drop the rest. */
export function asciiFileNamePart(value) {
  const text = String(value || '');
  const transliterated = [...text]
    .map((char) => (char in ARABIC_TRANSLITERATION ? ARABIC_TRANSLITERATION[char] : char))
    .join('')
    // é → e, ü → u, and Arabic diacritics fall away with their base letters.
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '');
  const ascii = transliterated.replace(/[^\x20-\x7E]+/g, ' ');
  const cleaned = ascii
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s/g, '-')
    .slice(0, 48)
    .replace(/^-+|-+$/g, '');
  // A script with no mapping at all still has to stay distinguishable, or two
  // relatives' files collide again.
  if (!cleaned && text.trim()) return `t${shortHash(text)}`;
  return cleaned;
}

/** Small stable token so different names never produce the same filename. */
function shortHash(value) {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) hash = ((hash * 33) ^ value.charCodeAt(i)) >>> 0;
  return hash.toString(36).slice(0, 6);
}

function sanitizeFileNamePart(value) {
  return asciiFileNamePart(value);
}

async function exportBaseName() {
  // Dynamic imports: treeLibrary imports exportBackup from here.
  let treeName = '';
  let authorName = '';
  try {
    const { getAuthorInfo } = await import('./authorInfo.js');
    const info = await getAuthorInfo();
    treeName = info?.treeName || '';
    authorName = info?.authorName || '';
  } catch { /* author info is optional */ }
  if (!treeName) {
    try {
      const { getActiveTreeName } = await import('./treeLibrary.js');
      treeName = await getActiveTreeName();
    } catch { /* library is optional */ }
  }
  return exportFileBaseName({ treeName, authorName });
}

/** A backup that knows which tree it is, so importing it can name the tree. */
async function namedBackup() {
  const data = await exportBackup();
  try {
    const { getActiveTreeName } = await import('./treeLibrary.js');
    data.treeName = await getActiveTreeName();
  } catch { /* library is optional */ }
  return data;
}

/** `password` locks the file (lib/lockedFile.js). */
export async function downloadBackup({ password } = {}) {
  const data = await namedBackup();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  await saveFile(blob, `${await exportBaseName()}-backup.json`, { password });
}

export async function downloadMFTPackage({ password } = {}) {
  const data = await namedBackup();
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const exportedAt = new Date().toISOString();
  // Compact, not pretty-printed: database.json is read by the importer, never
  // by a person, and the indentation was a large share of the file.
  zip.file('database.json', JSON.stringify(data));
  zip.file('metadata.json', JSON.stringify({
    format: 'cloudtreeweb-mftpkg',
    version: 1,
    exportedAt,
    recordCount: Object.keys(data.records || {}).length,
    assetCount: Array.isArray(data.assets) ? data.assets.length : 0,
    note: 'CloudTreeWeb round-trip package. MacFamilyTree proprietary package internals are not rewritten.',
  }, null, 2));
  zip.file('README.txt', [
    'CloudTreeWeb .mftpkg round-trip package',
    '',
    'Import this package back into CloudTreeWeb to restore records and assets.',
    'The resources folder contains media copies for inspection; database.json is the canonical import payload.',
  ].join('\n'));

  for (const asset of data.assets || []) {
    if (!asset?.dataBase64) continue;
    zip.file(`resources/${safePackageName(asset.filename || asset.sourceIdentifier || asset.assetId)}`, asset.dataBase64, { base64: true });
  }

  // JSZip stores uncompressed by default, which is why a returned package came
  // back several times the size of the one that was published. The payload is
  // JSON, so DEFLATE pays for itself many times over.
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  await saveFile(blob, `${await exportBaseName()}.mftpkg`, { password });
}

function safePackageName(name) {
  return String(name || 'asset').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 180) || 'asset';
}

export async function restoreBackup(json) {
  if (!json || json.format !== 'cloudtreeweb-backup' || !json.records) {
    throw new Error('File is not a CloudTreeWeb backup.');
  }
  await getAppDataClient().records.importDataset({
    records: json.records,
    datasetSchemaVersion: json.datasetSchemaVersion,
    assets: Array.isArray(json.assets) ? json.assets : [],
    treeMeta: json.treeMeta,
    meta: {
      source: 'backup',
      importedAt: Date.now(),
      backupVersion: json.version || 1,
      assetCount: Array.isArray(json.assets) ? json.assets.length : 0,
    },
  });
  return {
    records: Object.keys(json.records).length,
    assets: Array.isArray(json.assets) ? json.assets.length : 0,
  };
}

/**
 * Scheduled / retained in-app backups. Mirrors Mac's OrganizeBackupsSheet:
 * backup-on-save, interval schedule (5/10/15/20/30 min, 1–6h), and a retention
 * count (keep the N most recent).
 *
 * Each entry is stored in IndexedDB meta as compact JSON. Assets are omitted
 * from in-app backups to keep the browser quota sane; to preserve media the
 * user should still use the download flows (.mftpkg or .json).
 */
const BACKUP_SETTINGS_META = 'backupSettings';
const BACKUP_HISTORY_META = 'backupHistory';

export const BACKUP_INTERVALS = [
  { id: 'off', label: 'Off', ms: 0 },
  { id: '5m', label: 'Every 5 min', ms: 5 * 60 * 1000 },
  { id: '10m', label: 'Every 10 min', ms: 10 * 60 * 1000 },
  { id: '15m', label: 'Every 15 min', ms: 15 * 60 * 1000 },
  { id: '20m', label: 'Every 20 min', ms: 20 * 60 * 1000 },
  { id: '30m', label: 'Every 30 min', ms: 30 * 60 * 1000 },
  { id: '1h', label: 'Every 1 h', ms: 60 * 60 * 1000 },
  { id: '2h', label: 'Every 2 h', ms: 2 * 60 * 60 * 1000 },
  { id: '3h', label: 'Every 3 h', ms: 3 * 60 * 60 * 1000 },
  { id: '4h', label: 'Every 4 h', ms: 4 * 60 * 60 * 1000 },
  { id: '6h', label: 'Every 6 h', ms: 6 * 60 * 60 * 1000 },
];

const DEFAULT_BACKUP_SETTINGS = Object.freeze({
  intervalId: 'off',
  backupOnSave: false,
  retention: 10,
});

export async function getBackupSettings() {
  const stored = await getAppDataClient().meta.get(BACKUP_SETTINGS_META);
  return { ...DEFAULT_BACKUP_SETTINGS, ...(stored || {}) };
}

export async function saveBackupSettings(partial) {
  const current = await getBackupSettings();
  const next = {
    ...current,
    ...partial,
    retention: Math.max(1, Math.min(50, Number(partial?.retention ?? current.retention) || 10)),
  };
  await getAppDataClient().meta.set(BACKUP_SETTINGS_META, next);
  return next;
}

export async function listBackupHistory() {
  const list = await getAppDataClient().meta.get(BACKUP_HISTORY_META);
  return Array.isArray(list) ? list : [];
}

export async function takeBackupSnapshot({ reason = 'manual' } = {}) {
  const client = getAppDataClient();
  const data = await exportBackup();
  const entry = {
    id: generateId('bk', { randomLength: 4 }),
    timestamp: Date.now(),
    reason,
    recordCount: Object.keys(data.records || {}).length,
    assetCount: Array.isArray(data.assets) ? data.assets.length : 0,
    // Assets stripped from in-app snapshots to avoid ballooning IndexedDB.
    snapshot: { ...data, assets: [] },
  };
  const { retention } = await getBackupSettings();
  const existing = await listBackupHistory();
  const next = [entry, ...existing].slice(0, Math.max(1, retention));
  await client.meta.set(BACKUP_HISTORY_META, next);
  return entry;
}

/**
 * Go back to an in-app snapshot.
 *
 * Restoring empties the asset and meta stores along with the records, but a
 * snapshot holds records only. The pictures, and everything kept beside the
 * tree (saved books, the other snapshots…), are put back from what is there
 * now. The current state is snapshotted first, so going back can be undone.
 */
export async function restoreBackupSnapshot(id) {
  const client = getAppDataClient();
  const entry = (await listBackupHistory()).find((item) => item.id === id);
  if (!entry) throw new Error(`Backup snapshot not found: ${id}`);
  await takeBackupSnapshot({ reason: 'before-restore' });
  const assets = await client.assets.listAll();
  const { datasetSchemaVersion: _version, importInfo: _info, zones, ...treeMeta } = await client.meta.all();
  const restored = await restoreBackup({ ...entry.snapshot, assets });
  await client.meta.setMany(zones ? { ...treeMeta, zones } : treeMeta);
  return restored;
}

export async function deleteBackupSnapshot(id) {
  const list = await listBackupHistory();
  await getAppDataClient().meta.set(BACKUP_HISTORY_META, list.filter((entry) => entry.id !== id));
}

export async function clearBackupHistory() {
  await getAppDataClient().meta.set(BACKUP_HISTORY_META, []);
}

/**
 * Start a foreground scheduler that triggers snapshots on the configured
 * interval. Returns a disposer. Safe to re-call — the caller should dispose
 * the previous scheduler first if swapping.
 */
export function startBackupScheduler({ onTick } = {}) {
  let timer = null;
  let disposed = false;

  async function tick() {
    if (disposed) return;
    try {
      const snapshot = await takeBackupSnapshot({ reason: 'scheduled' });
      if (typeof onTick === 'function') onTick(snapshot);
    } catch (error) {
      if (typeof onTick === 'function') onTick({ error });
    }
  }

  async function reconfigure() {
    if (timer) { clearInterval(timer); timer = null; }
    const settings = await getBackupSettings();
    const choice = BACKUP_INTERVALS.find((x) => x.id === settings.intervalId);
    if (choice && choice.ms > 0) timer = setInterval(tick, choice.ms);
  }

  reconfigure();
  return {
    reconfigure,
    stop() {
      disposed = true;
      if (timer) { clearInterval(timer); timer = null; }
    },
  };
}
