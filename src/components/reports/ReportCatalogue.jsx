import React, { useState } from 'react';
import { ChevronRight, EllipsisVertical, Pencil, Trash2 } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { matchesSearchText } from '../../lib/i18n.js';
import { reportHelpText } from '../../lib/reports/reportLabels.js';
import { EmptyState } from '../ui/EmptyState.jsx';
import { Input } from '../ui/Input.jsx';
import { PageHeader } from '../ui/PageHeader.jsx';
import { MenuItem, ToolbarOverflow } from '../ui/ToolbarOverflow.jsx';
import { reportCatalogue } from './catalogue.js';

const ROW = 'flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2 text-start';

/** Every report there is, and the ones the reader has saved. */
export function ReportCatalogue({ saved, onOpen, onOpenSaved, onRename, onDelete }) {
  const { t, localization } = useTranslation();
  const [query, setQuery] = useState('');
  const matches = (...texts) => !query.trim() || matchesSearchText(texts.join(' '), query.trim(), localization);
  const name = (id) => t(`reports.builders.${id}`);
  const savedShown = saved.filter((entry) => matches(entry.name, name(entry.builderId)));
  const groups = reportCatalogue()
    .map((group) => ({ ...group, builders: group.builders.filter((builder) => matches(name(builder.id), reportHelpText(t, builder))) }))
    .filter((group) => group.builders.length);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('nav.reports')}>
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('reports.ui.findReport')}
          aria-label={t('reports.ui.findReport')}
          className="min-w-0 flex-1 md:max-w-sm"
        />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
        {savedShown.length ? (
          <section className="mb-6">
            <h2 className="mb-2 text-base font-semibold">{t('reports.saved')}</h2>
            <ul className="divide-y divide-border rounded-xl bg-card">
              {savedShown.map((entry) => (
                <li key={entry.id} className="flex items-center pe-2 hover:bg-accent">
                  <button type="button" onClick={() => onOpenSaved(entry.id)} className={ROW}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium"><bdi>{entry.name}</bdi></span>
                      <span className="block text-xs text-muted-foreground">{name(entry.builderId)}</span>
                    </span>
                  </button>
                  <ToolbarOverflow icon={EllipsisVertical} size="md" label={t('reports.ui.savedActions', { name: entry.name })}>
                    {({ close }) => (
                      <>
                        <MenuItem icon={Pencil} onClick={() => { close(); onRename(entry.id); }}>{t('reports.ui.renameReport')}</MenuItem>
                        <MenuItem icon={Trash2} onClick={() => { close(); onDelete(entry.id); }}>{t('reports.ui.deleteReport')}</MenuItem>
                      </>
                    )}
                  </ToolbarOverflow>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <div className="gap-4 lg:columns-2">
          {groups.map((group) => (
            <section key={group.id} className="mb-6 break-inside-avoid">
              <h2 className="mb-2 text-base font-semibold">{t(`reports.groups.${group.id}`)}</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card">
                {group.builders.map((builder) => (
                  <li key={builder.id}>
                    <button type="button" onClick={() => onOpen(builder.id)} className={`${ROW} w-full hover:bg-accent`}>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{name(builder.id)}</span>
                        <span className="block text-xs text-muted-foreground">{reportHelpText(t, builder)}</span>
                      </span>
                      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground rtl:rotate-180" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        {!groups.length && !savedShown.length ? <EmptyState title={t('reports.ui.noMatches')} /> : null}
      </div>
    </div>
  );
}

export default ReportCatalogue;
