/**
 * The editor's record-action rail.
 *
 * This used to render everything `contextualActions()` returns — twenty-plus
 * links in four permanently-expanded groups (VIEWS / CHARTS / REPORTS /
 * CHECKS & SEARCH) inside a fixed column on every editor screen. Most of it
 * was the app's own navigation restated: eight chart types are the /charts
 * type picker, two report types are the /reports picker, and both sections are
 * one click away in the sidebar. The one entry that is genuinely about the
 * record in front of you — "Find Duplicates for This Record" — sat fourteenth.
 *
 * So the rail is now tiered by what an entry actually does:
 *
 *   RECORD_ACTIONS  act on this record (duplicate scan, plausibility check,
 *                   web search for this person). These are the rail's reason
 *                   to exist, so they lead, unlabelled under the card title.
 *   SCOPED_VIEWS    other app sections that open *focused on this record*.
 *                   Kept, but under a heading that says so, because "Timeline"
 *                   on its own reads like the sidebar entry.
 *   overflow        the chart and report variants. Still reachable — each is a
 *                   real deep link — but behind one closed disclosure instead
 *                   of ten permanent rows.
 *
 * Group membership is by action id, so `contextualActions()` stays the single
 * source of hrefs; anything it grows that isn't classified here lands in the
 * overflow rather than disappearing.
 */
import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Button, buttonClasses } from '../ui/Button.jsx';
import { cn } from '../../lib/utils.js';
import { contextualActions } from '../../lib/contextualActions.js';

/** Acts on this record. */
const RECORD_ACTIONS = ['duplicates', 'plausibility', 'webSearch'];
/** Opens another part of the app, focused on this record. */
const SCOPED_VIEWS = ['interactiveTree', 'timeline', 'map'];

// A rail row: full width, wrapping, start-aligned. Buttons are nowrap and
// fixed-height by default, which truncates "Find Duplicates for This Record".
const ROW_CLASS = 'w-full justify-start whitespace-normal text-start h-auto min-h-8 py-1.5 leading-snug';

function useRailGroups({ personId, familyId, recordType, recordId }) {
  return useMemo(() => {
    const groups = contextualActions({ personId, familyId, recordType, recordId });
    const byId = new Map();
    for (const group of groups) {
      for (const action of group.actions) byId.set(action.id, { ...action, groupId: group.id });
    }
    const take = (ids) => ids.map((id) => byId.get(id)).filter(Boolean);
    const primary = take(RECORD_ACTIONS);
    const scoped = take(SCOPED_VIEWS);
    const claimed = new Set([...RECORD_ACTIONS, ...SCOPED_VIEWS]);
    // Whatever is left keeps its original grouping inside the overflow, so the
    // CHARTS / REPORTS headings still orient the reader once it is open.
    const overflow = groups
      .map((group) => ({ id: group.id, actions: group.actions.filter((action) => !claimed.has(action.id)) }))
      .filter((group) => group.actions.length > 0);
    return { primary, scoped, overflow };
  }, [familyId, personId, recordId, recordType]);
}

export function ContextualActionRail({ personId = '', familyId = '', recordType = '', recordId = '', onNavigate }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { primary, scoped, overflow } = useRailGroups({ personId, familyId, recordType, recordId });
  const open = (href) => (onNavigate ? onNavigate(href) : navigate(href));

  // Nothing record-scoped to offer (e.g. a family with no partners yet) — the
  // rail used to render an empty titled card in that case.
  if (!primary.length && !scoped.length && !overflow.length) return null;

  const row = (action) => (
    <Button
      key={action.id}
      variant="ghost"
      size="sm"
      className={ROW_CLASS}
      onClick={() => open(action.href)}
    >
      {t(`contextActions.action.${action.id}`)}
    </Button>
  );

  const content = (
    <div className="grid gap-3">
      {primary.length > 0 && <div className="grid gap-0.5">{primary.map(row)}</div>}

      {scoped.length > 0 && (
        <section className="grid gap-0.5 border-t border-border pt-3">
          <h3 className="mb-0.5 px-2.5 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('contextActions.group.openIn', { defaultValue: 'Open This Record In' })}
          </h3>
          {scoped.map(row)}
        </section>
      )}

      {overflow.length > 0 && (
        // Named groups throughout: this disclosure nests inside the phone one
        // below, and a bare `group-open:` matches *any* open `.group` ancestor,
        // so the closed overflow's chevron would swing open with the card.
        <details className="group/more border-t border-border pt-3">
          <summary
            className={cn(
              buttonClasses({ variant: 'ghost', size: 'sm', className: ROW_CLASS }),
              'list-none [&::-webkit-details-marker]:hidden',
            )}
          >
            <ChevronRight
              size={14}
              aria-hidden="true"
              className="shrink-0 text-muted-foreground transition-transform duration-150 group-open/more:rotate-90"
            />
            {t('contextActions.more', { defaultValue: 'More charts & reports' })}
          </summary>
          <div className="mt-1.5 grid gap-2.5">
            {overflow.map((group) => (
              <section key={group.id} className="grid gap-0.5">
                <h3 className="px-2.5 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t(`contextActions.group.${group.id}`)}
                </h3>
                {group.actions.map(row)}
              </section>
            ))}
          </div>
        </details>
      )}
    </div>
  );

  return (
    <div className="order-first lg:order-2">
      <aside className="hidden h-fit rounded-lg border border-border bg-card p-3 lg:sticky lg:top-4 lg:block" aria-label={t('contextActions.title')}>
        <h2 className="mb-2 px-2.5 text-sm font-semibold">{t('contextActions.title')}</h2>
        {content}
      </aside>
      {/* Phone: the same card as a disclosure. It opened onto a tall, mostly
          empty column of link text before; the content above is what changed,
          not the pattern. */}
      <details className="group/rail mb-4 rounded-lg border border-border bg-card p-3 lg:hidden">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <ChevronRight
            size={16}
            aria-hidden="true"
            className="shrink-0 text-muted-foreground transition-transform duration-150 group-open/rail:rotate-90"
          />
          {t('contextActions.title')}
        </summary>
        <div className="mt-3">{content}</div>
      </details>
    </div>
  );
}

/**
 * The single record-scoped action on its own, for editors that have no rail
 * (Places, Sources — they put it in their detail toolbar). Props are load
 * bearing for those call sites; do not rename them.
 */
export function DuplicateRecordAction({ recordType, recordId, onNavigate }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const href = useMemo(() => (
    recordId
      ? contextualActions({ recordType, recordId })
        .flatMap((group) => group.actions)
        .find((action) => action.id === 'duplicates')?.href
      : undefined
  ), [recordId, recordType]);
  if (!href) return null;
  return (
    <Button variant="secondary" size="sm" onClick={() => (onNavigate ? onNavigate(href) : navigate(href))}>
      {t('contextActions.action.duplicates')}
    </Button>
  );
}

export default ContextualActionRail;
