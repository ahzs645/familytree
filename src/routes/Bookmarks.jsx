/**
 * Bookmarks: every bookmarked person, family, place and source, in an order
 * that can be changed and is remembered in this browser.
 */
import React, { useMemo, useState } from 'react';
import { BookmarkX, ChevronDown, ChevronUp, Star } from 'lucide-react';
import { PaneCard, PaneRow } from '../components/editors/RecordPane.jsx';
import { describeRecord, recordLink } from '../components/search/SearchResults.jsx';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { saveWithChangeLog } from '../lib/changeLog.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { useRecords } from '../lib/data/useRecords.js';
import { formatInteger } from '../lib/i18n.js';

const TYPES = [['Person', 'people'], ['Family', 'families'], ['Place', 'places'], ['Source', 'sources']];
const ORDER_KEY = 'bookmarks.order';

function loadOrder() {
  try {
    return JSON.parse(localStorage.getItem(ORDER_KEY)) || {};
  } catch {
    return {};
  }
}

function saveOrder(order) {
  try {
    localStorage.setItem(ORDER_KEY, JSON.stringify(order));
  } catch {
    // Private browsing: the order lasts as long as the page does.
  }
}

/** The remembered order first, then whatever was bookmarked since. */
function inOrder(records, ids = []) {
  const place = new Map(ids.map((id, index) => [id, index]));
  return [...records].sort((a, b) => (place.get(a.recordName) ?? Infinity) - (place.get(b.recordName) ?? Infinity) || 0);
}

export default function Bookmarks() {
  const { t, localization } = useTranslation();
  const [order, setOrder] = useState(loadOrder);
  const [reordering, setReordering] = useState(false);
  const persons = useRecords('Person');
  const families = useRecords('Family');
  const places = useRecords('Place');
  const sources = useRecords('Source');
  const loading = [persons, families, places, sources].some((query) => query.loading);

  const people = useMemo(() => new Map(persons.records.map((person) => [person.recordName, person])), [persons.records]);
  const groups = useMemo(() => [persons.records, families.records, places.records, sources.records].map((records, index) => ({
    type: TYPES[index][0],
    label: t(`bookmarks.${TYPES[index][1]}`),
    records: inOrder(records.filter((record) => record.fields?.isBookmarked?.value), order[TYPES[index][0]]),
  })).filter((group) => group.records.length), [persons.records, families.records, places.records, sources.records, order, t]);
  const total = groups.reduce((sum, group) => sum + group.records.length, 0);

  const remove = async (id) => {
    const record = await getAppDataClient().records.get(id);
    if (record) await saveWithChangeLog({ ...record, fields: { ...record.fields, isBookmarked: { value: false, type: 'BOOLEAN' } } });
  };
  const move = (group, index, delta) => {
    const ids = group.records.map((record) => record.recordName);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    const next = { ...order, [group.type]: ids };
    setOrder(next);
    saveOrder(next);
  };

  const iconButton = (label, Icon, props) => (
    <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 text-muted-foreground max-md:h-11 max-md:w-11" aria-label={label} title={label} {...props}>
      <Icon size={17} aria-hidden="true" />
    </Button>
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('nav.bookmarks')}
        summary={total ? t('lists.entries', { count: total, shown: formatInteger(total, localization) }) : null}
        actions={total > 1 ? (
          <Button size="md" className="max-md:min-h-11" aria-pressed={reordering} onClick={() => setReordering((value) => !value)}>
            {t(reordering ? 'bookmarks.done' : 'bookmarks.reorder')}
          </Button>
        ) : null}
      />
      <div className="min-h-0 flex-1 overflow-auto">
        {!total && !loading ? (
          <EmptyState icon={Star} title={t('bookmarks.emptyTitle')} description={t('bookmarks.emptyBody')} action={{ label: t('bookmarks.emptyAction'), to: '/persons' }} />
        ) : (
          <div className="flex max-w-3xl flex-col gap-4 px-4 pb-8 pt-1 md:px-6">
            {groups.map((group) => (
              <PaneCard key={group.type} title={group.label}>
                <ul className="-my-1.5 flex flex-col">
                  {group.records.map((record, index) => (
                    <PaneRow
                      key={record.recordName}
                      to={reordering ? null : recordLink(record)}
                      {...describeRecord(record, people, t)}
                      actions={reordering ? (
                        <>
                          {iconButton(t('bookmarks.moveUp'), ChevronUp, { disabled: index === 0, onClick: () => move(group, index, -1) })}
                          {iconButton(t('bookmarks.moveDown'), ChevronDown, { disabled: index === group.records.length - 1, onClick: () => move(group, index, 1) })}
                        </>
                      ) : iconButton(t('bookmarks.remove'), BookmarkX, { onClick: () => remove(record.recordName) })}
                    />
                  ))}
                </ul>
              </PaneCard>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
