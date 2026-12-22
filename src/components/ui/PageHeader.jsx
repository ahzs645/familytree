import React from 'react';
import { useLocation } from 'react-router';
import { useSetPageMeta } from '../../contexts/PageMetaContext.jsx';
import { tabSetForPath } from '../../lib/navigationConfig.js';
import { cn } from '../../lib/utils.js';
import { PageTitle } from './PageTitle.jsx';

/**
 * The top of every page: its name, one line about it, and what you can do.
 *
 *   title    the page's name. Not drawn where something above already says it:
 *            on a phone (the app bar) and on a page that is one tab of a set
 *            (the selected tab).
 *   summary  short and factual, usually a count ("282 of 282"). On a phone it
 *            moves up into the app bar.
 *   actions  the page's buttons, the primary one last.
 *   children the controls that act on the content below — a search field, the
 *            Filters button. They share the row and wrap under it when narrow.
 */
export function PageHeader({ title, summary, actions, children, className }) {
  const { pathname } = useLocation();
  const inTabSet = Boolean(tabSetForPath(pathname));
  useSetPageMeta(typeof summary === 'string' ? summary : null);
  const empty = inTabSet && !summary && !actions && !children;
  return (
    <header
      className={cn(
        'flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 md:px-6 md:py-3',
        // Nothing left to show on a phone: do not leave an empty strip.
        !actions && !children && 'max-md:hidden',
        empty && 'hidden',
        className,
      )}
    >
      {inTabSet && !summary ? null : (
        <div className="hidden min-w-0 items-baseline gap-2.5 md:flex">
          {inTabSet ? null : <PageTitle className="truncate text-xl font-semibold">{title}</PageTitle>}
          {summary ? <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{summary}</span> : null}
        </div>
      )}
      {children ? <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div> : null}
      {actions ? <div className="ms-auto flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export default PageHeader;
