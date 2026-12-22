/**
 * The state the Settings sections share. A change is shown at once and saved
 * at once: there is no Save button to forget.
 *
 * `update(section, key, value)` changes one key of the app preferences;
 * `updateMap(key, value)` one of the map preferences, which have their own
 * store.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import {
  APP_PREFERENCES_EVENT,
  getAppPreferences,
  patchAppPreferences,
  preferenceDownloadPayload,
  resetAppPreferences,
  saveAppPreferences,
} from '../../lib/appPreferences.js';
import { readAlwaysEditPreference, writeAlwaysEditPreference } from '../../lib/editorMode.js';
import { getMapPreferences, saveMapPreferences } from '../../lib/placeGeocoding.js';

const SettingsContext = createContext(null);

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside <SettingsProvider>');
  return ctx;
}

export function SettingsProvider({ children }) {
  const modal = useModal();
  const { t } = useTranslation();
  const { themePreference, setTheme } = useTheme();
  const [prefs, setPrefs] = useState(null);
  const [mapPrefs, setMapPrefs] = useState(null);
  // Kept outside the app preferences: the editors read it before those load.
  const [alwaysEdit, setAlwaysEditState] = useState(readAlwaysEditPreference);
  const mapWrites = useRef(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [app, map] = await Promise.all([getAppPreferences(), getMapPreferences()]);
      if (cancelled) return;
      setPrefs(app);
      setMapPrefs(map);
    })();
    return () => { cancelled = true; };
  }, []);

  // The language can also be changed from the shell while this page is open.
  useEffect(() => {
    const onChange = ({ detail }) => setPrefs((current) => current && { ...current, localization: detail.localization });
    window.addEventListener(APP_PREFERENCES_EVENT, onChange);
    return () => window.removeEventListener(APP_PREFERENCES_EVENT, onChange);
  }, []);

  const reportFailure = useCallback(() => {
    modal.toast(t('settingsPage.saveFailed'), { kind: 'error' });
  }, [modal, t]);

  const update = useCallback((section, key, value) => {
    setPrefs((current) => ({ ...current, [section]: { ...(current?.[section] || {}), [key]: value } }));
    patchAppPreferences([section, key], value).catch(reportFailure);
  }, [reportFailure]);

  const updateMap = useCallback((key, value) => {
    setMapPrefs((current) => ({ ...(current || {}), [key]: value }));
    mapWrites.current = mapWrites.current.then(() => saveMapPreferences({ [key]: value })).catch(reportFailure);
  }, [reportFailure]);

  const setAlwaysEdit = useCallback((value) => {
    setAlwaysEditState(value);
    writeAlwaysEditPreference(value);
  }, []);

  const reset = useCallback(async () => {
    const confirmed = await modal.confirm(t('settingsPage.resetConfirm'), {
      title: t('settingsPage.resetTitle'),
      okLabel: t('settingsPage.resetOk'),
      destructive: true,
    });
    if (!confirmed) return;
    setPrefs(await resetAppPreferences());
    setAlwaysEdit(false);
    modal.toast(t('settingsPage.resetStatus'), { kind: 'success' });
  }, [modal, setAlwaysEdit, t]);

  const exportPrefs = useCallback(() => {
    const blob = new Blob([JSON.stringify(preferenceDownloadPayload(prefs), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cloudtreeweb-preferences-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [prefs]);

  const importPrefs = useCallback(async (file) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const next = parsed?.preferences || parsed;
      if (!next || typeof next !== 'object' || Array.isArray(next)) throw new Error('not a settings file');
      setPrefs(await saveAppPreferences(next));
      modal.toast(t('settingsPage.imported'), { kind: 'success' });
    } catch {
      modal.toast(t('settingsPage.importFailed'), { kind: 'error' });
    }
  }, [modal, t]);

  const value = useMemo(() => ({
    prefs, mapPrefs, update, updateMap, theme: themePreference, setTheme, alwaysEdit, setAlwaysEdit, reset, exportPrefs, importPrefs, t,
  }), [alwaysEdit, setAlwaysEdit, exportPrefs, importPrefs, mapPrefs, prefs, reset, setTheme, t, themePreference, update, updateMap]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
