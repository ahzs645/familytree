import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { cn } from '../../lib/utils.js';

export function ScopeFilterSelect({
  value,
  onChange,
  scopes,
  loading = false,
  error = '',
  label,
  className = '',
}) {
  const { t } = useTranslation();
  const resolvedLabel = label || t('smartScopes.smartFilter');
  return (
    // min-w-0 / max-w-full / w-full: a select is as wide as its longest option
    // unless told otherwise, and smart filters have long names. Without them it
    // ran under the next pane on desktop and off the edge of a phone.
    <label className={cn('flex min-w-0 max-w-full items-center gap-2', className)}>
      <span className="shrink-0 text-xs text-muted-foreground">{resolvedLabel}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={loading}
        className="h-10 w-full min-w-0 max-w-full truncate rounded-md border border-transparent bg-secondary px-3 text-sm text-foreground outline-none hover:bg-accent focus:border-primary disabled:opacity-60"
      >
        <option value="">{loading ? t('smartScopes.loading') : t('smartScopes.allRecords')}</option>
        {(scopes || []).map((scope) => {
          // Smart scopes have stable IDs (e.g. "persons-with-photo"); for
          // built-ins, look up the translation. Falls back to the bundled
          // English label for imported/custom scopes whose IDs aren't known.
          const localized = t(`smartScopes.${scope.id}`, { defaultValue: scope.label || scope.id });
          const suffix = scope.executable === false ? t('smartScopes.preservedOnly') : '';
          return (
            <option key={scope.id} value={scope.id} disabled={scope.executable === false}>
              {localized}{suffix}
            </option>
          );
        })}
      </select>
      {error ? <span className="text-xs text-destructive-text">{error}</span> : null}
    </label>
  );
}

export default ScopeFilterSelect;
