/**
 * What a website tells of living people: whether they are on it, which details
 * go with their names, who counts as living, and who that is in this tree.
 */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useRecords } from '../../lib/data/useRecords.js';
import { formatInteger } from '../../lib/i18n.js';
import { UNDATED_CHOICES, livingPersonIds } from '../../lib/livingPeople.js';
import { LIVING_DETAILS } from '../../lib/websiteOptions.js';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';

const CHOICES = {
  names: { hideLiving: true, hideLivingDetailsOnly: true },
  hide: { hideLiving: true, hideLivingDetailsOnly: false },
  show: { hideLiving: false, hideLivingDetailsOnly: false },
};
const LABELS = { names: 'websites.livingNames', hide: 'websites.livingHide', show: 'websites.livingShow' };
/** Enough to check the rule by; a list of thousands would only be in the way. */
const LISTED = 300;

export function LivingPeopleSettings({ options, persons, personRecords, onChange, Checks }) {
  const { t, localization } = useTranslation();
  const choice = !options.hideLiving ? 'show' : options.hideLivingDetailsOnly ? 'names' : 'hide';
  const choose = (value) => onChange({ ...CHOICES[value], livingReviewed: true });

  return (
    <>
      {options.livingReviewed === false && choice === 'show' ? (
        <div role="note" className="rounded-lg bg-secondary p-3 text-sm wide:col-span-2">
          <p>{t('livingPeople.oldSettings')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="md" variant="primary" onClick={() => choose('names')}>{t('livingPeople.useNames')}</Button>
            <Button size="md" onClick={() => choose('show')}>{t('livingPeople.keep')}</Button>
          </div>
        </div>
      ) : null}
      <label className="block wide:col-span-2">
        <span className="mb-1 block text-sm">{t('livingPeople.onWebsite')}</span>
        <Select
          value={choice}
          onChange={choose}
          ariaLabel={t('livingPeople.onWebsite')}
          options={Object.keys(CHOICES).map((value) => ({ value, label: t(LABELS[value]) }))}
        />
      </label>
      {choice === 'show' ? <p className="text-sm text-muted-foreground wide:col-span-2">{t('websites.livingWarning')}</p> : (
        <>
          {choice === 'names' ? (
            <Checks
              title={t('livingPeople.alsoShow')}
              names={LIVING_DETAILS}
              label={(name) => t(`livingPeople.details.${name}`)}
              checked={(name) => options.livingDetails[name]}
              onChange={(name, on) => onChange({ livingDetails: { ...options.livingDetails, [name]: on } })}
            />
          ) : null}
          <label className="block wide:col-span-2">
            <span className="mb-1 block text-sm">{t('livingPeople.undated')}</span>
            <Select
              value={options.undatedPersons}
              onChange={(undatedPersons) => onChange({ undatedPersons })}
              ariaLabel={t('livingPeople.undated')}
              options={UNDATED_CHOICES.map((value) => ({ value, label: t(`livingPeople.undatedChoices.${value}`) }))}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm">{t('websites.livingYears')}</span>
            <Input type="number" min="1" max="150" value={options.livingThresholdYears} onChange={(event) => onChange({ livingThresholdYears: event.target.value })} />
          </label>
          <WhoIsLiving options={options} persons={persons} personRecords={personRecords} t={t} localization={localization} />
        </>
      )}
    </>
  );
}

function WhoIsLiving({ options, persons, personRecords, t, localization }) {
  const [open, setOpen] = useState(false);
  const { records: families, loading } = useRecords('Family');
  const { records: childRels, loading: loadingChildren } = useRecords('ChildRelation');
  const { records: personEvents, loading: loadingEvents } = useRecords('PersonEvent');
  const years = Number(options.livingThresholdYears) || undefined;
  const ids = useMemo(
    () => livingPersonIds({ persons: personRecords, families, childRels, personEvents }, { years, undated: options.undatedPersons }),
    [personRecords, families, childRels, personEvents, years, options.undatedPersons],
  );
  if (loading || loadingChildren || loadingEvents) return null;

  const living = persons.filter((person) => ids.has(person.recordName));
  const number = (value) => formatInteger(value, localization);
  const rest = living.length - LISTED;
  return (
    <div className="text-sm wide:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p role="status">{t('livingPeople.count', { count: living.length, formatted: number(living.length), total: number(persons.length) })}</p>
        {living.length ? <Button size="md" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{t(open ? 'livingPeople.hideList' : 'livingPeople.showList')}</Button> : null}
      </div>
      {open && living.length ? (
        <ul className="mt-1 max-h-72 divide-y divide-border overflow-auto rounded-lg border border-border">
          {living.slice(0, LISTED).map((person) => (
            <li key={person.recordName}>
              <Link className="flex min-h-10 items-center px-3 py-1.5 hover:bg-accent max-md:min-h-11" to={`/person/${encodeURIComponent(person.recordName)}`}><bdi>{person.fullName}</bdi></Link>
            </li>
          ))}
          {rest > 0 ? <li className="px-3 py-2 text-muted-foreground">{t('livingPeople.more', { count: rest, formatted: number(rest) })}</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
