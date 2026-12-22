import React, { useCallback, useState } from 'react';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { mergeBackupJSONWithResolutions, planMerge } from '../lib/mergeImport.js';
import {
  EmptyImportError,
  IMPORT_TARGET,
  ImportCanceledError,
  readTreeImport,
  storeTreeImport,
  treeImportToMergeJSON,
  treeNameFromFileName,
} from '../lib/treeImport.js';
import { getOpenTree } from '../lib/treeLibrary.js';
import { ImportTargetSheet } from './ImportTargetSheet.jsx';
import { MergeConflictSheet } from './MergeConflictSheet.jsx';
import { UnlockFileSheet } from './UnlockFileSheet.jsx';

/**
 * The one way a file becomes a tree. Every entry point (drop zone, shared
 * link, backup restore) goes through here, so none of them can overwrite the
 * open tree without asking.
 *
 *   const { importTree, sheets } = useTreeImport();
 *   const outcome = await importTree({ fileName, run: (importer) => importer.importFromFile(file) });
 *   …render {sheets}
 *
 * Resolves to `{ target, result, merged? }`, or null when the person cancels —
 * in which case nothing was written. Rejects when the file cannot be read.
 */
export function useTreeImport() {
  const { t } = useTranslation();
  const modal = useModal();
  const { refresh } = useDatabaseStatus();
  // { kind: 'password' | 'target' | 'conflicts', props, resolve }
  const [question, setQuestion] = useState(null);

  const ask = useCallback((kind, props) => new Promise((resolve) => {
    setQuestion({
      kind,
      props,
      resolve: (answer) => { setQuestion(null); resolve(answer); },
    });
  }), []);

  const importTree = useCallback(async ({ fileName: pickedName = '', run, onProgress, onAsk, onAnswered, onStoring }) => {
    let read;
    try {
      read = await readTreeImport(run, {
        onProgress,
        askPassword: async (locked) => {
          onAsk?.();
          const opened = await ask('password', locked);
          if (opened) onAnswered?.();
          return opened;
        },
      });
    } catch (error) {
      if (error instanceof ImportCanceledError) return null;
      throw error;
    }
    // A locked file goes by the name it had before it was locked.
    const fileName = read.result?.fileName || pickedName;
    // A GEDCOM names no tree; its importer reports the archive path instead.
    const named = read.result?.source === 'gedcom' ? '' : read.result?.treeName;
    const suggestedName = named || treeNameFromFileName(fileName);
    const openTree = await getOpenTree();

    let choice = { target: IMPORT_TARGET.NEW, name: suggestedName };
    if (openTree) {
      onAsk?.();
      choice = await ask('target', {
        openTree,
        suggestedName,
        sourceName: fileName || suggestedName,
        recordCount: read.result?.total || 0,
      });
      if (!choice) return null;
    }

    if (choice.target === IMPORT_TARGET.MERGE) {
      const json = treeImportToMergeJSON(read, suggestedName);
      const plan = await planMerge(json);
      let resolutions = {};
      if (plan.conflicts?.length || plan.assetCollisions?.length || plan.deletions?.length) {
        resolutions = await ask('conflicts', { plan, sourceLabel: fileName });
        if (!resolutions) return null;
      }
      onStoring?.();
      const merged = await mergeBackupJSONWithResolutions(json, resolutions, { sourceLabel: fileName });
      await refresh();
      return { target: choice.target, result: read.result, merged };
    }

    if (choice.target === IMPORT_TARGET.REPLACE) {
      const confirmed = await modal.confirm(
        t('import.target.replaceConfirm', { tree: openTree.name || t('home.untitledTree') }),
        { title: t('import.target.replaceConfirmTitle'), okLabel: t('import.target.replaceAction'), destructive: true },
      );
      if (!confirmed) return null;
    }
    onStoring?.();
    const result = await storeTreeImport(read, {
      target: choice.target,
      name: choice.target === IMPORT_TARGET.REPLACE ? suggestedName : choice.name || suggestedName,
    });
    await refresh();
    return { target: choice.target, result };
  }, [ask, modal, refresh, t]);

  let sheets = null;
  if (question?.kind === 'password') {
    sheets = <UnlockFileSheet {...question.props} onUnlocked={question.resolve} onCancel={() => question.resolve(null)} />;
  } else if (question?.kind === 'target') {
    sheets = <ImportTargetSheet {...question.props} onChoose={question.resolve} onCancel={() => question.resolve(null)} />;
  } else if (question?.kind === 'conflicts') {
    sheets = <MergeConflictSheet {...question.props} onApply={question.resolve} onCancel={() => question.resolve(null)} />;
  }

  return { importTree, sheets };
}

/** Why an import failed, in the reader's language where the cause is known. */
export function importErrorMessage(error, t) {
  if (error instanceof EmptyImportError) return t('import.error.empty');
  if (error?.name === 'GedcomBlockedError') return t('import.error.gedcomBlocked', { message: error.message });
  if (error?.name === 'QuotaExceededError' || error?.inner?.name === 'QuotaExceededError') return t('import.error.quota');
  if (error instanceof SyntaxError) return t('import.error.json');
  if (error?.code === 'remoteUnreachable') return t('import.error.remoteUnreachable');
  if (error?.code === 'remoteStatus') return t('import.error.remoteStatus', { status: error.status });
  if (error?.code === 'remoteTooLarge') return t('import.error.remoteTooLarge', { size: error.size, limit: error.limit });
  if (error?.code === 'locked') return t('lockedFile.unavailable');
  if (error?.code === 'legacyMft') return t('import.error.legacyMft');
  if (error?.code === 'noTreeInZip') return t('import.error.noTreeInZip');
  if (error?.code === 'unsupported') return t('import.error.unsupported');
  return t('import.failed', { message: error?.message || String(error) });
}

export default useTreeImport;
