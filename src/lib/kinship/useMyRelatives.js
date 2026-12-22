/**
 * What everyone is to "me", for React components.
 *
 * "Me" is the reference person chosen in the persons list. It is an app
 * preference, stored with the tree it belongs to, so it is chosen once and
 * every screen that shows a relationship agrees.
 *
 * Kept out of ./index.js: the rest of this folder is React-free.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { APP_PREFERENCES_EVENT, getAppPreferences, patchAppPreferences } from '../appPreferences.js';
import { subscribeRecordChanges } from '../data/recordEvents.js';
import { useRecords } from '../data/useRecords.js';
import { MILK_KINSHIP_RECORD_TYPE } from '../milkKinship.js';
import { isMarkedPrivate } from '../privacy.js';
import { buildKinshipGraph } from './graph.js';
import { joinKinshipNames } from './names.js';
import { createKinshipFinder, routeNames } from './routes.js';

const PREFERENCE_PATH = 'kinship.referencePersonId';
/** Where the choice lived before it became a preference. */
const LEGACY_STORAGE_KEY = 'cloudtreeweb:mePersonId';

function takeLegacyChoice() {
  try {
    const id = localStorage.getItem(LEGACY_STORAGE_KEY) || '';
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    return id;
  } catch {
    return '';
  }
}

const readChoice = (preferences) => ({
  savedId: preferences?.kinship?.referencePersonId || '',
  showPrivate: !!preferences?.general?.showPrivateRecords,
});

async function loadChoice() {
  const choice = readChoice(await getAppPreferences());
  const legacy = takeLegacyChoice();
  if (choice.savedId || !legacy) return choice;
  return readChoice(await patchAppPreferences(PREFERENCE_PATH, legacy));
}

let lastGraph = null;

/** One graph for every component on screen, rebuilt when a table changes. */
function sharedGraph(tables, showPrivate) {
  const keys = Object.keys(tables);
  if (!lastGraph || lastGraph.showPrivate !== showPrivate || keys.some((key) => lastGraph.tables[key] !== tables[key])) {
    const isVisible = (record) => showPrivate || !isMarkedPrivate(record);
    lastGraph = { tables, showPrivate, graph: buildKinshipGraph(tables, { isVisible }) };
  }
  return lastGraph.graph;
}

/**
 * @returns {{
 *   meId: string,
 *   setMeId: (id: string) => Promise<void>,
 *   relationOf: (personId: string) => { label: string, self: boolean } | null,
 * }} `relationOf` names what a person is to me («عم», or «زوجة، ابنة عم» when
 *   two ties are close), and is null when no reference person is set or no
 *   relationship is recorded.
 */
export function useMyRelatives() {
  const { t, localization } = useTranslation();
  const [{ savedId, showPrivate }, setChoice] = useState({ savedId: '', showPrivate: false });

  useEffect(() => {
    let cancelled = false;
    const load = () => loadChoice().then((choice) => { if (!cancelled) setChoice(choice); }).catch(() => {});
    const onPreferences = (event) => setChoice(readChoice(event.detail));
    load();
    window.addEventListener(APP_PREFERENCES_EVENT, onPreferences);
    // Opening another tree brings its own preferences.
    const unsubscribe = subscribeRecordChanges((types) => { if (types === '*') load(); });
    return () => {
      cancelled = true;
      window.removeEventListener(APP_PREFERENCES_EVENT, onPreferences);
      unsubscribe();
    };
  }, []);

  const enabled = !!savedId;
  const persons = useRecords('Person', { enabled });
  const families = useRecords('Family', { enabled });
  const childRelations = useRecords('ChildRelation', { enabled });
  const milkKinships = useRecords(MILK_KINSHIP_RECORD_TYPE, { enabled });
  const loading = [persons, families, childRelations, milkKinships].some((table) => table.loading);
  const known = useMemo(
    () => loading || !persons.records.length || persons.records.some((person) => person.recordName === savedId),
    [loading, persons.records, savedId]
  );
  const meId = known ? savedId : '';

  const finder = useMemo(() => {
    if (!meId || loading || !persons.records.length) return null;
    return createKinshipFinder(sharedGraph({
      persons: persons.records,
      families: families.records,
      childRelations: childRelations.records,
      milkKinships: milkKinships.records,
    }, showPrivate), meId);
  }, [meId, showPrivate, loading, persons.records, families.records, childRelations.records, milkKinships.records]);

  const { locale } = localization;
  const relationOf = useMemo(() => {
    const cache = new Map();
    return (personId) => {
      if (!personId || !finder) return null;
      if (personId === meId) return { label: t('common.me'), self: true };
      if (!cache.has(personId)) {
        const label = joinKinshipNames(routeNames(finder.routesTo(personId), locale), locale);
        cache.set(personId, label ? { label, self: false } : null);
      }
      return cache.get(personId);
    };
  }, [finder, meId, locale, t]);

  const setMeId = useCallback(async (id) => {
    setChoice((choice) => ({ ...choice, savedId: id || '' }));
    await patchAppPreferences(PREFERENCE_PATH, id || '');
  }, []);

  return { meId, setMeId, relationOf };
}
