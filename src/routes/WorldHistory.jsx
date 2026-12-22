/** World history — what was going on in the world during one person's life. */
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ExternalLink, EyeOff, Landmark } from 'lucide-react';
import { useActivePerson } from '../contexts/ActivePersonContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { listAllPersons, findStartPerson } from '../lib/treeQuery.js';
import { buildPersonContext } from '../lib/personContext.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { placeSummary } from '../models/index.js';
import { WORLD_EVENTS } from '../lib/worldHistory.js';
import { eventTypeLabel } from '../lib/catalogs.js';
import { formatInteger, matchesSearchText } from '../lib/i18n.js';
import { readConclusionType, readRef } from '../lib/schema.js';
import { gregorianDateText } from '../lib/genealogyDate.js';
import { formatEventDate } from '../utils/formatDate.js';
import { cn } from '../lib/utils.js';
import { PersonPicker } from '../components/charts/PersonPicker.jsx';
import { FiltersMenu } from '../components/lists/FiltersMenu.jsx';
import { Button } from '../components/ui/Button.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { Input } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Switch } from '../components/ui/Switch.jsx';
import { MenuItem, ToolbarOverflow } from '../components/ui/ToolbarOverflow.jsx';

const KINDS_KEY = 'worldHistory.enabledCategories';
const HIDDEN_KEY = 'worldHistory.hiddenEvents';
/** World events this many years before and after somebody's life still count as theirs. */
const MARGIN_YEARS = 20;

/** What the list writes instead of an end date when it is not over. */
const ONGOING = 'NOW';

const KINDS = [...new Set(WORLD_EVENTS.map((event) => event.kind))];
const kindKey = (kind) => `worldHistory.kind.${kind.replace(/[^A-Za-z]+/g, '')}`;
const eventKey = (event) => `${event.title}|${event.year}`;

function readSet(key) {
  try {
    const stored = JSON.parse(localStorage.getItem(key));
    return Array.isArray(stored) ? new Set(stored) : null;
  } catch {
    return null;
  }
}

function writeSet(key, value) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify([...value]));
    else localStorage.removeItem(key);
  } catch { /* the choice lasts until the page is closed */ }
}

function yearOf(date) {
  const match = gregorianDateText(date).match(/(\d{4})/);
  return match ? Number(match[1]) : null;
}

function referenceUrl(source) {
  if (!source?.startsWith('wiki/')) return null;
  let page = source.slice(5);
  try { page = decodeURIComponent(page); } catch { /* not encoded */ }
  return `https://en.wikipedia.org/wiki/${encodeURIComponent(page.replace(/\s+/g, '_'))}`;
}

/** The person's own dated events, with their places by name. */
async function loadLife(personId) {
  const context = await buildPersonContext(personId);
  const events = (context?.events || []).map((record) => ({
    id: record.recordName,
    type: readConclusionType(record) || record.fields?.eventType?.value,
    date: record.fields?.date?.value || '',
    placeId: readRef(record.fields?.assignedPlace) || readRef(record.fields?.place),
  })).filter((event) => yearOf(event.date));
  const places = await getAppDataClient().records.getMany([...new Set(events.map((event) => event.placeId).filter(Boolean))]);
  const names = new Map(places.filter(Boolean).map((place) => [place.recordName, placeSummary(place)?.displayName || placeSummary(place)?.name || '']));
  return events.map((event) => ({ ...event, year: yearOf(event.date), place: names.get(event.placeId) || '' }));
}

export default function WorldHistory() {
  const { t, localization } = useTranslation();
  const { recordName, setActivePerson } = useActivePerson();
  const [persons, setPersons] = useState([]);
  const [life, setLife] = useState([]);
  const [query, setQuery] = useState('');
  const [wholeHistory, setWholeHistory] = useState(false);
  const [kinds, setKinds] = useState(() => readSet(KINDS_KEY));
  const [hidden, setHidden] = useState(() => readSet(HIDDEN_KEY) || new Set());

  useEffect(() => { writeSet(KINDS_KEY, kinds); }, [kinds]);
  useEffect(() => { writeSet(HIDDEN_KEY, hidden); }, [hidden]);
  useEffect(() => { listAllPersons().then(setPersons); }, []);
  useEffect(() => {
    if (recordName) return;
    findStartPerson().then((start) => { if (start) setActivePerson(start.recordName); });
  }, [recordName, setActivePerson]);
  useEffect(() => {
    if (!recordName) return undefined;
    let current = true;
    loadLife(recordName).then((events) => { if (current) setLife(events); });
    return () => { current = false; };
  }, [recordName]);

  const items = useMemo(() => {
    const years = life.map((event) => event.year);
    const near = (event) => wholeHistory || !years.length
      || ((event.endDate === ONGOING ? Infinity : event.end || event.year) >= Math.min(...years) - MARGIN_YEARS && event.year <= Math.max(...years) + MARGIN_YEARS);
    // The same event can be listed under two subjects; it is shown once.
    const seen = new Set();
    const world = WORLD_EVENTS
      .filter((event) => (!kinds || kinds.has(event.kind)) && !hidden.has(eventKey(event)) && near(event))
      .filter((event) => !seen.has(eventKey(event)) && seen.add(eventKey(event)))
      .map((event) => ({ ...event, id: eventKey(event), label: event.title, detail: t(kindKey(event.kind), { defaultValue: event.kind }) }));
    const own = life.map((event) => ({ ...event, own: true, label: eventTypeLabel(event.type), detail: event.place }));
    const text = query.trim();
    return [...own, ...world]
      .filter((item) => !text || matchesSearchText(`${item.label} ${item.detail} ${item.year}`, text, localization))
      .sort((a, b) => a.year - b.year || Number(Boolean(b.own)) - Number(Boolean(a.own)));
  }, [hidden, kinds, life, localization, query, t, wholeHistory]);

  const toggleKind = (kind) => setKinds((now) => {
    const next = new Set(now || KINDS);
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    return next.size === KINDS.length ? null : next;
  });
  const reset = () => {
    setKinds(null);
    setWholeHistory(false);
  };
  const when = (item) => {
    const start = formatEventDate(item.date, localization) || String(item.year);
    if (item.endDate === ONGOING) return t('worldHistory.since', { start });
    const end = item.endDate ? formatEventDate(item.endDate, localization) : '';
    return end && end !== start ? t('worldHistory.range', { start, end }) : start;
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('nav.worldHistory')}>
        <div className="w-full sm:w-64">
          <PersonPicker persons={persons} value={recordName} onChange={setActivePerson} ariaLabel={t('worldHistory.person')} />
        </div>
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1 md:max-w-md">
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('worldHistory.search')}
            aria-label={t('worldHistory.search')}
            className="min-w-0 flex-1"
          />
          <FiltersMenu showLabel activeCount={Number(Boolean(kinds)) + Number(wholeHistory)} onReset={reset}>
            <Switch label={t('worldHistory.wholeHistory')} checked={wholeHistory} onChange={setWholeHistory} />
            <fieldset>
              <legend className="mb-1 text-xs text-muted-foreground">{t('worldHistory.subjects')}</legend>
              {KINDS.map((kind) => (
                <label key={kind} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-accent">
                  <input type="checkbox" checked={!kinds || kinds.has(kind)} onChange={() => toggleKind(kind)} />
                  {t(kindKey(kind), { defaultValue: kind })}
                </label>
              ))}
            </fieldset>
          </FiltersMenu>
          {hidden.size ? (
            <ToolbarOverflow label={t('changeLogPage.more')} size="md">
              <MenuItem onClick={() => setHidden(new Set())}>
                {t('worldHistory.showHidden', { count: hidden.size, formatted: formatInteger(hidden.size, localization) })}
              </MenuItem>
            </ToolbarOverflow>
          ) : null}
        </div>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
        {items.length ? (
          <ol className="mx-auto max-w-3xl divide-y divide-border rounded-xl bg-card">
            {items.map((item) => {
              const href = referenceUrl(item.source);
              return (
                <li key={`${item.own ? 'own' : 'world'}-${item.id}`} className={cn('flex items-start gap-3 px-4 py-3 first:rounded-t-xl last:rounded-b-xl', item.own && 'bg-selected')}>
                  <div className="min-w-0 flex-1 sm:flex sm:gap-4">
                    <div className="text-xs text-muted-foreground tabular-nums sm:w-32 sm:shrink-0 sm:pt-0.5">{when(item)}</div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {item.own ? (
                          <Link to={`/person/${recordName}`} className="hover:underline">{item.label}</Link>
                        ) : href ? (
                          <a href={href} target="_blank" rel="noreferrer" title={t('worldHistory.read')} className="hover:underline">
                            <bdi>{item.label}</bdi>
                            <ExternalLink size={12} aria-hidden="true" className="ms-1.5 inline text-muted-foreground" />
                          </a>
                        ) : <bdi>{item.label}</bdi>}
                      </p>
                      {item.detail ? <p className="text-xs text-muted-foreground"><bdi>{item.detail}</bdi></p> : null}
                    </div>
                  </div>
                  {item.own ? null : (
                    <Button
                      size="md"
                      variant="ghost"
                      className="-my-1.5 -me-2 w-11 px-0 text-muted-foreground"
                      onClick={() => setHidden((now) => new Set(now).add(eventKey(item)))}
                      aria-label={t('worldHistory.hide')}
                      title={t('worldHistory.hide')}
                    >
                      <EyeOff size={16} aria-hidden="true" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          <EmptyState icon={Landmark} title={t('worldHistory.emptyTitle')} description={t('worldHistory.emptyBody')} action={{ label: t('worldHistory.showAll'), onClick: () => { reset(); setQuery(''); } }} />
        )}
      </div>
    </div>
  );
}
