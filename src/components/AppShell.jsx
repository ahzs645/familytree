/**
 * AppShell — navigation + routed outlet. Desktop puts the drawer beside the
 * page; a phone gets a title bar and a tab bar (MobileNavigation.jsx).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { APP_PREFERENCES_EVENT, getAppPreferences } from '../lib/appPreferences.js';
import { applyDocumentLocalization, resolveLocalization } from '../lib/i18n.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { routeFallbackLabel, routeLabelKey } from '../lib/navigationLabels.js';
import { downloadBackup } from '../lib/backup.js';
import { useIsMobile } from '../lib/useIsMobile.js';
import { MobileTabBar } from './MobileNavigation.jsx';
import { NavigationDrawer } from './NavigationDrawer.jsx';
import { RouteTabs, visibleTabs } from './RouteTabs.jsx';
import { TreeSwitcher } from './TreeSwitcher.jsx';
import { useKeyboardShortcuts } from '../lib/useKeyboardShortcuts.js';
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
  const modal = useModal();
  const isMobile = useIsMobile();
  const { title: pageTitle, isHome } = usePageTitle();
  const pageMeta = usePageMeta();
  const pathname = useLocation().pathname.replace(/\/+$/, '') || '/';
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
      modal.toast(t('backupPage.downloaded'), { kind: 'success' });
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
  const hiddenRoutes = useMemo(() => new Set(preferences?.functions?.hidden || []), [preferences]);
  const routeTabs = useMemo(() => visibleTabs(pathname, hiddenRoutes), [pathname, hiddenRoutes]);
  const emphasizedRoutes = new Set(preferences?.functions?.emphasized || []);

  const palette = paletteOpen ? (
    <React.Suspense fallback={null}>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </React.Suspense>
  ) : null;

  if (isMobile) {
    return (
      <div className="flex h-dvh flex-col bg-background text-foreground" lang={localization.locale} dir={localization.direction}>
        {palette}
        <header
          className="flex min-h-12 shrink-0 items-center gap-3 bg-card px-4"
          style={{ paddingTop: 'env(safe-area-inset-top)' }}
        >
          {/* The page name, not the product name: every tab says where you are.
              Home has no more specific name, so it shows which tree is open and
              doubles as the switcher. */}
          {isHome ? (
            <>
              <h1 className="sr-only">{pageTitle}</h1>
              <TreeSwitcher />
            </>
          ) : routeTabs.length ? (
            <>
              <h1 className="sr-only">{pageTitle}</h1>
              <RouteTabs tabs={routeTabs} label={pageTitle} className="-mx-3 flex-1" />
            </>
          ) : (
            <div className="min-w-0 flex-1 py-1.5">
              <h1 className="truncate text-base font-semibold">{pageTitle}</h1>
              {pageMeta ? <p className="truncate text-xs text-muted-foreground">{pageMeta}</p> : null}
            </div>
          )}
        </header>
        <main className="relative min-h-0 flex-1 overflow-hidden">
          <Outlet />
        </main>
        <MobileTabBar
          hiddenRoutes={hiddenRoutes}
          localization={localization}
          onChangeLocale={setLocale}
          onOpenPalette={() => setPaletteOpen(true)}
          recordCountLabel={recordCountLabel}
        />
      </div>
    );
  }

  return (
    <div className="flex h-dvh bg-background text-foreground" lang={localization.locale} dir={localization.direction}>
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
      <main className="flex min-w-0 flex-1 flex-col">
        <PageHeading />
        {routeTabs.length && !navigationHidden ? (
          <RouteTabs tabs={routeTabs} label={pageTitle} className="px-4 pt-3" />
        ) : null}
        <div className="relative min-h-0 flex-1 overflow-hidden"><Outlet /></div>
      </main>
    </div>
  );
}

export default AppShell;
