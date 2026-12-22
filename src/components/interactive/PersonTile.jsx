import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { graphemes } from '../../lib/i18n.js';
import { localizeNoName } from '../../lib/personDisplayName.js';
import { cn } from '../../lib/utils.js';
import { Gender, lifeSpanLabel } from '../../models/index.js';
import { BdiText, LtrText } from '../BdiText.jsx';

const GENDER_CLASS = {
  [Gender.Male]: 'bg-[hsl(var(--male)/0.18)] text-[hsl(var(--male))]',
  [Gender.Female]: 'bg-[hsl(var(--female)/0.18)] text-[hsl(var(--female))]',
};

export function initials(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => graphemes(part)[0])
    .join('\u200c')
    .toUpperCase();
}

/** One person as a pressable tile, coloured by the theme's gender tokens. */
export function PersonTile({ person, selected = false, emphasis = false, note, onPress, menu, node, className }) {
  const { t } = useTranslation();
  const name = localizeNoName(person.fullName);
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={(event) => onPress(person.recordName, event)}
      className={cn(
        'flex min-h-14 min-w-0 items-center gap-3 rounded-xl bg-card px-3 py-2 text-start text-card-foreground hover:bg-accent',
        emphasis && 'bg-selected hover:bg-selected',
        selected && 'outline outline-2 outline-ring',
        className,
      )}
      {...(menu?.handlersFor?.({ person, node }) || {})}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold',
          GENDER_CLASS[person.gender] || 'bg-[hsl(var(--unknown)/0.18)] text-[hsl(var(--unknown))]',
        )}
      >
        {initials(person.fullName)}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('line-clamp-2 text-sm', emphasis ? 'font-semibold' : 'font-medium')}><BdiText>{name}</BdiText></span>
        <span className="block truncate text-xs text-muted-foreground">
          <LtrText>{lifeSpanLabel(person) || t('interactiveTree.noLifeDates')}</LtrText>
          {note ? <> · {note}</> : null}
        </span>
      </span>
    </button>
  );
}

export default PersonTile;
