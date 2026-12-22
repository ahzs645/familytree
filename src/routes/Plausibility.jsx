/**
 * Plausibility — dates and ages that can hardly be right.
 */
import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ChevronRight, CircleCheck, SearchX } from 'lucide-react';
import { runPlausibilityChecks, plausibilityText } from '../lib/plausibility.js';
import { getAppPreferences } from '../lib/appPreferences.js';
import { formatInteger } from '../lib/i18n.js';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { FiltersMenu } from '../components/lists/FiltersMenu.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';

const SEVERITIES = ['high', 'medium', 'low'];

export default function Plausibility() {
  const { t, localization } = useTranslation();
  const [warnings, setWarnings] = useState(null);
  const [severity, setSeverity] = useState('');
  const [rule, setRule] = useState('');
  const [searchParams] = useSearchParams();
  const recordId = searchParams.get('recordId') || '';
  const kind = searchParams.get('kind') || '';

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const prefs = await getAppPreferences();
      const all = await runPlausibilityChecks(prefs.plausibility);
      if (cancelled) return;
      setWarnings(recordId
        ? all.filter((warning) => warning.recordName === recordId && (!kind || warning.recordType === kind))
        : all);
    })();
    return () => { cancelled = true; };
  }, [kind, recordId]);

  const num = (value) => formatInteger(value, localization);
  const shown = (warnings || []).filter((item) => (!severity || item.severity === severity) && (!rule || item.rule === rule));
  const rules = [...new Set((warnings || []).map((item) => item.rule))];
  const clear = () => { setSeverity(''); setRule(''); };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('nav.plausibility')}
        summary={warnings ? t('plausibility.count', { count: shown.length, formatted: num(shown.length) }) : null}
        actions={warnings?.length ? (
          <FiltersMenu showLabel activeCount={Number(Boolean(severity)) + Number(Boolean(rule))} onReset={clear}>
            <label>
              <span className="text-xs text-muted-foreground">{t('plausibility.severityLabel')}</span>
              <Select
                value={severity}
                onChange={setSeverity}
                ariaLabel={t('plausibility.severityLabel')}
                options={[
                  { value: '', label: t('common.all') },
                  ...SEVERITIES.map((id) => ({ value: id, label: t(`plausibility.severity.${id}`) })),
                ]}
              />
            </label>
            <label>
              <span className="text-xs text-muted-foreground">{t('plausibility.ruleLabel')}</span>
              <Select
                value={rule}
                onChange={setRule}
                ariaLabel={t('plausibility.ruleLabel')}
                options={[{ value: '', label: t('common.all') }, ...rules.map((id) => ({ value: id, label: t(`plausibility.rule.${id}`) }))]}
              />
            </label>
          </FiltersMenu>
        ) : null}
      />
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
        {warnings == null ? <p className="py-8 text-sm text-muted-foreground">{t('plausibility.checking')}</p> : null}
        {warnings?.length === 0 ? (
          <EmptyState
            icon={CircleCheck}
            title={t('plausibility.empty.title')}
            description={t('plausibility.empty.body')}
            action={recordId ? { label: t('plausibility.empty.checkAll'), to: '/plausibility' } : null}
          />
        ) : null}
        {warnings?.length > 0 && shown.length === 0 ? (
          <EmptyState icon={SearchX} title={t('plausibility.empty.filtered')} action={{ label: t('common.clear'), onClick: clear }} />
        ) : null}
        {SEVERITIES.map((level) => {
          const items = shown.filter((item) => item.severity === level);
          if (!items.length) return null;
          return (
            <section key={level} className="mb-6">
              <h3 className="mb-2 flex items-baseline gap-2 text-base font-semibold">
                {t(`plausibility.severity.${level}`)}
                <span className="text-sm font-normal text-muted-foreground">{num(items.length)}</span>
              </h3>
              <ul className="overflow-hidden rounded-xl bg-card">
                {items.map((item, index) => (
                  <li key={`${item.id}-${index}`} className="border-b border-border last:border-b-0">
                    <Link
                      to={`/${item.recordType === 'Family' ? 'family' : 'person'}/${encodeURIComponent(item.recordName)}`}
                      className="flex min-h-11 items-center gap-3 px-4 py-2.5 hover:bg-accent"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium"><bdi>{item.details.name}</bdi></span>
                        <span className="block text-sm text-muted-foreground">{plausibilityText(item, localization)}</span>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground rtl:rotate-180" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
