/** The conditions that narrow a search: single details, a smart filter, and a person's life. */
import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { Gender } from '../../models/index.js';
import { EMPTY_LIFE, LIFE_EVENTS, lifeConditionCount, newCondition } from '../../lib/searchQuery.js';
import { listAllScopes } from '../../lib/smartScopes.js';
import { PaneField, PaneGrid } from '../editors/RecordPane.jsx';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';
import { FilterRow } from './FilterRow.jsx';
import { MatchSwitch } from './SmartFilterRules.jsx';

export function FieldConditions({ entityType, filters, onChange }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4 lg:gap-2">
      {filters.map((filter, index) => (
        <FilterRow
          key={index}
          entityType={entityType}
          filter={filter}
          onChange={(next) => onChange(filters.map((item, at) => (at === index ? next : item)))}
          onRemove={() => onChange(filters.filter((_item, at) => at !== index))}
        />
      ))}
      <Button size="md" className="self-start max-md:min-h-11" onClick={() => onChange([...filters, newCondition(entityType)])}>
        <Plus size={16} aria-hidden="true" />{t('search.addCondition')}
      </Button>
    </div>
  );
}

export function SmartFilterField({ entityType, value, onChange }) {
  const { t } = useTranslation();
  const [scopes, setScopes] = useState([]);
  useEffect(() => {
    let cancelled = false;
    listAllScopes(entityType).then((next) => { if (!cancelled) setScopes(next); });
    return () => { cancelled = true; };
  }, [entityType]);
  return (
    <PaneField label={t('smartScopes.smartFilter')}>
      <Select
        className="w-full"
        ariaLabel={t('smartScopes.smartFilter')}
        value={value}
        onChange={onChange}
        options={[
          { value: '', label: t('smartScopes.allRecords') },
          // Imported filters the app cannot run are kept with the tree, not offered.
          ...scopes.filter((scope) => scope.executable !== false).map((scope) => ({ value: scope.id, label: t(`smartScopes.${scope.id}`, { defaultValue: scope.label || scope.id }) })),
        ]}
      />
    </PaneField>
  );
}

const GENDERS = [
  [Gender.Male, 'gender.male'],
  [Gender.Female, 'gender.female'],
  [Gender.Intersex, 'gender.intersex'],
  [Gender.UnknownGender, 'gender.unknown'],
];

export function LifeConditions({ life, onChange }) {
  const { t } = useTranslation();
  const set = (key) => (value) => onChange({ ...life, [key]: value });
  const text = (key, label, props) => (
    <PaneField label={label}>
      <Input dir="auto" value={life[key]} onChange={(event) => set(key)(event.target.value)} {...props} />
    </PaneField>
  );
  const exact = (key) => (
    <label className="mt-1 flex min-h-9 cursor-pointer items-center gap-2 text-sm max-md:min-h-11">
      <input type="checkbox" checked={life[key]} onChange={(event) => set(key)(event.target.checked)} />
      {t('search.life.exact')}
    </label>
  );
  return (
    <div className="flex flex-col gap-4">
      <PaneGrid>
        <div>{text('firstName', t('record.field.firstName'))}{exact('exactFirstName')}</div>
        <div>{text('surname', t('record.field.lastName'))}{exact('exactSurname')}</div>
        {text('alias', t('search.life.alias'))}
        {text('occupation', t('search.life.occupation'))}
        <PaneField label={t('record.field.gender')}>
          <Select
            className="w-full"
            ariaLabel={t('record.field.gender')}
            value={life.gender}
            onChange={set('gender')}
            options={[{ value: '', label: t('search.anyGender') }, ...GENDERS.map(([value, key]) => ({ value: String(value), label: t(key) }))]}
          />
        </PaneField>
      </PaneGrid>
      {LIFE_EVENTS.map((event) => (
        <fieldset key={event}>
          <legend className="mb-2 text-sm font-medium">{t(`search.life.${event}`)}</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <div className="max-sm:col-span-2">{text(`${event}Place`, t('record.field.place'))}</div>
            {text(`${event}After`, t('search.life.after'), { inputMode: 'numeric', dir: 'ltr' })}
            {text(`${event}Before`, t('search.life.before'), { inputMode: 'numeric', dir: 'ltr' })}
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <MatchSwitch value={life.matchMode} onChange={set('matchMode')} />
        {lifeConditionCount(life) ? <Button variant="ghost" size="md" onClick={() => onChange(EMPTY_LIFE)}>{t('common.clear')}</Button> : null}
      </div>
    </div>
  );
}
