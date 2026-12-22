/**
 * Desktop sidebar: the tree switcher, search, then every section with its links
 * in view. Collapses to a 56px strip of icons.
 *
 * Rows declare the 32px compact height (Button `sm`) instead of deriving it
 * from padding, so nothing drifts off that rung.
 */
import React, { useMemo } from 'react';
import { NavLink, useLocation } from 'react-router';
import { ChevronLeft, ChevronRight, Sun, Moon, Search } from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext.jsx';
import { cn } from '../lib/utils.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { routeLabelKey } from '../lib/navigationLabels.js';
import { NAV_PINNED, NAV_GROUPS, isLinkActive, visibleNavLinks } from '../lib/navigationConfig.js';
import { LanguageSelect } from './LanguageSelect.jsx';
import { TreeSwitcher } from './TreeSwitcher.jsx';

export function NavigationDrawer({
  collapsed,
  onToggleCollapsed,
  hiddenRoutes,
  emphasizedRoutes,
  recordCountLabel,
  statusState,
  onOpenPalette,
}) {
  const { t, localization, setLocale } = useTranslation();
  const { theme, toggle } = useTheme();
  const location = useLocation();

  const sections = useMemo(() => [
    { id: 'pinned', links: visibleNavLinks(NAV_PINNED, hiddenRoutes) },
    ...NAV_GROUPS.map((group) => ({ ...group, links: visibleNavLinks(group.links, hiddenRoutes) })),
  ].filter((section) => section.links.length > 0), [hiddenRoutes]);

  const width = collapsed ? 56 : 240;

  return (
    <aside
      className="flex flex-col flex-shrink-0 border-e border-border bg-background text-foreground overflow-hidden"
      style={{ width, transition: 'width 200ms ease' }}
      aria-label={t('nav.primary')}
    >
      {/* Brand + collapse toggle */}
      <div
        className="flex items-center gap-2 px-2 pt-3 pb-1"
        style={{ paddingTop: 'calc(env(safe-area-inset-top) + 12px)' }}
      >
        {!collapsed && (
          <div className="flex items-center flex-1 min-w-0 px-1">
            <span className="text-sm font-semibold truncate">CloudTreeWeb</span>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapsed}
          className={cn(
            'flex items-center justify-center w-8 h-8 rounded text-muted-foreground hover:bg-accent hover:text-foreground',
            collapsed && 'mx-auto'
          )}
          title={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
          aria-label={collapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
        >
          {collapsed
            ? (localization.direction === 'rtl' ? <ChevronLeft size={16} /> : <ChevronRight size={16} />)
            : (localization.direction === 'rtl' ? <ChevronRight size={16} /> : <ChevronLeft size={16} />)}
        </button>
      </div>

      {/* Current tree + switcher dropdown */}
      <div className={cn(collapsed ? 'px-1.5 py-2 flex justify-center' : 'px-2 py-2')}>
        <TreeSwitcher collapsed={collapsed} />
      </div>

      {/* Command palette trigger (⌘K) */}
      {onOpenPalette && (
        <div className={cn('px-2 pt-2', collapsed && 'px-0')}>
          <button
            type="button"
            onClick={onOpenPalette}
            className={cn(
              'flex items-center rounded-md bg-secondary text-muted-foreground hover:bg-accent hover:text-foreground transition-colors',
              collapsed
                ? 'justify-center w-8 h-8 mx-auto'
                : 'gap-2 w-full h-8 px-2'
            )}
            title={t('commandPalette.ariaLabel', { defaultValue: 'Search commands' })}
            aria-label={t('commandPalette.ariaLabel', { defaultValue: 'Search commands' })}
          >
            <Search size={15} className="flex-shrink-0" />
            {!collapsed && (
              <>
                <span className="flex-1 text-start text-[13px] truncate">
                  {t('commandPalette.placeholder')}
                </span>
                <kbd className="text-2xs font-medium">⌘K</kbd>
              </>
            )}
          </button>
        </div>
      )}

      {/* Scrollable nav */}
      <div className="flex-1 overflow-y-auto overflow-x-hidden py-2">
        {sections.map((section) => (
          <div key={section.id} className={cn(section.labelKey && 'pt-3')}>
            {section.labelKey && !collapsed ? (
              <h2 className="px-3 pb-1 text-xs font-medium text-muted-foreground">
                {t(section.labelKey, { defaultValue: section.fallbackLabel })}
              </h2>
            ) : null}
            {section.links.map((link) => (
              <NavItem
                key={link.to}
                link={link}
                collapsed={collapsed}
                emphasized={emphasizedRoutes.has(link.to)}
                pathname={location.pathname}
              />
            ))}
          </div>
        ))}
      </div>

      {/* Footer: status + theme + locale. The top shadow signals the nav list
          above can scroll; the record count gets its own line so the locale
          <select> can't crowd it into a "6585 re…" truncation. */}
      {collapsed ? (
        <div className="flex flex-col items-center gap-2 px-0 py-2 shadow-[0_-1px_0_hsl(var(--border))]">
          <span
            className={cn(
              'inline-block w-2 h-2 rounded-full flex-shrink-0',
              statusState === 'loading' ? 'bg-muted-foreground' : statusState === 'ok' ? 'bg-success' : 'bg-destructive'
            )}
            title={recordCountLabel}
          />
          <button
            type="button"
            onClick={toggle}
            className="flex items-center justify-center w-8 h-8 rounded text-muted-foreground hover:bg-accent hover:text-foreground"
            title={theme === 'dark' ? t('nav.lightMode') : t('nav.darkMode')}
            aria-label={theme === 'dark' ? t('nav.lightMode') : t('nav.darkMode')}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 px-2 py-2 shadow-[0_-1px_0_hsl(var(--border))]">
          <div className="flex items-center gap-2 min-w-0 px-2" title={recordCountLabel}>
            <span
              className={cn(
                'inline-block w-2 h-2 rounded-full flex-shrink-0',
                statusState === 'loading' ? 'bg-muted-foreground' : statusState === 'ok' ? 'bg-success' : 'bg-destructive'
              )}
            />
            <span className="text-xs text-muted-foreground truncate">{recordCountLabel}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggle}
              className="flex items-center justify-center w-8 h-8 rounded text-muted-foreground hover:bg-accent hover:text-foreground flex-shrink-0"
              title={theme === 'dark' ? t('nav.lightMode') : t('nav.darkMode')}
              aria-label={theme === 'dark' ? t('nav.lightMode') : t('nav.darkMode')}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            <LanguageSelect
              value={localization.locale}
              onChange={setLocale}
              className="flex-1 min-w-0"
              triggerClassName="h-8 rounded ps-1.5 pe-7 text-xs"
              ariaLabel={t('settings.language')}
            />
          </div>
        </div>
      )}
    </aside>
  );
}

function NavItem({ link, collapsed, emphasized, pathname }) {
  const { t } = useTranslation();
  const Icon = link.icon;
  const label = t(link.labelKey || routeLabelKey(link.to), { defaultValue: link.label });
  const active = isLinkActive(link, pathname);
  return (
    <NavLink
      to={link.target}
      end={link.end}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'mx-1 flex h-8 items-center gap-2.5 rounded-lg px-2 text-sm transition-colors',
        collapsed && 'justify-center',
        active
          ? 'bg-selected font-medium text-interactive'
          : emphasized
            ? 'text-foreground hover:bg-accent'
            : 'text-muted-foreground hover:bg-accent hover:text-foreground',
      )}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
    >
      {Icon && <Icon size={16} className="shrink-0" aria-hidden="true" />}
      {!collapsed && <span className="truncate">{label}</span>}
    </NavLink>
  );
}

export default NavigationDrawer;
