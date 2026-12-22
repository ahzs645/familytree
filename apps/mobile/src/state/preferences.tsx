import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, I18nManager, Platform, useColorScheme } from 'react-native';
import { getLocales } from 'expo-localization';
import * as SystemUI from 'expo-system-ui';
import { applyDocumentLocalization, DEFAULT_LOCALIZATION, detectPreferredLocale } from '@core/i18n.js';
import { setCatalogLabelPreferences } from '@core/catalogs.js';
import type { NameStyle } from '@/data/family';
import { readPreference, writePreference } from '@/data/treeLibrary';
import { createFormatter, type Formatter, type Localization } from '@/i18n/format';
import type { Language } from '@/i18n/messages';
import { dark, light, type Palette } from '@/theme/colors';

export interface Preferences {
  language: Language | 'system';
  theme: 'system' | 'light' | 'dark';
  calendar: Localization['calendar'];
  digits: Localization['numberingSystem'];
  nameStyle: NameStyle;
  hideLiving: boolean;
}

const DEFAULTS: Preferences = {
  language: 'system',
  theme: 'system',
  calendar: 'gregory',
  digits: 'auto',
  nameStyle: 'recorded',
  hideLiving: false,
};

const KEY = 'settings';

interface PreferencesValue extends Formatter {
  preferences: Preferences;
  setPreferences(changes: Partial<Preferences>): void;
  colors: Palette;
  dark: boolean;
}

const Context = createContext<PreferencesValue | null>(null);

const deviceLanguage = () => detectPreferredLocale(getLocales().map((locale) => locale.languageTag)) as Language;

export async function loadPreferences(): Promise<Preferences> {
  return { ...DEFAULTS, ...(await readPreference<Partial<Preferences>>(KEY).catch(() => null)) };
}

/** The core reads the "current" localization from the document or, without one, from its defaults. */
function shareWithCore(localization: Localization) {
  if (typeof document === 'undefined') Object.assign(DEFAULT_LOCALIZATION, localization);
  else applyDocumentLocalization(localization as never);
  setCatalogLabelPreferences({ locale: localization.locale } as never);
}

export function PreferencesProvider({ initial, children }: { initial: Preferences; children: ReactNode }) {
  const [preferences, setState] = useState(initial);
  const scheme = useColorScheme();
  const isDark = preferences.theme === 'system' ? scheme === 'dark' : preferences.theme === 'dark';
  const colors = isDark ? dark : light;

  const formatter = useMemo(() => {
    const locale = preferences.language === 'system' ? deviceLanguage() : preferences.language;
    const localization: Localization = {
      locale,
      direction: locale === 'ar' ? 'rtl' : 'ltr',
      numberingSystem: preferences.digits,
      calendar: preferences.calendar,
    };
    // Before the first render that uses it, so shared code formats the same way.
    shareWithCore(localization);
    return createFormatter(localization);
  }, [preferences.language, preferences.digits, preferences.calendar]);

  useEffect(() => {
    // The interface mirrors at once through styles. This makes system-drawn
    // parts (text selection menus, native transitions) follow at next launch.
    if (Platform.OS === 'web') return;
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(formatter.rtl);
  }, [formatter.rtl]);

  useEffect(() => {
    if (Platform.OS !== 'web') Appearance.setColorScheme(preferences.theme === 'system' ? 'unspecified' : preferences.theme);
    SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined);
  }, [preferences.theme, colors.bg]);

  const setPreferences = useCallback((changes: Partial<Preferences>) => {
    setState((current) => {
      const next = { ...current, ...changes };
      void writePreference(KEY, next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ ...formatter, preferences, setPreferences, colors, dark: isDark }),
    [formatter, preferences, setPreferences, colors, isDark],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** Theme, language, formatting and settings in one hook. */
export function useApp(): PreferencesValue {
  const value = useContext(Context);
  if (!value) throw new Error('useApp needs PreferencesProvider');
  return value;
}
