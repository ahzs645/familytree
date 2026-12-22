import React from 'react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { SECTION_KINDS } from '../../lib/books.js';
import { formatInteger } from '../../lib/i18n.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Button } from '../ui/Button.jsx';

const NAMED_KINDS = ['cover', 'title', 'chapter', 'custom-page'];

/** One line of the book's outline. The line opens the section's settings. */
export function SectionEditor({ section, personName, onOpen, onRemove, onMoveUp, onMoveDown, index, total }) {
  const { t, localization } = useTranslation();
  const def = SECTION_KINDS.find((entry) => entry.id === section.kind);
  const kind = def ? t(def.labelKey) : t('books.section');
  const named = NAMED_KINDS.includes(section.kind);
  const title = named ? section.text || t('books.untitledSection') : kind;
  const details = [
    named ? kind : personName,
    def?.needsGenerations && section.generations
      ? t('books.assistant.generationCount', { count: Number(section.generations), formatted: formatInteger(section.generations, localization) })
      : '',
  ].filter(Boolean);
  const move = 'w-9 px-0 text-muted-foreground max-md:w-11';

  return (
    <div className="flex items-center rounded-md hover:bg-accent">
      <button type="button" onClick={onOpen} className="min-h-12 min-w-0 flex-1 px-3 py-1.5 text-start">
        <span className="block truncate text-sm font-medium"><bdi>{title}</bdi></span>
        {details.length ? (
          <span className="block truncate text-xs text-muted-foreground">
            {details.map((detail, i) => <React.Fragment key={detail}>{i ? ' · ' : ''}<bdi>{detail}</bdi></React.Fragment>)}
          </span>
        ) : null}
      </button>
      <Button size="md" variant="ghost" className={move} disabled={index === 0} onClick={onMoveUp} title={t('books.moveUp')} aria-label={t('books.moveUp')}><ChevronUp size={16} /></Button>
      <Button size="md" variant="ghost" className={move} disabled={index === total - 1} onClick={onMoveDown} title={t('books.moveDown')} aria-label={t('books.moveDown')}><ChevronDown size={16} /></Button>
      <Button size="md" variant="ghost" className={move} onClick={onRemove} title={t('books.removeSection')} aria-label={t('books.removeSection')}><Trash2 size={16} /></Button>
    </div>
  );
}

export default SectionEditor;
