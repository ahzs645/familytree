/**
 * /person/new — a short form for a person, saved with Add. Nothing is written
 * before that, so a typed URL or a second thought leaves no blank record.
 *
 * Query params (all optional):
 *   relation: father | mother | partner | son | daughter | brother | sister
 *   anchor:   recordName of the existing person the new one is being added to
 *   partner:  recordName of an existing partner (used when adding son/daughter
 *             through a specific union)
 *   firstName / lastName: optional prefills
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button } from '../components/ui/Button.jsx';
import { DatePicker } from '../components/ui/DatePicker.jsx';
import { formClasses } from '../components/ui/formClasses.js';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { getAppPreferences } from '../lib/appPreferences.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { createPerson } from '../lib/createPerson.js';
import { cn } from '../lib/utils.js';
import { Gender, personSummary } from '../models/index.js';

const MALE = ['father', 'son', 'brother'];
const FEMALE = ['mother', 'daughter', 'sister'];
/** A child or a sibling normally carries the anchor's family name. */
const SHARES_SURNAME = ['son', 'daughter', 'brother', 'sister', 'father'];

function genderForRelation(relation) {
  if (MALE.includes(relation)) return Gender.Male;
  return FEMALE.includes(relation) ? Gender.Female : Gender.UnknownGender;
}

export default function NewPerson() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const formId = useId();
  const firstField = useRef(null);
  const relation = params.get('relation') || '';
  const anchorId = params.get('anchor') || '';
  const [anchor, setAnchor] = useState(null);
  const [values, setValues] = useState(() => ({
    firstName: params.get('firstName') || '',
    lastName: params.get('lastName') || '',
    gender: genderForRelation(relation),
    birthDate: '',
    deathDate: '',
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setValues((current) => ({ ...current, ...patch }));

  useEffect(() => { firstField.current?.focus(); }, []);

  useEffect(() => {
    let cancelled = false;
    if (!anchorId) return undefined;
    getAppDataClient().records.get(anchorId).then((record) => {
      if (cancelled || !record) return;
      const summary = personSummary(record);
      setAnchor(summary);
      if (SHARES_SURNAME.includes(relation)) {
        setValues((current) => (current.lastName ? current : { ...current, lastName: summary.lastName || '' }));
      }
    });
    return () => { cancelled = true; };
  }, [anchorId, relation]);

  const onSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const { id, linked } = await createPerson({
        ...values, relation, anchorId, partnerId: params.get('partner') || '', preferences: await getAppPreferences(),
      });
      // The person exists either way; say so where the relatives are linked.
      navigate(`/person/${encodeURIComponent(id)}${linked ? '' : '?linkFailed=1'}`, { replace: true });
    } catch (failure) {
      setError(failure?.message || t('newPerson.createFailed'));
      setSaving(false);
    }
  };

  const title = relation && anchor
    ? t(`newPerson.title.${relation}`, { name: anchor.fullName })
    : t('nav.newPersonPage');
  const field = (key, label, extra) => (
    <label className="block min-w-0">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <input dir="auto" autoComplete="off" value={values[key]} onChange={(event) => set({ [key]: event.target.value })} className={formClasses.input} {...extra} />
    </label>
  );

  return (
    <div className="flex h-full flex-col overflow-auto">
      <PageHeader title={t('nav.newPersonPage')} />
      <form onSubmit={onSubmit} aria-labelledby={formId} className="grid w-full max-w-xl gap-5 px-4 pb-8 pt-2 md:px-6">
        {relation && anchor ? <h3 id={formId} className="text-lg font-semibold"><bdi>{title}</bdi></h3> : <h3 id={formId} className="sr-only">{title}</h3>}
        <div className="grid gap-4 sm:grid-cols-2">
          {field('firstName', t('editor.person.field.firstName'), { ref: firstField })}
          {field('lastName', t('editor.person.field.lastName'))}
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">{t('editor.person.field.gender')}</legend>
          <div className="flex flex-wrap gap-1 rounded-lg bg-secondary p-1 sm:inline-flex">
            {[[Gender.Male, 'male'], [Gender.Female, 'female'], [Gender.UnknownGender, 'unknown'], [Gender.Intersex, 'intersex']].map(([value, key]) => (
              <label
                key={key}
                className={cn(
                  'flex min-h-9 flex-1 cursor-pointer items-center justify-center rounded-md px-3 text-sm whitespace-nowrap has-focus-visible:outline-2 has-focus-visible:outline-ring max-md:min-h-11',
                  values.gender === value ? 'bg-card font-medium shadow-sm' : 'text-muted-foreground',
                )}
              >
                <input type="radio" name="gender" className="sr-only" checked={values.gender === value} onChange={() => set({ gender: value })} />
                {t(`gender.${key}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          {[['birthDate', 'persons.columns.birthDate'], ['deathDate', 'persons.columns.deathDate']].map(([key, label]) => (
            <div key={key}>
              <span className="mb-1 block text-sm font-medium">{t(label)}</span>
              <DatePicker value={values[key]} onChange={(date) => set({ [key]: date })} placeholder={t('newPerson.dateUnknown')} ariaLabel={t(label)} className="w-full" />
            </div>
          ))}
        </div>
        {error ? <p role="alert" className="text-sm text-destructive-text">{error}</p> : null}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" size="md" disabled={saving || !(values.firstName.trim() || values.lastName.trim())} className="px-5">
            {saving ? t('common.saving') : t('newPerson.create')}
          </Button>
          <Button size="md" onClick={() => navigate(-1)}>{t('common.cancel')}</Button>
        </div>
      </form>
    </div>
  );
}
