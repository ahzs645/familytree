/**
 * DatabaseStatusContext — lightweight wrapper over AppDataClient that tracks
 * whether data has been imported and exposes summary counts. Components
 * subscribe via `useDatabaseStatus()` and receive re-renders after import
 * or clear-all.
 */
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { getAppDataClient } from '../lib/data/index.js';
import { setActiveTreeId } from '../lib/treeLibrary.js';

const DatabaseStatusContext = createContext(null);

export function DatabaseStatusProvider({ children }) {
  const [status, setStatus] = useState({ loading: true, hasData: false, summary: null });

  const refresh = useCallback(async () => {
    const client = getAppDataClient();
    const hasData = await client.records.hasData();
    const summary = hasData ? await client.records.summary() : null;
    setStatus({ loading: false, hasData, summary });
    if (hasData) keepStorage();
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const clear = useCallback(async () => {
    await getAppDataClient().records.clearAll();
    // What is added next is a new tree, not more of the one that was open.
    setActiveTreeId(null);
    await refresh();
  }, [refresh]);

  return (
    <DatabaseStatusContext.Provider value={{ ...status, refresh, clear }}>
      {children}
    </DatabaseStatusContext.Provider>
  );
}

/**
 * The tree exists only on this device, and browsers clear a site's data when
 * space runs low (Safari after a week without a visit) unless asked not to.
 */
function keepStorage() {
  const storage = globalThis.navigator?.storage;
  if (!storage?.persist) return;
  storage.persisted().then((kept) => kept || storage.persist()).catch(() => {});
}

export function useDatabaseStatus() {
  const ctx = useContext(DatabaseStatusContext);
  if (!ctx) throw new Error('useDatabaseStatus must be used inside <DatabaseStatusProvider>');
  return ctx;
}
