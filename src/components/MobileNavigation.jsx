/**
 * Phone navigation: a tab bar for the screens people return to, with every
 * other destination one tap away behind "More".
 *
 * The full list used to live behind a menu button in the top corner, the
 * hardest spot on a phone to reach one-handed, so even People and Tree were
 * two taps and a stretch away.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { House, Menu, Moon, Search, Sun, TreePine, Users, X } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { routeLabelKey } from '../lib/navigationLabels.js';
import { NAV_GROUPS, NAV_PINNED, isLinkActive, visibleNavLinks } from '../lib/navigationConfig.js';
import { cn } from '../lib/utils.js';
import { LanguageSelect } from './LanguageSelect.jsx';

const TABS = [
  { to: '/', end: true, icon: House, matches: (path) => path === '/' },
  { to: '/persons', icon: Users, matches: (path) => /^\/(persons|person)(\/|$)/.test(path) },
  { to: '/tree', icon: TreePine, matches: (path) => /^\/(tree|heritage-tree)$/.test(path) },
  { to: '/search', icon: Search, matches: (path) => /^\/(search|smart-filters)/.test(path) },
];
const TAB_ROUTES = new Set(TABS.map((tab) => tab.to));

// A landscape phone has ~390px of height, so the bar drops its labels there.
const tabClass = 'flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-2xs font-medium';
const tabLabelClass = 'max-w-full truncate [@media(max-height:500px)]:sr-only';

export function MobileTabBar({ hiddenRoutes, localization, onChangeLocale, onOpenPalette, recordCountLabel }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const moreRef = useRef(null);

  useEffect(() => { setMenuOpen(false); }, [pathname]);

  const closeMenu = () => {
    setMenuOpen(false);
    moreRef.current?.focus();
  };
  const tabs = TABS.filter((tab) => tab.to === '/' || !hiddenRoutes.has(tab.to));
  const onTab = tabs.some((tab) => tab.matches(pathname));

  return (
    <>
      {menuOpen ? (
        <MoreMenu
          hiddenRoutes={hiddenRoutes}
          pathname={pathname}
          localization={localization}
          onChangeLocale={onChangeLocale}
          onOpenPalette={() => { setMenuOpen(false); onOpenPalette(); }}
          onClose={closeMenu}
          recordCountLabel={recordCountLabel}
        />
      ) : null}
      <nav
        aria-label={t('nav.primary')}
        className="shrink-0 bg-card shadow-[0_-1px_0_hsl(var(--border))]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex h-14 items-stretch gap-1 px-2 py-1 [@media(max-height:500px)]:h-11">
          {tabs.map((tab) => {
            const active = !menuOpen && tab.matches(pathname);
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                aria-current={active ? 'page' : undefined}
                className={cn(tabClass, active ? 'bg-selected text-interactive' : 'text-muted-foreground')}
              >
                <Icon size={20} aria-hidden="true" />
                <span className={tabLabelClass}>{t(routeLabelKey(tab.to))}</span>
              </NavLink>
            );
          })}
          <button
            ref={moreRef}
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            className={cn(tabClass, menuOpen || !onTab ? 'bg-selected text-interactive' : 'text-muted-foreground')}
          >
            <Menu size={20} aria-hidden="true" />
            <span className={tabLabelClass}>{t('nav.more')}</span>
          </button>
        </div>
      </nav>
    </>
  );
}

function MoreMenu({ hiddenRoutes, pathname, localization, onChangeLocale, onOpenPalette, onClose, recordCountLabel }) {
  const { t } = useTranslation();
  const { theme, toggle } = useTheme();
  const panelRef = useRef(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    panelRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape') onCloseRef.current(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const sections = useMemo(() => {
    const visible = (links) => visibleNavLinks(links, hiddenRoutes).filter((link) => !TAB_ROUTES.has(link.to));
    return [
      { id: 'pinned', links: visible(NAV_PINNED) },
      ...NAV_GROUPS.map((group) => ({
        id: group.id,
        label: t(group.labelKey, { defaultValue: group.fallbackLabel }),
        links: visible(group.links),
      })),
    ].filter((section) => section.links.length > 0);
  }, [hiddenRoutes, t]);

  const themeLabel = theme === 'dark' ? t('nav.lightMode') : t('nav.darkMode');

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('nav.navigate')}
      tabIndex={-1}
      className="fixed inset-0 z-40 flex flex-col bg-background outline-none"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex shrink-0 items-center gap-2 bg-card px-3 py-2">
        <button
          type="button"
          onClick={onOpenPalette}
          className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-lg bg-secondary px-3 text-start text-sm text-muted-foreground"
        >
          <Search size={18} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{t('commandPalette.placeholder')}</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent"
          aria-label={t('common.close')}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6">
        {sections.map((section) => (
          <section key={section.id} className="pt-4" aria-label={section.label}>
            {section.label ? (
              <h2 className="px-1 pb-1.5 text-sm font-semibold text-muted-foreground">{section.label}</h2>
            ) : null}
            <ul className="grid grid-cols-2 gap-1.5">
              {section.links.map((link) => {
                const Icon = link.icon;
                const active = isLinkActive(link, pathname);
                return (
                  <li key={link.to} className="min-w-0">
                    <NavLink
                      to={link.target}
                      end={link.end}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex min-h-12 items-center gap-2.5 rounded-lg px-3 py-2 text-sm leading-snug',
                        active ? 'bg-selected font-medium text-interactive' : 'bg-card',
                      )}
                    >
                      {Icon ? <Icon size={18} className={cn('shrink-0', !active && 'text-muted-foreground')} aria-hidden="true" /> : null}
                      <span className="min-w-0 break-words">{t(link.labelKey || routeLabelKey(link.to), { defaultValue: link.label })}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <p className="px-1 pt-5 text-xs text-muted-foreground">{recordCountLabel}</p>
      </div>

      <div className="flex shrink-0 items-center gap-2 bg-card px-3 py-2 shadow-[0_-1px_0_hsl(var(--border))]">
        <LanguageSelect
          value={localization.locale}
          onChange={onChangeLocale}
          className="min-w-0 flex-1"
          triggerClassName="h-11"
          ariaLabel={t('settings.language')}
        />
        <button
          type="button"
          onClick={toggle}
          className="flex h-11 items-center gap-2 rounded-lg bg-secondary px-3 text-sm"
        >
          {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
          {themeLabel}
        </button>
      </div>
    </div>
  );
}

export default MobileTabBar;
