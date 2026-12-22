/** Web search — look a person up on other sites, and write down what you find. */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ExternalLink } from 'lucide-react';
import { getAppPreferences, saveAppPreferences } from '../lib/appPreferences.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { formatDateTime } from '../lib/i18n.js';
import { FOUND_KINDS, SEARCH_SITES, saveFound, searchUrl } from '../lib/webSearch.js';
import { findStartPerson, listAllPersons } from '../lib/treeQuery.js';
import { fieldName, recordTypeName } from '../lib/recordText.js';
import { useActivePerson } from '../contexts/ActivePersonContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { PersonPicker } from '../components/charts/PersonPicker.jsx';
import { NoDataYet } from '../components/NoDataYet.jsx';
import { Button, buttonClasses } from '../components/ui/Button.jsx';
import { Input } from '../components/ui/Input.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';

const HISTORY = 'webSearchHistory';

export default function WebSearch() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const [searchParams] = useSearchParams();
  const { recordName: activePersonId } = useActivePerson();
  const [persons, setPersons] = useState(null);
  const [pickedId, setPickedId] = useState(searchParams.get('personId') || '');
  const [startId, setStartId] = useState('');
  const [site, setSite] = useState(searchParams.get('provider') || 'familysearch');
  const [customUrl, setCustomUrl] = useState('');
  const [newTab, setNewTab] = useState(true);
  const [foundKind, setFoundKind] = useState('note');
  const [found, setFound] = useState('');
  const [history, setHistory] = useState([]);

  useEffect(() => {
    let current = true;
    Promise.all([listAllPersons(), getAppPreferences(), findStartPerson(), getAppDataClient().meta.get(HISTORY)])
      .then(([list, preferences, start, searches]) => {
        if (!current) return;
        setPersons(list);
        setStartId(start?.recordName || '');
        if (!searchParams.get('provider')) setSite(preferences.webSearch.provider || 'familysearch');
        setCustomUrl(preferences.webSearch.customUrl || '');
        setNewTab(preferences.webSearch.openInNewTab !== false);
        setHistory(searches || []);
      });
    return () => { current = false; };
    // The address only sets the first state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Whoever the reader was just looking at, not the first name in the alphabet.
  const known = (id) => persons?.some((person) => person.recordName === id);
  const personId = [pickedId, activePersonId, startId].find(known) || '';
  const person = persons?.find((item) => item.recordName === personId);
  const url = useMemo(() => searchUrl(site, customUrl, person), [customUrl, person, site]);

  const remember = async (patch) => {
    const preferences = await getAppPreferences();
    await saveAppPreferences({ ...preferences, webSearch: { ...preferences.webSearch, ...patch } });
  };
  const onSite = (next) => {
    setSite(next);
    remember({ provider: next });
  };

  const onOpen = async () => {
    const next = [{ at: new Date().toISOString(), provider: site, personId, label: person.fullName, url }, ...history].slice(0, 25);
    setHistory(next);
    await getAppDataClient().meta.set(HISTORY, next);
  };

  const onSave = async (event) => {
    event.preventDefault();
    try {
      await saveFound(personId, foundKind, found.trim(), { noteTitle: t('nav.webSearch') });
      setFound('');
      setPersons(await listAllPersons());
      modal.toast(t('webSearch.saved', { name: person.fullName }), { kind: 'success' });
    } catch (error) {
      modal.toast(t('webSearch.saveFailed', { message: error?.message || String(error) }), { kind: 'error' });
    }
  };

  if (persons && !persons.length) return <NoDataYet />;
  const siteName = (id) => SEARCH_SITES[id] || t('webSearch.customSite');
  const target = newTab ? '_blank' : '_self';

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('nav.webSearch')} />
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
        <div className="mx-auto max-w-2xl space-y-4">
          <section className="space-y-3 rounded-xl bg-card p-4">
            <div>
              <span className="mb-1 block text-sm">{t('webSearch.person')}</span>
              <PersonPicker persons={persons || []} value={personId} onChange={setPickedId} ariaLabel={t('webSearch.person')} />
            </div>
            <label className="block">
              <span className="mb-1 block text-sm">{t('webSearch.site')}</span>
              <Select
                value={site}
                onChange={onSite}
                ariaLabel={t('webSearch.site')}
                options={Object.keys(SEARCH_SITES).map((id) => ({ value: id, label: siteName(id) }))}
              />
            </label>
            {site === 'custom' ? (
              <label className="block">
                <span className="mb-1 block text-sm">{t('webSearch.address')}</span>
                <Input
                  dir="ltr"
                  type="url"
                  value={customUrl}
                  onChange={(event) => setCustomUrl(event.target.value)}
                  onBlur={() => remember({ customUrl })}
                  placeholder="https://example.org/?q={fullName}"
                />
                <span className="mt-1 block text-sm text-muted-foreground">
                  {t('webSearch.addressHint')} <bdi dir="ltr">{'{fullName} {firstName} {lastName} {birthYear} {deathYear}'}</bdi>
                </span>
              </label>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              {url ? (
                <a href={url} target={target} rel="noopener noreferrer" onClick={onOpen} className={buttonClasses({ variant: 'primary', size: 'md' })}>
                  <ExternalLink size={16} aria-hidden="true" />
                  {t('webSearch.open', { site: siteName(site) })}
                </a>
              ) : <Button variant="primary" size="md" disabled>{t('webSearch.open', { site: siteName(site) })}</Button>}
              {person ? <Link to={`/person/${personId}`} className={buttonClasses({ size: 'md' })}>{t('webSearch.openPerson')}</Link> : null}
            </div>
            <p className="text-sm text-muted-foreground">{t('webSearch.privacy')}</p>
          </section>

          <section className="rounded-xl bg-card p-4">
            <h2 className="text-base font-semibold">{t('webSearch.foundTitle')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('webSearch.foundBody')}</p>
            <form onSubmit={onSave} className="mt-3 grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-end">
              <label className="block">
                <span className="mb-1 block text-sm">{t('webSearch.kind')}</span>
                <Select
                  value={foundKind}
                  onChange={setFoundKind}
                  ariaLabel={t('webSearch.kind')}
                  options={FOUND_KINDS.map((id) => ({ value: id, label: id === 'note' ? recordTypeName(t, 'Note') : fieldName(t, id) }))}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm">{t('common.value')}</span>
                <Input dir="auto" value={found} onChange={(event) => setFound(event.target.value)} />
              </label>
              <Button type="submit" size="md" disabled={!found.trim() || !person}>{t('common.save')}</Button>
            </form>
          </section>

          {history.length ? (
            <section>
              <h2 className="mb-2 text-base font-semibold">{t('webSearch.recent')}</h2>
              <ul className="divide-y divide-border rounded-xl bg-card">
                {history.slice(0, 8).map((entry) => (
                  <li key={`${entry.at}-${entry.url}`}>
                    <a href={entry.url} target={target} rel="noopener noreferrer" className="flex min-h-12 items-center gap-3 px-4 py-2 hover:bg-accent">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium"><bdi>{entry.label}</bdi></span>
                        <span className="block text-xs text-muted-foreground">
                          {siteName(entry.provider)} · {formatDateTime(entry.at, localization, { dateStyle: 'medium' })}
                        </span>
                      </span>
                      <ExternalLink size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
