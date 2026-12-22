import React from 'react';
import { ChevronDown, Star } from 'lucide-react';
import { useSettings } from '../SettingsContext.jsx';
import { Group, Row, SelectRow, SwitchRow } from '../sharedUI.jsx';
import { Button } from '../../ui/Button.jsx';
import { Select } from '../../ui/Select.jsx';
import { applyDocumentAppearance } from '../../../lib/appPreferences.js';
import { APP_DESTINATIONS, NAV_GROUPS, NAV_PINNED, tabSetForPath } from '../../../lib/navigationConfig.js';
import { cn } from '../../../lib/utils.js';
import { destinationName } from '../destinationName.js';

const DEFAULT_ACCENT = '#1e6b52';

export default function AppearancePanel() {
  const { prefs, update, theme, setTheme, t } = useSettings();
  const { accentColor } = prefs.appearance;

  const setAccent = (value) => {
    applyDocumentAppearance({ accentColor: value });
    update('appearance', 'accentColor', value);
  };

  return (
    <>
      <Group title={t('settingsPage.look.group')}>
        <SelectRow
          label={t('settingsPage.look.theme')}
          value={theme}
          onChange={setTheme}
          options={['system', 'light', 'dark'].map((value) => ({ value, label: t(`settingsPage.look.themes.${value}`) }))}
        />
        <Row label={t('settingsPage.look.accent')} htmlFor="settings-accent">
          <div className="flex items-center gap-2">
            <input
              id="settings-accent"
              type="color"
              value={accentColor || DEFAULT_ACCENT}
              onChange={(event) => setAccent(event.target.value)}
              className="h-10 w-16 rounded-md border border-input bg-card p-1"
            />
            {accentColor ? <Button size="md" onClick={() => setAccent('')}>{t('settingsPage.look.accentReset')}</Button> : null}
          </div>
        </Row>
        <SwitchRow
          label={t('settingsPage.look.compact')}
          hint={t('settingsPage.look.compactHint')}
          checked={prefs.general.compactLists}
          onChange={(value) => update('general', 'compactLists', value)}
        />
      </Group>
      <MenuPages />
    </>
  );
}

// Grouped as the menu is, each link followed by the tabs that share it.
const MENU_GROUPS = (() => {
  const listed = new Set(['/']);
  const byRoute = new Map(APP_DESTINATIONS.map((item) => [item.to, item]));
  const pagesOf = (links) => links
    .flatMap((link) => tabSetForPath(link.to)?.routes || [link.to])
    .filter((route) => byRoute.has(route) && !listed.has(route) && listed.add(route))
    .map((route) => byRoute.get(route));
  const groups = [
    { id: 'pinned', labelKey: 'settingsPage.menu.top', items: pagesOf(NAV_PINNED) },
    ...NAV_GROUPS.map((group) => ({ id: group.id, labelKey: group.labelKey, items: pagesOf(group.links) })),
  ];
  return [...groups, { id: 'other', labelKey: 'settingsPage.menu.other', items: pagesOf(APP_DESTINATIONS) }]
    .filter((group) => group.items.length);
})();

const MENU_STATES = ['normal', 'bold', 'hidden'];

/** Which pages the menu shows, and which are starred on the Favorites page. */
function MenuPages() {
  const { prefs, update, t } = useSettings();
  const { favorites, emphasized, hidden } = prefs.functions;
  const without = (list, route) => list.filter((item) => item !== route);
  const setState = (route, state) => {
    update('functions', 'hidden', state === 'hidden' ? [...without(hidden, route), route] : without(hidden, route));
    update('functions', 'emphasized', state === 'bold' ? [...without(emphasized, route), route] : without(emphasized, route));
  };

  return (
    <Group title={t('settingsPage.menu.group')} description={t('settingsPage.menu.description')}>
      <div className="flex flex-col">
      {MENU_GROUPS.map(({ id, labelKey, items }) => (
        <details key={id} className="group">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md text-sm font-medium [&::-webkit-details-marker]:hidden">
            {t(labelKey)}
            <ChevronDown size={18} aria-hidden="true" className="text-muted-foreground group-open:rotate-180" />
          </summary>
          <ul className="flex flex-col gap-1 pb-2">
            {items.map((item) => {
              const name = destinationName(item, t);
              const starred = favorites.includes(item.to);
              return (
                <li key={item.to} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
                  <Button
                    variant="ghost"
                    className="h-10 w-10 shrink-0 px-0"
                    aria-pressed={starred}
                    aria-label={t('settingsPage.menu.star', { name })}
                    onClick={() => update('functions', 'favorites', starred ? without(favorites, item.to) : [...favorites, item.to])}
                  >
                    <Star size={18} aria-hidden="true" className={cn(starred ? 'fill-current text-interactive' : 'text-muted-foreground')} />
                  </Button>
                  <Select
                    ariaLabel={t('settingsPage.menu.inMenu', { name })}
                    className="w-32 shrink-0"
                    value={hidden.includes(item.to) ? 'hidden' : emphasized.includes(item.to) ? 'bold' : 'normal'}
                    onChange={(value) => setState(item.to, value)}
                    options={MENU_STATES.map((value) => ({ value, label: t(`settingsPage.menu.states.${value}`) }))}
                  />
                </li>
              );
            })}
          </ul>
        </details>
      ))}
      </div>
    </Group>
  );
}
