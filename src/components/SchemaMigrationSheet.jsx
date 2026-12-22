/**
 * Asked when the stored tree was saved by an older version of the app: save a
 * backup and update it, update it as it is, or leave it for later. "Later" only
 * lasts for this visit, and nothing stops the tree being edited meanwhile.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { Button } from './ui/Button.jsx';
import { Sheet } from './ui/Sheet.jsx';
import {
  DATASET_SCHEMA_VERSION,
  describeMigrationPlan,
  getStoredDatasetSchemaVersion,
  runMigrations,
} from '../lib/datasetMigration.js';
import { useModal } from '../contexts/ModalContext.jsx';
import { exportBackup } from '../lib/backup.js';

export function SchemaMigrationSheet() {
  const { t } = useTranslation();
  const modal = useModal();
  const [state, setState] = useState({ loading: true, fromVersion: null, steps: [] });
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const from = await getStoredDatasetSchemaVersion();
        if (from >= DATASET_SCHEMA_VERSION) {
          if (!cancelled) setState({ loading: false, fromVersion: from, steps: [] });
          return;
        }
        const steps = await describeMigrationPlan(from);
        if (!cancelled) setState({ loading: false, fromVersion: from, steps });
      } catch (err) {
        console.error('Could not read the tree version', err);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (state.loading || !state.steps.length || done) return null;

  const update = async ({ backup }) => {
    if (!backup) {
      const confirmed = await modal.confirm(t('treeUpdate.noBackupConfirm'), { title: t('treeUpdate.noBackupTitle'), okLabel: t('treeUpdate.updateOnly'), destructive: true });
      if (!confirmed) return;
    }
    setBusy(true);
    setFailed(false);
    try {
      if (backup) await snapshotBackup();
      await runMigrations(state.fromVersion);
      setDone(true);
    } catch (error) {
      console.error('Tree update failed', error);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (later) {
    return (
      <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-secondary px-4 py-2 text-sm">
        {t('treeUpdate.waiting')}
        <Button onClick={() => setLater(false)}>{t('treeUpdate.open')}</Button>
      </div>
    );
  }

  return (
    <Sheet
      align="center"
      ariaLabel={t('treeUpdate.title')}
      title={t('treeUpdate.title')}
      footerClassName="flex flex-wrap items-center justify-end gap-2"
      footer={(
        <>
          <Button size="md" variant="ghost" onClick={() => setLater(true)} disabled={busy}>{t('treeUpdate.later')}</Button>
          <Button size="md" onClick={() => update({ backup: false })} disabled={busy}>{t('treeUpdate.updateOnly')}</Button>
          <Button size="md" variant="primary" onClick={() => update({ backup: true })} disabled={busy}>
            {busy ? t('treeUpdate.busy') : t('treeUpdate.backupAndUpdate')}
          </Button>
        </>
      )}
    >
      <p className="text-sm">{t('treeUpdate.body')}</p>
      {failed ? <p role="alert" className="text-sm text-destructive-text">{t('treeUpdate.failed')}</p> : null}
    </Sheet>
  );
}

async function snapshotBackup() {
  const dataset = await exportBackup();
  const blob = new Blob([JSON.stringify(dataset, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cloudtreeweb-pre-migration-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

export default SchemaMigrationSheet;
