/**
 * `?url=…` deep-link import, inside the React tree.
 *
 * Renders the whole lifecycle of a shared dataset link: a confirm sheet, a
 * determinate progress bar while it downloads and imports, and — the part
 * that was missing entirely — a visible error with the failing URL and a
 * Retry button. Cancelling leaves a banner so the link is still actionable
 * instead of vanishing into an empty "No tree yet" screen.
 *
 * Exposes its state through RemoteDatasetContext so Home can hold back the
 * onboarding redirect while a link is still in flight.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { formatInteger } from '../lib/i18n.js';
import { importErrorMessage, useTreeImport } from './useTreeImport.jsx';
import { Button } from './ui/Button.jsx';
import {
  REMOTE_IMPORT_ENABLED,
  formatBytes,
  getDatasetUrlFromQuery,
  isAlreadyLoaded,
  isSharePreviewRoute,
  readRemoteDataset,
  rememberLoadedUrl,
  remoteDatasetName,
} from '../lib/remoteDataset.js';

const RemoteDatasetContext = createContext({ pending: false, status: 'idle' });

export function useRemoteDataset() {
  return useContext(RemoteDatasetContext);
}

const IDLE = { status: 'idle', url: null, loaded: 0, total: 0, error: null };

export function RemoteDatasetProvider({ children }) {
  const { t, localization } = useTranslation();
  const { importTree, sheets } = useTreeImport();
  const [state, setState] = useState(IDLE);
  const startedRef = useRef(false);

  // Decide once per page load whether this URL still needs handling.
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const url = getDatasetUrlFromQuery();
    if (!url || isSharePreviewRoute()) return;
    if (!REMOTE_IMPORT_ENABLED) {
      console.warn('[CloudTreeWeb] ignored ?url= import because remote imports are disabled.');
      return;
    }
    let cancelled = false;
    (async () => {
      if (await isAlreadyLoaded(url)) return;
      if (!cancelled) setState({ ...IDLE, status: 'confirming', url });
    })();
    return () => { cancelled = true; };
  }, []);

  const run = useCallback(async (url) => {
    setState({ status: 'loading', url, loaded: 0, total: 0, error: null });
    try {
      const outcome = await importTree({
        fileName: remoteDatasetName(url),
        run: (importer) => readRemoteDataset(url, importer, {
          onStage: ({ stage, loaded, total }) => {
            setState((s) => (s.status === 'loading' ? { ...s, stage, loaded, total } : s));
          },
        }),
        onAsk: () => setState((s) => ({ ...s, status: 'choosing' })),
        onAnswered: () => setState((s) => ({ ...s, status: 'loading', stage: 'importing' })),
        onStoring: () => setState((s) => ({ ...s, status: 'loading', stage: 'importing' })),
      });
      if (!outcome) {
        setState({ ...IDLE, status: 'cancelled', url });
        return;
      }
      rememberLoadedUrl(url);
      setState({ ...IDLE, status: 'done', url });
    } catch (err) {
      console.error('[CloudTreeWeb] failed to load dataset from ?url=', err);
      setState({ status: 'error', url, loaded: 0, total: 0, error: importErrorMessage(err, t) });
    }
  }, [importTree, t]);

  const value = useMemo(() => ({
    ...state,
    pending: state.status === 'confirming' || state.status === 'choosing' || state.status === 'loading' || state.status === 'error' || state.status === 'cancelled',
    retry: () => run(state.url),
    dismiss: () => setState(IDLE),
  }), [state, run]);

  return (
    <RemoteDatasetContext.Provider value={value}>
      {children}
      {sheets}
      <RemoteDatasetUI
        state={state}
        localization={localization}
        t={t}
        onConfirm={() => run(state.url)}
        onCancel={() => setState((s) => ({ ...s, status: 'cancelled' }))}
        onDismiss={() => setState(IDLE)}
      />
    </RemoteDatasetContext.Provider>
  );
}

function Backdrop({ children }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md rounded-xl bg-popover p-5 text-popover-foreground shadow-xl"
      >
        {children}
      </div>
    </div>
  );
}

function UrlLine({ url }) {
  return (
    <p className="mb-4 break-all rounded bg-secondary px-2 py-1.5 font-mono text-xs text-muted-foreground" dir="ltr">
      {url}
    </p>
  );
}

function RemoteDatasetUI({ state, localization, t, onConfirm, onCancel, onDismiss }) {
  const { status, url, loaded, total, stage, error } = state;
  if (['idle', 'done', 'choosing'].includes(status) || !url) return null;

  if (status === 'confirming') {
    return (
      <Backdrop>
        <h2 className="mb-2 text-lg font-semibold">
          {t('app.remoteImport.title')}
        </h2>
        <p className="mb-3 text-sm text-muted-foreground">
          {t('app.remoteImport.importBody')}
        </p>
        <UrlLine url={url} />
        <div className="flex justify-end gap-2">
          <Button
            size="md"
            onClick={onCancel}
          >
            {t('common.cancel')}
          </Button>
          <Button
            size="md"
            variant="primary"
            onClick={onConfirm}
          >
            {t('app.remoteImport.importAction')}
          </Button>
        </div>
      </Backdrop>
    );
  }

  if (status === 'loading') {
    const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null;
    // 'done' still renders here for the beat between the last onStage call and
    // the post-refresh state flip — keep showing "Importing" rather than
    // snapping the label back to "Downloading".
    const label = stage === 'importing' || stage === 'done'
      ? t('app.remoteImport.importing')
      : t('app.remoteImport.downloading');
    return (
      <Backdrop>
        <h2 className="mb-2 text-lg font-semibold">{label}</h2>
        <UrlLine url={url} />
        <div
          className="h-2 w-full overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-label={label}
          aria-valuenow={pct ?? undefined}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className={`h-full bg-primary transition-[width] duration-200 ${pct === null ? 'animate-pulse w-1/3' : ''}`}
            style={pct === null ? undefined : { width: `${pct}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {pct === null
            ? formatBytes(loaded)
            : `${formatInteger(pct, localization)}% · ${formatBytes(loaded)} / ${formatBytes(total)}`}
        </p>
      </Backdrop>
    );
  }

  if (status === 'error') {
    return (
      <Backdrop>
        <h2 className="mb-2 text-lg font-semibold text-destructive-text">
          {t('app.remoteImport.failedTitle')}
        </h2>
        <p className="mb-3 text-sm text-muted-foreground">{error}</p>
        <UrlLine url={url} />
        <div className="flex justify-end gap-2">
          <Button
            size="md"
            onClick={onDismiss}
          >
            {t('common.dismiss')}
          </Button>
          <Button
            size="md"
            variant="primary"
            onClick={onConfirm}
          >
            {t('app.remoteImport.retry')}
          </Button>
        </div>
      </Backdrop>
    );
  }

  // cancelled — stay out of the way, but keep the link actionable.
  return (
    <div className="fixed inset-x-0 bottom-0 z-[90] border-t border-border bg-background/95 px-4 py-3 backdrop-blur">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3">
        <span className="flex-1 text-sm text-muted-foreground">
          {t('app.remoteImport.cancelledBody')}
        </span>
        <Button
          size="md"
          variant="primary"
          onClick={onConfirm}
        >
          {t('app.remoteImport.importAction')}
        </Button>
        <Button
          size="md"
          onClick={onDismiss}
          aria-label={t('common.dismiss')}
        >
          {t('common.dismiss')}
        </Button>
      </div>
    </div>
  );
}
