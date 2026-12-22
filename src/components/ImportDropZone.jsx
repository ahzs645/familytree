/**
 * ImportDropZone — drop a file or folder anywhere on the page, or pick one.
 *
 * Where the file goes is not decided here: useTreeImport asks when a tree is
 * open. `onImported(result, { target })` runs once the data is stored.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileUp, FolderOpen } from 'lucide-react';
import { IMPORT_ACCEPT, analyzeGedcomEncoding, isGedcomFileName } from '../lib/genealogyFileFormats.js';
import { cn } from '../lib/utils.js';
import { formatInteger } from '../lib/i18n.js';
import { isLockedFile } from '../lib/lockedFile.js';
import { IMPORT_TARGET } from '../lib/treeImport.js';
import { onOpenedFile } from '../lib/openedFiles.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { GedcomImportReviewSheet } from './GedcomImportReviewSheet.jsx';
import { GedcomEncodingSheet } from './GedcomEncodingSheet.jsx';
import { importErrorMessage, useTreeImport } from './useTreeImport.jsx';
import { Button } from './ui/Button.jsx';

const GEDCOM_FILE = /\.(ged|uged|uged16|gedcom)$/i;

export function ImportDropZone({ onImported, className }) {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const { importTree, sheets } = useTreeImport();
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState(null);
  // { text, retry? } — `retry` reads a GEDCOM that the strict setting refused.
  const [error, setError] = useState(null);
  const [review, setReview] = useState(null);
  const [encodingPrompt, setEncodingPrompt] = useState(null);
  const busy = Boolean(progress);

  const updateProgress = useCallback((pct, text) => {
    setError(null);
    setProgress({ pct, text });
  }, []);

  const onImporterProgress = useCallback((stage, current, total) => {
    if (stage === 'loading') updateProgress(15, t('import.reading'));
    else if (stage === 'parsing') updateProgress(25, t('import.parsing'));
    else if (stage === 'extracting') {
      updateProgress(30 + (current / Math.max(total, 1)) * 45, t('import.extracting', { current: current + 1, total }));
    }
  }, [t, updateProgress]);

  const finish = useCallback((outcome) => {
    const { result, target, merged } = outcome;
    modal.toast(
      target === IMPORT_TARGET.MERGE
        ? t('import.merged', { count: merged.records, formatted: formatInteger(merged.records, localization) })
        : t('import.imported', { count: formatInteger(result.total || 0, localization) }),
      { kind: 'success' },
    );
    onImported?.(result, { target });
  }, [localization, modal, onImported, t]);

  const runImport = useCallback(async (fileName, run) => {
    try {
      updateProgress(10, t('import.reading'));
      const outcome = await importTree({
        fileName,
        run,
        onProgress: onImporterProgress,
        onStoring: () => updateProgress(85, t('import.savingDb')),
      });
      setProgress(null);
      if (!outcome) return;
      const issues = (outcome.result?.issues || []).filter((issue) => ['warning', 'error'].includes(issue.severity));
      // What could not be read has to be seen before the page moves on.
      if (issues.length > 0) setReview(outcome);
      else finish(outcome);
    } catch (err) {
      console.error(err);
      setProgress(null);
      setError({
        text: importErrorMessage(err, t),
        retry: err?.name === 'GedcomBlockedError'
          ? () => runImport(fileName, (importer) => run(importer, { gedcomMode: 'lenient' }))
          : null,
      });
    }
  }, [finish, importTree, onImporterProgress, t, updateProgress]);

  const importFile = useCallback((file, options = {}) => (
    runImport(file.name, (importer, extra) => importer.importFromFile(file, { ...options, ...extra }))
  ), [runImport]);

  const handleFile = useCallback(async (file) => {
    // GEDCOMs with non-ASCII content but no BOM / usable CHAR tag get a
    // per-import encoding prompt before anything else happens.
    if (isGedcomFileName(file.name)) {
      try {
        const [bytes, { getPreferredGedcomEncoding }] = await Promise.all([
          file.arrayBuffer().then((buffer) => new Uint8Array(buffer)),
          import('../lib/import/importPreferences.js'),
        ]);
        const preferred = await getPreferredGedcomEncoding();
        if (!preferred || preferred === 'auto') {
          const analysis = isLockedFile(bytes) ? null : analyzeGedcomEncoding(bytes, file.name);
          if (analysis?.ambiguous) {
            setEncodingPrompt({ file, bytes, charTag: analysis.charTag });
            return;
          }
        }
      } catch {
        // Analysis is best-effort; fall through to the normal import.
      }
    }
    await importFile(file);
  }, [importFile]);

  /** `files` is a folder's content as `{ path, file }`. */
  const handleFolder = useCallback(async (folderName, files) => {
    const database = files.find((item) => item.file.name === 'database' || item.path.endsWith('/database'));
    const gedcom = files.find((item) => GEDCOM_FILE.test(item.file.name));
    if (!database && !gedcom) {
      setError({ text: t('import.noDbOrGedcom') });
      return;
    }
    const mediaItems = database
      ? files.filter((item) => item.path.includes('/resources/') || item.path.includes('/mediathumbs/'))
      : files.filter((item) => item !== gedcom);
    updateProgress(5, t('import.readingMedia', { count: mediaItems.length }));
    await runImport(database ? folderName : gedcom.file.name, async (importer, extra) => {
      const resourceFiles = [];
      for (const item of mediaItems) {
        resourceFiles.push({
          path: item.path,
          name: item.file.name,
          bytes: new Uint8Array(await item.file.arrayBuffer()),
        });
      }
      if (database) {
        return importer.importFromPackageDirectory({
          databaseFile: database.file,
          sourceName: folderName || 'MacFamilyTree package',
          resourceFiles,
        });
      }
      const bytes = new Uint8Array(await gedcom.file.arrayBuffer());
      return importer.importFromBytes(bytes, gedcom.file.name, { resourceFiles, ...extra });
    });
  }, [runImport, t, updateProgress]);

  const onDrop = useCallback(async (event) => {
    const entry = event.dataTransfer.items?.[0]?.webkitGetAsEntry?.() || null;
    const file = event.dataTransfer.files?.[0];
    if (entry?.isDirectory) {
      updateProgress(5, t('import.scanning'));
      await handleFolder(entry.name, await readAllDirectoryFiles(entry));
    } else if (file) {
      await handleFile(file);
    }
  }, [handleFile, handleFolder, t, updateProgress]);

  // The whole page accepts the drop. Missing the box used to make the browser
  // leave the app and open the file instead.
  useEffect(() => {
    const carriesFiles = (event) => [...(event.dataTransfer?.types || [])].includes('Files');
    const over = (event) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (!busy) setDragOver(true);
    };
    const leave = (event) => { if (!event.relatedTarget) setDragOver(false); };
    const drop = (event) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      setDragOver(false);
      if (!busy) onDrop(event);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, [busy, onDrop]);

  // A file opened from the desktop arrives here as if it had been dropped.
  const openRef = useRef(null);
  openRef.current = busy ? null : handleFile;
  useEffect(() => onOpenedFile((file) => openRef.current?.(file)), []);

  return (
    <div className={cn('rounded-xl p-4 transition-colors', dragOver ? 'bg-selected' : 'bg-card', className)}>
      {sheets}
      {review ? (
        <GedcomImportReviewSheet
          result={review.result}
          onClose={() => {
            const outcome = review;
            setReview(null);
            finish(outcome);
          }}
        />
      ) : null}
      {encodingPrompt ? (
        <GedcomEncodingSheet
          fileName={encodingPrompt.file.name}
          bytes={encodingPrompt.bytes}
          charTag={encodingPrompt.charTag}
          onConfirm={async (encoding) => {
            const pending = encodingPrompt;
            setEncodingPrompt(null);
            await importFile(pending.file, { encoding });
          }}
          onCancel={() => setEncodingPrompt(null)}
        />
      ) : null}
      <input
        ref={fileInputRef}
        type="file"
        accept={IMPORT_ACCEPT}
        aria-label={t('import.chooseFile')}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) handleFile(file);
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        aria-label={t('import.chooseFolder')}
        className="hidden"
        onChange={(event) => {
          const files = [...(event.target.files || [])].map((file) => ({ file, path: file.webkitRelativePath || file.name }));
          event.target.value = '';
          if (files.length) handleFolder(files[0].path.split('/')[0], files);
        }}
      />
      <p className="text-sm">{dragOver ? t('import.dropNow') : t('import.body')}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t('import.formats')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="md" className="max-sm:flex-1" disabled={busy} onClick={() => fileInputRef.current?.click()}>
          <FileUp size={16} aria-hidden="true" />
          {t('import.chooseFile')}
        </Button>
        {/* Phones have no folder picker; the button would do nothing there. */}
        <Button
          size="md"
          variant="ghost"
          className="max-md:hidden"
          disabled={busy}
          title={t('import.srHint')}
          onClick={() => folderInputRef.current?.click()}
        >
          <FolderOpen size={16} aria-hidden="true" />
          {t('import.chooseFolder')}
        </Button>
      </div>
      <div aria-live="polite">
        {progress ? (
          <div className="mt-4">
            <div
              className="h-1.5 overflow-hidden rounded-full bg-secondary"
              role="progressbar"
              aria-valuenow={Math.round(progress.pct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={progress.text}
            >
              <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${progress.pct}%` }} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{progress.text}</p>
          </div>
        ) : null}
        {error ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <p className="text-sm text-destructive-text" dir="auto">{error.text}</p>
            {error.retry ? <Button onClick={error.retry}>{t('import.importAnyway')}</Button> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default ImportDropZone;

function readDirectoryEntries(directoryEntry) {
  const reader = directoryEntry.createReader();
  const entries = [];
  return new Promise((resolve, reject) => {
    const readBatch = () => {
      reader.readEntries((batch) => {
        if (!batch.length) {
          resolve(entries);
          return;
        }
        entries.push(...batch);
        readBatch();
      }, reject);
    };
    readBatch();
  });
}

async function readAllDirectoryFiles(directoryEntry, basePath = directoryEntry.name || '') {
  const entries = await readDirectoryEntries(directoryEntry);
  const files = [];
  for (const entry of entries) {
    const path = `${basePath}/${entry.name}`;
    if (entry.isDirectory) {
      files.push(...await readAllDirectoryFiles(entry, path));
    } else if (entry.isFile) {
      files.push({ path, file: await entryFile(entry) });
    }
  }
  return files;
}

function entryFile(entry) {
  return new Promise((resolve, reject) => {
    entry.file(resolve, reject);
  });
}
