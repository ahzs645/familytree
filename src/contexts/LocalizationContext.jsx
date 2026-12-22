import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { APP_PREFERENCES_EVENT, getAppPreferences, patchAppPreferences } from '../lib/appPreferences.js';
import { applyDocumentLocalization, detectedLocalization, resolveLocalization } from '../lib/i18n.js';
import { isCatalogLoaded, loadCatalog, translate } from '../lib/translate.js';

const LocalizationContext = createContext(null);

export function LocalizationProvider({ children }) {
  // Before stored preferences load, fall back to the browser's language
  // rather than English — the first frame of a shared link is often the only
  // one a reviewer sees before deciding whether the app is for them.
  const [localization, setLocalization] = useState(() => resolveLocalization(detectedLocalization()));

  useEffect(() => {
    let cancelled = false;
    // Switch only once the messages are here: flipping direction first would
    // show a mirrored English interface for as long as the download takes.
    let latest = 0;
    const apply = async (preferences) => {
      const request = ++latest;
      const locale = resolveLocalization(preferences || {}).locale;
      if (!isCatalogLoaded(locale)) await loadCatalog(locale);
      if (cancelled || request !== latest) return;
      setLocalization(applyDocumentLocalization(preferences));
    };
    getAppPreferences().then((prefs) => apply(prefs.localization));
    const onPreferences = (event) => { apply(event.detail?.localization); };
    window.addEventListener(APP_PREFERENCES_EVENT, onPreferences);
    return () => {
      cancelled = true;
      window.removeEventListener(APP_PREFERENCES_EVENT, onPreferences);
    };
  }, []);

  const t = useCallback((key, params = {}) => translate(key, params, { localization }), [localization]);

  const setLocale = useCallback(async (locale) => {
    await loadCatalog(locale);
    const nextPrefs = await patchAppPreferences('localization.locale', locale);
    const next = applyDocumentLocalization(nextPrefs.localization);
    setLocalization(next);
  }, []);

  const value = useMemo(() => ({
    localization,
    t,
    setLocale,
  }), [localization, setLocale, t]);

  return (
    <LocalizationContext.Provider value={value}>
      {children}
    </LocalizationContext.Provider>
  );
}

export function useTranslation() {
  const ctx = useContext(LocalizationContext);
  if (!ctx) throw new Error('useTranslation must be used inside <LocalizationProvider>');
  return ctx;
}

export default LocalizationProvider;
