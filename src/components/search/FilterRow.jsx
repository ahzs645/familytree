/** One condition: which detail, how it compares, and with what. */
import React from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { FAMILY_EVENT_TYPES, PERSON_EVENT_TYPES, localizeTypeOptions } from '../../lib/catalogs.js';
import { fieldValueText } from '../../lib/recordText.js';
import { EVENT_TYPE_FIELD, conditionOn, operatorsFor, searchableFields } from '../../lib/searchQuery.js';
import { Button } from '../ui/Button.jsx';
import { DatePicker } from '../ui/DatePicker.jsx';
import { Input } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';

const EVENT_TYPES = { PersonEvent: PERSON_EVENT_TYPES, FamilyEvent: FAMILY_EVENT_TYPES };

/** "MarriageCivil" is read back from a record as "Marriage Civil". */
const storedTypeName = (id) => id.replace(/([a-z])([A-Z])/g, '$1 $2');

export function FilterRow({ entityType, filter, onChange, onRemove }) {
  const { t } = useTranslation();
  const fields = searchableFields(entityType);
  const definition = fields.find((field) => field.id === filter.field) || fields[0];
  const isEventType = definition.id === EVENT_TYPE_FIELD;
  const operators = operatorsFor(definition);

  const chooseField = (id) => onChange(conditionOn(fields.find((field) => field.id === id)));
  const set = (key) => (value) => onChange({ ...filter, [key]: value });
  const valueLabel = t('common.value');

  const valueControl = (key) => {
    if (definition.type === 'date') return <DatePicker value={filter[key] ?? ''} onChange={set(key)} ariaLabel={valueLabel} />;
    if (definition.type === 'enum') {
      return (
        <Select
          className="w-full"
          ariaLabel={valueLabel}
          value={filter[key] ?? ''}
          onChange={set(key)}
          options={[{ value: '', label: t('templatesPage.notChosen') }, ...definition.options.map(({ value }) => ({ value, label: fieldValueText(t, definition.id, value) }))]}
        />
      );
    }
    if (isEventType) {
      return (
        <Select
          className="w-full"
          ariaLabel={valueLabel}
          value={filter[key] ?? ''}
          onChange={set(key)}
          options={[{ value: '', label: t('templatesPage.notChosen') }, ...localizeTypeOptions(EVENT_TYPES[entityType]).map(({ id, label }) => ({ value: storedTypeName(id), label }))]}
        />
      );
    }
    return <Input dir={filter[key] ? 'auto' : undefined} value={filter[key] ?? ''} onChange={(event) => set(key)(event.target.value)} aria-label={valueLabel} placeholder={valueLabel} />;
  };

  return (
    <div className="flex items-start gap-1">
      <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 lg:grid-cols-3">
        <Select
          className="w-full"
          ariaLabel={t('search.detail')}
          value={definition.id}
          onChange={chooseField}
          options={fields.map(({ id }) => ({ value: id, label: t(`search.fields.${id}`) }))}
        />
        <Select
          className="w-full"
          ariaLabel={t('search.comparison')}
          value={filter.op}
          onChange={set('op')}
          options={operators.map((op) => ({ value: op, label: t(`search.ops.${op}`) }))}
        />
        {definition.type === 'presence' ? null : (
          <div className="col-span-2 flex flex-col gap-2 lg:col-span-1">
            {valueControl('value')}
            {filter.op === 'between' ? valueControl('value2') : null}
          </div>
        )}
      </div>
      <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 text-muted-foreground" onClick={onRemove} aria-label={t('search.removeCondition')} title={t('search.removeCondition')}>
        <X size={17} aria-hidden="true" />
      </Button>
    </div>
  );
}

export default FilterRow;
