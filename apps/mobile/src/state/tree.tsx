import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { subscribeRecordChanges } from '@core/data/recordEvents.js';
import { FamilyModel } from '@/data/family';
import { getLocalDatabase } from '@/data/LocalDatabase';
import type { TreeRecord } from '@/data/records';
import { activeTree, subscribeTrees, updateActiveCounts, type TreeEntry } from '@/data/treeLibrary';
import { useApp } from './preferences';

interface TreeValue {
  tree: TreeEntry | null;
  model: FamilyModel;
  /** False until the records of a newly opened tree have been read. */
  ready: boolean;
}

const EMPTY = new FamilyModel([]);
const Context = createContext<TreeValue>({ tree: null, model: EMPTY, ready: false });

export function TreeProvider({ children }: { children: ReactNode }) {
  const { preferences, t } = useApp();
  const tree = useSyncExternalStore(subscribeTrees, activeTree, activeTree);
  const [loaded, setLoaded] = useState<{ treeId: string | null; records: TreeRecord[] }>({ treeId: null, records: [] });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      if (!tree) return;
      const records = await getLocalDatabase().getAllRecords();
      if (cancelled) return;
      setLoaded({ treeId: tree.id, records });
      void updateActiveCounts(records.filter((record) => record.recordType === 'Person').length, records.length);
    };
    void read();
    // One edit often saves several records; read once for all of them.
    const unsubscribe = subscribeRecordChanges(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void read(), 16);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [tree?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = tree != null && loaded.treeId === tree.id;
  const unnamed = t('unnamed');
  const model = useMemo(
    () => (ready
      ? new FamilyModel(loaded.records, { nameStyle: preferences.nameStyle, maskLiving: preferences.hideLiving, unnamed })
      : EMPTY),
    [ready, loaded.records, preferences.nameStyle, preferences.hideLiving, unnamed],
  );
  const value = useMemo(() => ({ tree, model, ready }), [tree, model, ready]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useTree = () => useContext(Context);
