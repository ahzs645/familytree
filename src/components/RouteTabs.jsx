import React, { useEffect, useRef } from 'react';
import { NavLink } from 'react-router';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { routeFallbackLabel, routeLabelKey } from '../lib/navigationLabels.js';
import { tabSetForPath } from '../lib/navigationConfig.js';
import { cn } from '../lib/utils.js';

/** The routes to switch between on `pathname`, or [] when it stands alone. */
export function visibleTabs(pathname, hiddenRoutes) {
  const set = tabSetForPath(pathname);
  const routes = set ? set.routes.filter((route) => route === pathname || !hiddenRoutes.has(route)) : [];
  return routes.length > 1 ? routes : [];
}

/**
 * The tab row for screens that share one sidebar link (TAB_SETS). Drawn by the
 * shell, so a page never has to know which siblings it has: above the page on
 * desktop, in the app bar on a phone.
 */
export function RouteTabs({ tabs, label, className }) {
  const { t } = useTranslation();
  const rowRef = useRef(null);

  // A selected tab off the edge of a phone would leave the page unnamed.
  useEffect(() => {
    rowRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [tabs]);

  return (
    <nav
      ref={rowRef}
      aria-label={label}
      className={cn('flex min-w-0 shrink-0 gap-1 overflow-x-auto [scrollbar-width:none]', className)}
    >
      {tabs.map((route) => (
        <NavLink
          key={route}
          to={route}
          className={({ isActive }) => cn(
            'flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-sm max-md:h-11',
            isActive ? 'bg-selected font-medium text-interactive' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          {t(routeLabelKey(route), { defaultValue: routeFallbackLabel(route) })}
        </NavLink>
      ))}
    </nav>
  );
}

export default RouteTabs;
