/**
 * AppShell — left navigation drawer + routed outlet.
 * Desktop shows the drawer; mobile keeps the overlay menu pattern.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Menu, ChevronRight, X, Sun, Moon, Search } from 'lucide-react';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { useTheme } from '../contexts/ThemeContext.jsx';
import { APP_PREFERENCES_EVENT, getAppPreferences } from '../lib/appPreferences.js';
import { applyDocumentLocalization, resolveLocalization } from '../lib/i18n.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { routeFallbackLabel, routeLabelKey } from '../lib/navigationLabels.js';
import { downloadBackup } from '../lib/backup.js';
import { useIsMobile } from '../lib/useIsMobile.js';
import { cn } from '../lib/utils.js';
import { NavigationDrawer } from './NavigationDrawer.jsx';
import { useKeyboardShortcuts } from '../lib/useKeyboardShortcuts.js';
import { NAV_GROUPS, NAV_PINNED, findGroupForPath, isLinkActive } from '../lib/navigationConfig.js';
import { LanguageSelect } from './LanguageSelect.jsx';
import { usePageMeta } from '../contexts/PageMetaContext.jsx';

// Loaded on demand: the palette indexes the whole nav tree, so keeping it out
// of the entry chunk defers that cost until the user actually opens it.
const CommandPalette = React.lazy(() => import('./CommandPalette.jsx'));

const DRAWER_COLLAPSED_KEY = 'app.drawer.collapsed';
const NAV_VISIBILITY_EVENT = 'cloudtreeweb:navigation-visibility';
const HELP_LINKS = {
  manual: 'https://www.macfamilytree.com/manuals/',
  tutorials: 'https://www.macfamilytree.com/videos/',
  faq: 'https://www.macfamilytree.com/faq/',
  feedback: 'https://www.macfamilytree.com/contact/',
  website: 'https://www.macfamilytree.com/',
  updates: 'https://www.macfamilytree.com/updates/',
  buyNow: 'https://www.macfamilytree.com/store/',
};

function openExternal(url) {
  try {
    window.open(url, '_blank', 'noopener,noreferrer');
  } catch {
    /* no-op */
  }
}

function execEditCommand(command) {
  const supported = document.execCommand?.(command);
  return supported;
}

function MobileMenu({ hiddenRoutes, theme, onToggleTheme, localization, onChangeLocale, statusState, recordCountLabel }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  const visiblePinned = useMemo(
    () => NAV_PINNED.filter((l) => l.to === '/' || !hiddenRoutes.has(l.to)),
    [hiddenRoutes]
  );
  const visibleGroups = useMemo(() => NAV_GROUPS.map((group) => ({
    ...group,
    links: group.links.filter((l) => !hiddenRoutes.has(l.to)),
  })).filter((g) => g.links.length > 0), [hiddenRoutes]);

  const [openGroups, setOpenGroups] = useState(() => {
    const current = findGroupForPath(location.pathname);
    return current ? { [current]: true } : {};
  });

  useEffect(() => { setOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  // Re-sync the open group on each navigation so the active group is always
  // expanded next time the sheet opens.
  useEffect(() => {
    const current = findGroupForPath(location.pathname);
    if (!current) return;
    setOpenGroups((prev) => (prev[current] ? prev : { ...prev, [current]: true }));
  }, [location.pathname]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center justify-center w-10 h-10 rounded-md border border-border bg-secondary text-secondary-foreground"
        aria-label={t('nav.mobileMenu')}
        aria-expanded={open}
      >
        <Menu size={20} />
      </button>
      {open && (
        <>
          <div
            className="fixed inset-0 z-30 bg-black/40"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            className="fixed top-0 end-0 z-40 h-full w-[min(320px,86vw)] flex flex-col bg-popover text-popover-foreground shadow-xl border-s border-border"
            style={{
              paddingTop: 'max(12px, env(safe-area-inset-top))',
              paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
            }}
          >
            <div className="flex items-center justify-between px-3 pb-2 border-b border-border">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                {t('nav.navigate')}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex items-center justify-center w-11 h-11 -me-2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label={t('common.close', { defaultValue: 'Close' })}
              >
                <X size={18} />
              </button>
            </div>

            <div
              className="flex-1 overflow-y-auto py-2"
              style={{
                // Fade the last group header into the footer so the list reads
                // as scrollable rather than hard-cropped.
                WebkitMaskImage: 'linear-gradient(to bottom, black calc(100% - 24px), transparent)',
                maskImage: 'linear-gradient(to bottom, black calc(100% - 24px), transparent)',
              }}
            >
              {/* Pinned shortcuts */}
              {visiblePinned.map((link) => (
                <MobileNavLink key={link.to} link={link} pathname={location.pathname} />
              ))}

              <div className="border-t border-border my-2" />

              {/* Grouped sections */}
              {visibleGroups.map((group) => {
                const isOpen = Boolean(openGroups[group.id]);
                const Icon = group.icon;
                const label = t(group.labelKey, { defaultValue: group.fallbackLabel });
                return (
                  <div key={group.id} className="py-0.5">
                    <button
                      type="button"
                      onClick={() => setOpenGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))}
                      className="flex items-center gap-2 w-full px-4 py-2.5 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground hover:bg-accent/50"
                      aria-expanded={isOpen}
                    >
                      {Icon && <Icon size={15} className="flex-shrink-0" />}
                      <span className="flex-1 text-start truncate">{label}</span>
                      <ChevronRight
                        size={14}
                        className="flex-shrink-0 opacity-70"
                        style={{ transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform 150ms' }}
                      />
                    </button>
                    {isOpen && (
                      <div className="pb-1">
                        {group.links.map((link) => (
                          <MobileNavLink
                            key={link.to}
                            link={link}
                            indented
                            pathname={location.pathname}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Footer: status + theme + locale (rarely-used controls live here, not the top bar) */}
            <div className="flex items-center gap-2 border-t border-border px-3 py-2 shadow-[0_-4px_8px_-4px_hsl(var(--foreground)/0.12)]">
              <div className="flex items-center gap-2 flex-1 min-w-0" title={recordCountLabel}>
                <span
                  className={cn(
                    'inline-block w-2 h-2 rounded-full flex-shrink-0',
                    statusState === 'loading' ? 'bg-muted-foreground' : statusState === 'ok' ? 'bg-success' : 'bg-destructive'
                  )}
                />
                <span className="text-xs text-muted-foreground truncate">{recordCountLabel}</span>
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                className="flex items-center justify-center w-11 h-11 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              </button>
              <LanguageSelect
                value={localization.locale}
                onChange={onChangeLocale}
                className="w-32"
                triggerClassName="h-11 ps-2 pe-8 text-xs"
                ariaLabel={t('settings.language')}
              />
            </div>
          </div>
        </>
      )}
    </>
  );
}

function MobileNavLink({ link, indented, pathname }) {
  const { t } = useTranslation();
  const Icon = link.icon;
  const label = t(routeLabelKey(link.to) || link.label, { defaultValue: link.label });
  return (
    <NavLink
      to={link.to}
      end={link.end}
      className={({ isActive }) => {
        const active = isActive || isLinkActive(link, pathname);
        return cn(
          'flex items-center gap-3 px-4 py-2.5 text-[15px]',
          indented && 'ps-10',
          active
            ? 'bg-accent text-foreground font-semibold'
            : 'text-foreground hover:bg-accent'
        );
      }}
    >
      {Icon && !indented && <Icon size={16} className="flex-shrink-0" />}
      {Icon && indented && <Icon size={15} className="flex-shrink-0 opacity-70" />}
      <span className="truncate">{label}</span>
    </NavLink>
  );
}

/**
 * The name of the current page, resolved from the route rather than from the
 * route component.
 *
 * Route components can't own this reliably: most of them return a different
 * tree while loading or when there is nothing to show, and those branches were
 * dropping the heading entirely — eleven routes had no h1 at all, two had two.
 * Naming the page from the shell means it is correct in every state.
 */
function usePageTitle() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, '') || '/';
  const key = routeLabelKey(path) || routeLabelKey(`/${path.split('/')[1] || ''}`);
  // Unlisted routes (record editors, wizards) fall back to a written name, not
  // to their URL slug — the mobile title bar shows this string to the reader.
  const fallback = routeFallbackLabel(path);
  return { title: key ? t(key, { defaultValue: fallback }) : fallback, isHome: path === '/' };
}

/**
 * The one <h1> on every page. Visually hidden on desktop, where the route's
 * own header already shows the title; on mobile the title bar renders it
 * visibly instead, so this is not mounted there.
 */
function PageHeading() {
  const { title } = usePageTitle();
  return <h1 className="sr-only">{title}</h1>;
}

export function AppShell() {
  const { t, localization: liveLocalization, setLocale } = useTranslation();
  const { hasData, summary, loading } = useDatabaseStatus();
  const { theme, toggle } = useTheme();
  const modal = useModal();
  const isMobile = useIsMobile();
  const { title: pageTitle, isHome } = usePageTitle();
  const pageMeta = usePageMeta();
  const navigate = useNavigate();
  const [preferences, setPreferences] = useState(null);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(DRAWER_COLLAPSED_KEY) === '1'; } catch { return false; }
  });
  const [navigationHidden, setNavigationHidden] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useKeyboardShortcuts({
    'ctrl+n': () => {
      // Non-destructive: /welcome saves the current tree to the library
      // (via startNewTree) before creating a new one. No confirm needed.
      navigate('/welcome');
    },
    'ctrl+o': () => navigate('/backup?focus=restore-backup'),
    'ctrl+s': async () => {
      await downloadBackup();
      modal.toast('Backup downloaded.', { kind: 'success' });
    },
    'ctrl+w': () => navigate('/'),
    'ctrl+shift+w': () => navigate('/'),
    'ctrl+,': () => navigate('/settings'),
    'ctrl+q': () => window.location.reload(),
    'ctrl+f': () => navigate('/search'),
    'ctrl+shift+f': () => navigate('/search-and-replace'),
    'ctrl+[': () => window.history.back(),
    'ctrl+]': () => window.history.forward(),
    'ctrl+arrowleft': () => window.history.back(),
    'ctrl+arrowright': () => window.history.forward(),
    'ctrl+p': () => window.print(),
    'ctrl+z': () => execEditCommand('undo'),
    'ctrl+shift+z': () => execEditCommand('redo'),
    'ctrl+y': () => execEditCommand('redo'),
    'ctrl+x': () => execEditCommand('cut'),
    'ctrl+c': () => execEditCommand('copy'),
    'ctrl+v': () => execEditCommand('paste'),
    'delete': () => execEditCommand('delete'),
    'backspace': () => execEditCommand('delete'),
    'ctrl+a': () => execEditCommand('selectAll'),
    'g t': () => navigate('/tree'),
    'g p': () => navigate('/persons'),
    'g c': () => navigate('/charts'),
    'g s': () => navigate('/search'),
    'g b': () => navigate('/bookmarks'),
    'g r': () => navigate('/reports'),
    'g ,': () => navigate('/settings'),
    'ctrl+e': () => navigate('/settings/edit-controllers'),
    'ctrl+1': () => navigate('/'),
    'ctrl+shift+1': () => openExternal(HELP_LINKS.manual),
    'ctrl+shift+2': () => openExternal(HELP_LINKS.tutorials),
    'ctrl+shift+3': () => openExternal(HELP_LINKS.faq),
    'ctrl+shift+4': () => openExternal(HELP_LINKS.feedback),
    'ctrl+shift+5': () => openExternal(HELP_LINKS.website),
    'ctrl+shift+6': () => openExternal(HELP_LINKS.updates),
    'ctrl+shift+7': () => openExternal(HELP_LINKS.buyNow),
    '?': () => openExternal(HELP_LINKS.manual),
  });

  useEffect(() => {
    let cancelled = false;
    getAppPreferences().then((next) => {
      if (!cancelled) {
        setPreferences(next);
        applyDocumentLocalization(next.localization);
      }
    });
    const onPreferences = (event) => {
      setPreferences(event.detail);
      applyDocumentLocalization(event.detail?.localization);
    };
    window.addEventListener(APP_PREFERENCES_EVENT, onPreferences);
    return () => {
      cancelled = true;
      window.removeEventListener(APP_PREFERENCES_EVENT, onPreferences);
    };
  }, []);

  useEffect(() => {
    try { localStorage.setItem(DRAWER_COLLAPSED_KEY, collapsed ? '1' : '0'); } catch {}
  }, [collapsed]);

  // ⌘K/Ctrl+K used to live inside CommandPalette, but the palette is now
  // lazy-mounted only while open — so the shell owns the shortcut. Unlike
  // useKeyboardShortcuts, this listener fires even when an input has focus,
  // matching the palette's original behavior. While the palette is open its
  // own listener also handles the key; both resolve to "closed", so the
  // double-fire is harmless.
  useEffect(() => {
    const onKey = (event) => {
      if ((event.metaKey || event.ctrlKey) && (event.key === 'k' || event.key === 'K')) {
        event.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onNavigationVisibility = (event) => {
      setNavigationHidden(Boolean(event.detail?.hidden));
    };
    window.addEventListener(NAV_VISIBILITY_EVENT, onNavigationVisibility);
    return () => window.removeEventListener(NAV_VISIBILITY_EVENT, onNavigationVisibility);
  }, []);

  const localization = liveLocalization || resolveLocalization(preferences?.localization);
  const recordCountLabel = loading
    ? t('common.loading')
    : hasData
      ? t('common.records', { count: summary?.total || 0 })
      : t('common.noData');
  const statusState = loading ? 'loading' : hasData ? 'ok' : 'empty';
  const hiddenRoutes = new Set(preferences?.functions?.hidden || []);
  const emphasizedRoutes = new Set(preferences?.functions?.emphasized || []);

  const palette = paletteOpen ? (
    <React.Suspense fallback={null}>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </React.Suspense>
  ) : null;

  if (isMobile) {
    return (
      <div className="flex flex-col h-screen bg-background text-foreground" lang={localization.locale} dir={localization.direction}>
        {palette}
        <header
          className="flex items-center gap-3 px-4 min-h-12 border-b border-border bg-card flex-shrink-0"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          {/* The page name, not the product name. Every route also draws its
              own title, so a static brand here meant the phone spent two rows
              of a small screen saying where you are. Home keeps the brand —
              it has no more specific name to show. */}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-bold text-foreground">
              {isHome ? 'CloudTreeWeb' : pageTitle}
            </h1>
            {pageMeta ? (
              <p className="truncate text-xs text-muted-foreground">{pageMeta}</p>
            ) : null}
          </div>
          <span
            className={cn(
              'inline-block w-2 h-2 rounded-full shrink-0',
              statusState === 'loading' ? 'bg-muted-foreground' : statusState === 'ok' ? 'bg-success' : 'bg-destructive'
            )}
            title={recordCountLabel}
          />
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex shrink-0 items-center justify-center w-10 h-10 rounded-md border border-border bg-secondary text-secondary-foreground"
            aria-label={t('commandPalette.ariaLabel', { defaultValue: 'Search commands' })}
          >
            <Search size={20} />
          </button>
          <div>
            <MobileMenu
              hiddenRoutes={hiddenRoutes}
              theme={theme}
              onToggleTheme={toggle}
              localization={localization}
              onChangeLocale={setLocale}
              statusState={statusState}
              recordCountLabel={recordCountLabel}
            />
          </div>
        </header>
        <main className="flex-1 relative overflow-hidden">
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-background text-foreground" lang={localization.locale} dir={localization.direction}>
      {palette}
      {!navigationHidden && (
      <NavigationDrawer
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((v) => !v)}
        hiddenRoutes={hiddenRoutes}
        emphasizedRoutes={emphasizedRoutes}
        recordCountLabel={recordCountLabel}
        statusState={statusState}
        onOpenPalette={() => setPaletteOpen(true)}
      />
      )}
      <main className="flex-1 relative overflow-hidden min-w-0">
        <PageHeading />
        <Outlet />
      </main>
    </div>
  );
}

export default AppShell;
