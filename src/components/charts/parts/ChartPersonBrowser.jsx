/**
 * Everyone the chart can be about, to look through and pick from. Pressing a
 * person shows their details; drawing the chart for them is a button there.
 */
import React from 'react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../../lib/i18n.js';
import { localizeNoName } from '../../../lib/personDisplayName.js';
import { cn } from '../../../lib/utils.js';
import { lifeSpanLabel } from '../../../models/index.js';
import { BdiText, LtrText } from '../../BdiText.jsx';
import { Input } from '../../ui/Input.jsx';
import { SidePanel } from '../../ui/SidePanel.jsx';
import { CheckOption, SelectOption } from './FormFields.jsx';

/** Rows drawn at once; the search reaches the rest. */
const MAX_ROWS = 700;

export function ChartPersonBrowser({ persons, rootId, query, onQueryChange, group, onGroupChange, onlyBookmarked, onOnlyBookmarkedChange, onPick, onClose }) {
  const { t, localization } = useTranslation();
  return (
    <SidePanel title={t('charts.browsePeople')} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <Input type="search" value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder={t('persons.search')} aria-label={t('charts.find')} />
        <SelectOption
          label={t('common.sort')}
          value={group}
          onChange={onGroupChange}
          options={[['lastName', t('charts.lastName')], ['firstName', t('editor.person.field.firstName')], ['birth', t('charts.birthYear')]]}
        />
        <CheckOption label={t('charts.onlyBookmarked')} checked={onlyBookmarked} onChange={onOnlyBookmarkedChange} />
      </div>
      <p className="mb-1 mt-4 text-xs text-muted-foreground">
        {t('charts.personCount', { count: persons.length, formatted: formatInteger(persons.length, localization) })}
      </p>
      <ul className="-mx-2">
        {persons.slice(0, MAX_ROWS).map((person) => {
          const active = person.recordName === rootId;
          return (
            <li key={person.recordName}>
              <button
                type="button"
                aria-current={active || undefined}
                onClick={() => onPick(person)}
                className={cn('flex min-h-9 w-full items-center gap-2.5 rounded-md px-2 text-start text-sm max-md:min-h-11', active ? 'bg-selected' : 'hover:bg-accent')}
              >
                <span className="min-w-0 flex-1 truncate"><BdiText>{localizeNoName(person.fullName)}</BdiText></span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground"><LtrText>{lifeSpanLabel(person)}</LtrText></span>
              </button>
            </li>
          );
        })}
      </ul>
    </SidePanel>
  );
}
