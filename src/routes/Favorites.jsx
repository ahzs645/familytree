/** Favorites: pages worth keeping at hand. Bookmarked records have their own tab. */
import React, { useEffect, useState } from 'react';
import { Star, X } from 'lucide-react';
import { PaneCard, PaneRow } from '../components/editors/RecordPane.jsx';
import { destinationName } from '../components/settings/destinationName.js';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { getAppPreferences, patchAppPreferences } from '../lib/appPreferences.js';
import { APP_FUNCTIONS, functionByRoute } from '../lib/functionCatalog.js';

export default function Favorites() {
  const { t, localization } = useTranslation();
  const [routes, setRoutes] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getAppPreferences().then((prefs) => { if (!cancelled) setRoutes(prefs.functions.favorites); });
    return () => { cancelled = true; };
  }, []);
  if (!routes) return null;

  const change = (next) => {
    setRoutes(next);
    patchAppPreferences(['functions', 'favorites'], next);
  };
  const items = routes.map(functionByRoute).filter(Boolean);
  const others = APP_FUNCTIONS
    .filter((item) => !item.unavailable && item.to !== '/favorites' && !routes.includes(item.to))
    .map((item) => ({ value: item.to, label: destinationName(item, t) }))
    .sort((a, b) => a.label.localeCompare(b.label, localization.locale));

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('nav.favorites')}>
        <Select
          className="w-full sm:w-72"
          ariaLabel={t('favorites.add')}
          value=""
          onChange={(route) => { if (route) change([...routes, route]); }}
          options={[{ value: '', label: t('favorites.add') }, ...others]}
        />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-auto">
        {items.length ? (
          <div className="max-w-3xl px-4 pb-8 pt-1 md:px-6">
            <PaneCard>
              <ul className="-my-1.5 flex flex-col">
                {items.map((item) => {
                  const name = destinationName(item, t);
                  const label = t('favorites.remove', { name });
                  return (
                    <PaneRow
                      key={item.to}
                      to={item.to}
                      title={name}
                      actions={(
                        <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 text-muted-foreground max-md:h-11 max-md:w-11" aria-label={label} title={label} onClick={() => change(routes.filter((route) => route !== item.to))}>
                          <X size={17} aria-hidden="true" />
                        </Button>
                      )}
                    />
                  );
                })}
              </ul>
            </PaneCard>
          </div>
        ) : <EmptyState icon={Star} title={t('favorites.emptyTitle')} description={t('favorites.emptyBody')} />}
      </div>
    </div>
  );
}
