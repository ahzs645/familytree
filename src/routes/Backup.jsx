/**
 * Backup — a file to keep somewhere safe, the way back from one, and the
 * copies this browser keeps by itself.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Download, History, RotateCcw, Trash2, Upload } from 'lucide-react';
import {
  BACKUP_INTERVALS,
  clearBackupHistory,
  deleteBackupSnapshot,
  downloadBackup,
  getBackupSettings,
  listBackupHistory,
  restoreBackupSnapshot,
  saveBackupSettings,
  takeBackupSnapshot,
} from '../lib/backup.js';
import {
  TREES_CHANGED_EVENT,
  getActiveTreeId,
  listTreeSnapshots,
  saveCurrentTreeSnapshot,
  sendTreeSnapshotAsCopy,
} from '../lib/treeLibrary.js';
import { formatDateTime, formatInteger } from '../lib/i18n.js';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { importErrorMessage, useTreeImport } from '../components/useTreeImport.jsx';
import { useFileLock } from '../components/useFileLock.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Input } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { Switch } from '../components/ui/Switch.jsx';

export default function Backup() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const { hasData, summary, refresh } = useDatabaseStatus();
  const { importTree, sheets } = useTreeImport();
  const lock = useFileLock();
  const [searchParams] = useSearchParams();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState('');
  const [settings, setSettings] = useState(null);
  const [history, setHistory] = useState([]);
  const [trees, setTrees] = useState([]);
  const num = (value) => formatInteger(value, localization);
  const recordCount = (count) => t('backupPage.records', { count, formatted: num(count) });

  const refreshHistory = useCallback(async () => setHistory(await listBackupHistory()), []);
  const refreshTrees = useCallback(async () => setTrees(await listTreeSnapshots()), []);

  // Restoring or switching replaces the settings and history kept with the tree.
  useEffect(() => {
    getBackupSettings().then(setSettings);
    refreshHistory();
    refreshTrees();
    window.addEventListener(TREES_CHANGED_EVENT, refreshTrees);
    return () => window.removeEventListener(TREES_CHANGED_EVENT, refreshTrees);
  }, [refreshHistory, refreshTrees, summary]);

  const focus = searchParams.get('focus');
  useEffect(() => {
    if (focus) document.getElementById(focus)?.scrollIntoView({ block: 'start' });
  }, [focus, settings]);

  /** Runs one action at a time; `work` returns the message for the toast, or null for none. */
  const run = async (id, work) => {
    setBusy(id);
    try {
      const message = await work();
      if (message) modal.toast(message, { kind: 'success' });
    } catch (error) {
      modal.toast(importErrorMessage(error, t), { kind: 'error' });
    } finally {
      setBusy('');
    }
  };

  const updateSetting = async (partial) => {
    setSettings(await saveBackupSettings(partial));
    // The scheduler in App.jsx restarts with the new interval.
    window.dispatchEvent(new CustomEvent('cloudtreeweb:backup-settings-changed'));
  };

  const onDownload = () => {
    if (!lock.check()) return;
    run('download', async () => {
      await downloadBackup({ password: lock.password });
      return t('backupPage.downloaded');
    });
  };

  const onFile = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    run('restore', async () => {
      const outcome = await importTree({ fileName: file.name, run: (importer) => importer.importFromFile(file) });
      return outcome ? t('backupPage.restored') : null;
    });
  };

  const onBackupNow = () => run('snapshot', async () => {
    await takeBackupSnapshot({ reason: 'manual' });
    await refreshHistory();
    return t('backupPage.saved');
  });

  const onRestore = async (entry) => {
    const date = formatDateTime(entry.timestamp, localization);
    if (!(await modal.confirm(t('backupPage.restoreConfirm', { date }), {
      title: t('backupPage.restoreConfirmTitle'), okLabel: t('backupPage.restore'), destructive: true,
    }))) return;
    run(entry.id, async () => {
      await restoreBackupSnapshot(entry.id);
      await refresh();
      await refreshHistory();
      return t('backupPage.wentBack', { date });
    });
  };

  const onDelete = async (entry) => {
    const date = formatDateTime(entry.timestamp, localization);
    if (!(await modal.confirm(t('backupPage.deleteConfirm', { date }), {
      title: t('backupPage.deleteConfirmTitle'), okLabel: t('common.delete'), destructive: true,
    }))) return;
    await deleteBackupSnapshot(entry.id);
    await refreshHistory();
  };

  const onClear = async () => {
    if (!(await modal.confirm(t('backupPage.clearConfirm'), {
      title: t('backupPage.clearConfirmTitle'), okLabel: t('backupPage.clear'), destructive: true,
    }))) return;
    await clearBackupHistory();
    await refreshHistory();
  };

  const onSaveCopy = async () => {
    const name = await modal.prompt(t('backupPage.trees.copyPrompt'), '', { title: t('backupPage.trees.saveCopy'), okLabel: t('common.save') });
    if (!name?.trim()) return;
    run('copy', async () => {
      await saveCurrentTreeSnapshot(name.trim());
      await refreshTrees();
      return t('backupPage.trees.copySaved', { name: name.trim() });
    });
  };

  const onDownloadTree = (tree) => run(tree.id, async () => {
    await sendTreeSnapshotAsCopy(tree.id);
    return t('backupPage.downloaded');
  });

  const activeTreeId = getActiveTreeId();

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('nav.backup')} />
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
        <div className="mx-auto max-w-2xl space-y-4">
          <section id="create-backup" className="rounded-xl bg-card p-4">
            <h2 className="text-base font-semibold">{t('backupPage.fileTitle')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {hasData ? t('backupPage.fileBody', { records: recordCount(summary?.total || 0) }) : t('backupPage.fileEmpty')}
            </p>
            {hasData ? lock.field : null}
            <div id="restore-backup" className="mt-3 flex flex-wrap gap-2">
              <Button variant="primary" size="md" onClick={onDownload} disabled={Boolean(busy) || !hasData}>
                <Download size={16} aria-hidden="true" />
                {t('backupPage.download')}
              </Button>
              <Button size="md" onClick={() => fileRef.current?.click()} disabled={Boolean(busy)}>
                <Upload size={16} aria-hidden="true" />
                {t('backupPage.restoreFile')}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,.locked,application/json"
                className="hidden"
                aria-label={t('backupPage.restoreFile')}
                onChange={onFile}
              />
            </div>
            <p className="mt-3 text-xs text-muted-foreground">{t('backupPage.restoreHint')}</p>
          </section>

          <section id="backup-settings" className="rounded-xl bg-card p-4">
            <h2 className="text-base font-semibold">{t('backupPage.autoTitle')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('backupPage.autoBody')}</p>
            {settings ? (
              <div className="mt-3 grid gap-3 wide:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm">{t('backupPage.interval')}</span>
                  <Select
                    value={settings.intervalId}
                    onChange={(intervalId) => updateSetting({ intervalId })}
                    ariaLabel={t('backupPage.interval')}
                    options={BACKUP_INTERVALS.map(({ id }) => ({ value: id, label: intervalLabel(id, t, num) }))}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm">{t('backupPage.keep')}</span>
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    value={settings.retention}
                    onChange={(event) => updateSetting({ retention: Number(event.target.value) })}
                  />
                </label>
                <Switch
                  className="border-0 bg-transparent px-0 wide:col-span-2"
                  label={t('backupPage.onSave')}
                  checked={settings.backupOnSave}
                  onChange={(backupOnSave) => updateSetting({ backupOnSave })}
                />
              </div>
            ) : null}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="md" onClick={onBackupNow} disabled={Boolean(busy) || !hasData}>
                <History size={16} aria-hidden="true" />
                {t('backupPage.now')}
              </Button>
              {history.length ? (
                <Button variant="destructiveOutline" size="md" onClick={onClear} disabled={Boolean(busy)}>
                  {t('backupPage.clear')}
                </Button>
              ) : null}
            </div>
            {history.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">{t('backupPage.none')}</p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {history.map((entry) => (
                  <li key={entry.id} className="flex items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{formatDateTime(entry.timestamp, localization)}</div>
                      <div className="text-xs text-muted-foreground">
                        {t(`backupPage.reason.${entry.reason}`, { defaultValue: t('backupPage.reason.scheduled') })} · {recordCount(entry.recordCount)}
                      </div>
                    </div>
                    <Button size="md" onClick={() => onRestore(entry)} disabled={Boolean(busy)}>
                      <RotateCcw size={16} aria-hidden="true" />
                      {t('backupPage.restore')}
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={t('common.delete')} onClick={() => onDelete(entry)} disabled={Boolean(busy)}>
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section id="saved-trees" className="rounded-xl bg-card p-4">
            <h2 className="text-base font-semibold">{t('backupPage.trees.title')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('backupPage.trees.body')}</p>
            {trees.length ? (
              <ul className="mt-2 divide-y divide-border">
                {trees.map((tree) => (
                  <li key={tree.id} className="flex items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium"><bdi>{tree.name || t('home.untitledTree')}</bdi></div>
                      <div className="text-xs text-muted-foreground">
                        {[
                          tree.id === activeTreeId ? t('backupPage.trees.open') : '',
                          recordCount(tree.recordCount || 0),
                          formatDateTime(tree.updatedAt, localization, { dateStyle: 'medium' }),
                        ].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('backupPage.trees.download', { name: tree.name || t('home.untitledTree') })}
                      onClick={() => onDownloadTree(tree)}
                      disabled={Boolean(busy)}
                    >
                      <Download size={16} aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <Button size="md" className="mt-2" onClick={onSaveCopy} disabled={Boolean(busy) || !hasData}>
              {t('backupPage.trees.saveCopy')}
            </Button>
          </section>
        </div>
      </div>
      {sheets}
    </div>
  );
}

function intervalLabel(id, t, num) {
  if (id === 'off') return t('backupPage.intervalOff');
  const count = Number.parseInt(id, 10);
  return t(id.endsWith('h') ? 'backupPage.everyHours' : 'backupPage.everyMinutes', { count, formatted: num(count) });
}
