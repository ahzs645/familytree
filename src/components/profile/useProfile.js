import { useEffect, useState } from 'react';

/**
 * Run `load(id)` and return its result: undefined while the first load for an
 * id runs, null when there is no such record. A new `reloadKey` loads again
 * and keeps the old result on screen meanwhile. `load` must be stable.
 */
export function useProfile(load, id, reloadKey) {
  const [state, setState] = useState({ id: null, profile: undefined });
  useEffect(() => {
    if (!id) return undefined;
    let cancelled = false;
    load(id).then(
      (profile) => { if (!cancelled) setState({ id, profile }); },
      (error) => {
        console.error('Could not load the record', error);
        if (!cancelled) setState({ id, profile: null });
      },
    );
    return () => { cancelled = true; };
  }, [load, id, reloadKey]);
  return state.id === id ? state.profile : undefined;
}
