/** What a search found: a link per record, under the kind of record it is. */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { SearchX } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { deepLinkForRecord } from '../../lib/deepLinks.js';
import { formatInteger } from '../../lib/i18n.js';
import { recordTitle } from '../../lib/recordText.js';
import { readRef } from '../../lib/schema.js';
import { lifeSpanLabel, personSummary } from '../../models/index.js';
import { formatEventDate } from '../../utils/formatDate.js';
import { ListRowText } from '../lists/ListHeader.jsx';
import { Button } from '../ui/Button.jsx';
import { EmptyState } from '../ui/EmptyState.jsx';

/** How many of each kind to show while several kinds are listed, and in all. */
const FEW = 5;
const STEP = 100;

export function SearchResults({ results, people, onShowKind, onClear }) {
  const { t, localization } = useTranslation();
  const [limit, setLimit] = useState(STEP);
  const only = results.length === 1 ? results[0] : null;
  const number = (value) => formatInteger(value, localization);
  const total = results.reduce((sum, result) => sum + result.records.length, 0);

  if (!total) {
    return (
      <EmptyState
        className="min-h-0"
        icon={SearchX}
        title={t('search.nothingFound')}
        description={t('search.nothingFoundHint')}
        action={{ label: t('search.clear'), onClick: onClear }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {results.map(({ entityType, records }) => {
        const shown = records.slice(0, only ? limit : FEW);
        const kind = t(`search.entityType.${entityType}`);
        return (
          <section key={entityType} aria-label={kind}>
            <h2 className="mb-1 text-base font-semibold">
              {kind} <span className="text-sm font-normal text-muted-foreground tabular-nums">{number(records.length)}</span>
            </h2>
            <ul className="-mx-2.5">
              {shown.map((record) => <ResultRow key={record.recordName} record={record} people={people} />)}
            </ul>
            {shown.length < records.length ? (
              <Button size="md" className="mt-2 max-md:min-h-11" onClick={() => (only ? setLimit((value) => value + STEP) : onShowKind(entityType))}>
                {only ? t('search.showMore') : t('recordPane.showAll', { total: number(records.length) })}
              </Button>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function ResultRow({ record, people }) {
  const { t } = useTranslation();
  const { title, meta } = useMemo(() => describeRecord(record, people, t), [record, people, t]);
  const to = recordLink(record);
  const text = <ListRowText title={title} meta={meta} />;
  return (
    <li>
      {to
        ? <Link to={to} className="block min-h-11 rounded-md px-2.5 py-1.5 hover:bg-accent">{text}</Link>
        : <div className="min-h-11 px-2.5 py-1.5">{text}</div>}
    </li>
  );
}

const OTHER_PAGES = { SavedChart: '/saved-charts', Scope: '/smart-filters', ResearchAssistantQuestionInfo: '/research', Label: '/labels' };

export function recordLink(record) {
  const link = OTHER_PAGES[record.recordType] || deepLinkForRecord(record.recordType, record.recordName, record);
  // Without a page of its own, a record's link leads back to this one.
  return link?.startsWith('/search') ? null : link;
}

/** Events and notes are about someone; that name says more than the date does. */
export function describeRecord(record, people, t) {
  const fields = record.fields || {};
  const owner = people.get(readRef(fields.person) || readRef(fields.targetPerson));
  const ownerName = owner ? recordTitle(owner) : '';
  const title = recordTitle(record, { people, t }) || fields.scopeName?.value || fields.infoValue?.value || t('recordPane.unnamed');
  const date = (value) => (value ? formatEventDate(value) : '');
  switch (record.recordType) {
    case 'Person': return { title, meta: lifeSpanLabel(personSummary(record)) };
    case 'Family': return { title, meta: date(fields.cached_marriageDate?.value) };
    case 'PersonEvent':
    case 'FamilyEvent': return { title, meta: ownerName };
    case 'Source': return { title, meta: fields.author?.value || '' };
    case 'ToDo': return { title, meta: date(fields.dueDate?.value) };
    default: return { title, meta: ownerName };
  }
}

export default SearchResults;
