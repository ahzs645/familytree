import React from 'react';
import { Search } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { PageHeader } from '../ui/PageHeader.jsx';
import { useSetPageMeta } from '../../contexts/PageMetaContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatInteger, getCurrentLocalization } from '../../lib/i18n.js';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { cn } from '../../lib/utils.js';

/** "12 of 282", or "282 entries" when nothing is held back. */
export function listSummary(t, shown, total, localization = getCurrentLocalization()) {
  if (total == null || shown === total) {
    return t('lists.entries', { count: shown, shown: formatInteger(shown, localization) });
  }
  return t('lists.shownOfTotal', {
    shown: formatInteger(shown, localization),
    total: formatInteger(total, localization),
  });
}

export function ListSearch({ value, onChange, label, className }) {
  const { t } = useTranslation();
  const resolvedLabel = label || t('common.search');
  return (
    <div className={cn('relative min-w-0 flex-1', className)}>
      <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={resolvedLabel}
        aria-label={resolvedLabel}
        className="ps-9 [unicode-bidi:plaintext]"
      />
    </div>
  );
}

/** The page's one filled button. Icon-only on a phone, where it shares the search row. */
export function PrimaryAction({ action }) {
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  if (!action) return null;
  if (React.isValidElement(action)) return action;
  const { label, icon: Icon, onClick, to, disabled } = action;
  const iconOnly = isMobile && Icon;
  return (
    <Button
      variant="primary"
      size={iconOnly ? 'icon' : 'sm'}
      className={iconOnly ? 'h-10 w-10' : 'h-10 fine:h-8'}
      onClick={to ? () => navigate(to) : onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
    >
      {Icon ? <Icon size={iconOnly ? 18 : 15} aria-hidden="true" /> : null}
      {iconOnly ? null : label}
    </Button>
  );
}

/**
 * The top of a list page. On desktop that is the page header: name, count, the
 * search field (when the list below does not carry its own) and the controls.
 * On a phone the app bar already names and counts the page, so one row of
 * search and controls is all there is.
 */
export function ListHeader({ title, summary, search = null, filters = null, menu = null, primaryAction = null, className }) {
  const isMobile = useIsMobile();
  if (isMobile) return <MobileListHeader summary={summary} search={search} filters={filters} menu={menu} primaryAction={primaryAction} className={className} />;
  return (
    <PageHeader
      title={title}
      summary={summary}
      className={className}
      actions={filters || menu || primaryAction ? (
        <>
          {filters}
          {menu}
          <PrimaryAction action={primaryAction} />
        </>
      ) : null}
    >
      {search ? <div className="flex min-w-0 max-w-sm flex-1">{search}</div> : null}
    </PageHeader>
  );
}

function MobileListHeader({ summary, search, filters, menu, primaryAction, className }) {
  useSetPageMeta(typeof summary === 'string' ? summary : null);
  if (!search && !filters && !menu && !primaryAction) return null;
  return (
    <div className={cn('flex shrink-0 items-center gap-2 px-4 py-2', className)}>
      {search || <div className="flex-1" />}
      {filters}
      {menu}
      <PrimaryAction action={primaryAction} />
    </div>
  );
}

/** The two lines of a list row: a name, and what tells it apart. */
export function ListRowText({ title, meta = null, trailing = null }) {
  const parts = (Array.isArray(meta) ? meta : [meta]).filter((part) => part != null && part !== '' && part !== false);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-foreground"><bdi>{title}</bdi></div>
        {parts.length ? (
          <div className="truncate text-xs text-muted-foreground">
            {parts.map((part, index) => (
              <React.Fragment key={index}>
                {index > 0 ? <span aria-hidden="true"> · </span> : null}
                <bdi>{part}</bdi>
              </React.Fragment>
            ))}
          </div>
        ) : null}
      </div>
      {trailing}
    </div>
  );
}
