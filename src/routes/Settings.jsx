/**
 * Settings: a list of sections and the open one beside it. On a phone the list
 * is its own page (/settings) and each section opens as another, with a way
 * back. Every section is a real URL, so each loads only its own code.
 *
 * There is no Save button: SettingsContext writes every change as it is made.
 */
import React from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { SettingsProvider, useSettings } from '../components/settings/SettingsContext.jsx';
import { SETTINGS_SECTIONS } from '../components/settings/sections.js';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useIsMobile } from '../lib/useIsMobile.js';
import { cn } from '../lib/utils.js';

export default function Settings() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const onIndex = /\/settings\/?$/.test(useLocation().pathname);

  if (onIndex && !isMobile) return <Navigate to="/settings/general" replace />;

  return (
    <SettingsProvider>
      <div className="flex h-full flex-col">
        <PageHeader title={t('settingsPage.title')} summary={t('settingsPage.savedAsYouGo')} />
        {isMobile ? (
          onIndex ? <SectionList /> : <Section back />
        ) : (
          <div className="flex min-h-0 flex-1">
            <SectionTabs />
            <Section />
          </div>
        )}
      </div>
    </SettingsProvider>
  );
}

function SectionTabs() {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('settingsPage.sectionsLabel')} className="w-60 shrink-0 overflow-y-auto px-4 pb-6">
      <ul className="flex flex-col gap-0.5">
        {SETTINGS_SECTIONS.map(({ path, icon: Icon }) => (
          <li key={path}>
            <NavLink
              to={`/settings/${path}`}
              className={({ isActive }) => cn(
                'flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm',
                isActive ? 'bg-selected font-medium text-interactive' : 'text-foreground hover:bg-accent',
              )}
            >
              <Icon size={18} aria-hidden="true" className="shrink-0" />
              {t(`settingsPage.sections.${path}.name`)}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function SectionList() {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('settingsPage.sectionsLabel')} className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-3">
      <ul className="rounded-xl bg-card py-1">
        {SETTINGS_SECTIONS.map(({ path, icon: Icon }) => (
          <li key={path}>
            <Link to={`/settings/${path}`} className="flex min-h-14 items-center gap-3 px-4 py-2 active:bg-accent">
              <Icon size={20} aria-hidden="true" className="shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{t(`settingsPage.sections.${path}.name`)}</span>
                <span className="block truncate text-xs text-muted-foreground">{t(`settingsPage.sections.${path}.about`)}</span>
              </span>
              <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted-foreground rtl:rotate-180" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Section({ back = false }) {
  const { prefs, mapPrefs } = useSettings();
  const { t } = useTranslation();
  const { pathname } = useLocation();
  return (
    <div key={pathname} className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 pb-8 md:ps-2">
      {back ? (
        <Link to="/settings" className="-ms-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm text-interactive">
          <ChevronLeft size={18} aria-hidden="true" className="rtl:rotate-180" />
          {t('settingsPage.title')}
        </Link>
      ) : null}
      <div className="flex max-w-2xl flex-col gap-4">
        {prefs && mapPrefs ? <Outlet /> : <p className="text-sm text-muted-foreground">{t('settingsPage.loading')}</p>}
      </div>
    </div>
  );
}
