/** People opened lately, per tree, for quick return. */
import { useCallback, useEffect, useState } from 'react';
import { activeTree, readPreference, writePreference } from './treeLibrary';

const LIMIT = 12;
const listeners = new Set<() => void>();
let state: { treeId: string; ids: string[] } | null = null;

async function load(treeId: string) {
  if (state?.treeId !== treeId) state = { treeId, ids: (await readPreference<string[]>(`recent:${treeId}`)) ?? [] };
  return state.ids;
}

export async function rememberPerson(id: string) {
  const treeId = activeTree()?.id;
  if (!treeId) return;
  const ids = await load(treeId);
  if (ids[0] === id) return;
  state = { treeId, ids: [id, ...ids.filter((other) => other !== id)].slice(0, LIMIT) };
  listeners.forEach((listener) => listener());
  await writePreference(`recent:${treeId}`, state.ids);
}

export function useRecentPeople(treeId: string | undefined): string[] {
  const [ids, setIds] = useState<string[]>([]);
  const refresh = useCallback(() => {
    if (treeId) void load(treeId).then(setIds);
    else setIds([]);
  }, [treeId]);
  useEffect(() => {
    refresh();
    listeners.add(refresh);
    return () => {
      listeners.delete(refresh);
    };
  }, [refresh]);
  return ids;
}
