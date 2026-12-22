/**
 * The rules of a smart filter: whose detail, which one, how it compares, with
 * what. A group is a list of rules that counts as one.
 */
import React from 'react';
import { Plus, X } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { FAMILY_EVENT_TYPES, PERSON_EVENT_TYPES, localizeTypeOptions } from '../../lib/catalogs.js';
import { FILTER_OPERATORS, availablePathSteps } from '../../lib/customScopes.js';
import { fieldName, fieldValueText } from '../../lib/recordText.js';
import { Gender } from '../../models/index.js';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { SegmentedButtons } from '../ui/SegmentedButtons.jsx';
import { Select } from '../ui/Select.jsx';

/** Kinds of record a filter can be about, with the details worth asking for. */
export const SMART_FILTER_FIELDS = {
  Person: ['firstName', 'nameMiddle', 'lastName', 'cached_fullName', 'gender', 'cached_birthDate', 'cached_deathDate', 'thumbnailFileIdentifier', 'isBookmarked', 'isPrivate'],
  Family: ['cached_familyName', 'man', 'woman', 'cached_marriageDate', 'isBookmarked'],
  PersonEvent: ['conclusionType', 'date', 'assignedPlace', 'userDescription', 'cause'],
  FamilyEvent: ['conclusionType', 'date', 'assignedPlace', 'userDescription'],
  Place: ['placeName', 'cached_standardizedLocationString', 'coordinate', 'geonameID', 'isBookmarked'],
  Source: ['title', 'author', 'isBookmarked'],
  SourceRepository: ['name'],
  Story: ['title', 'author', 'date', 'text'],
  ToDo: ['title', 'status', 'dueDate'],
  MediaPicture: ['caption', 'description'],
  Label: ['title'],
  PersonGroup: ['name'],
  ResearchAssistantQuestionInfo: ['infoKey', 'infoValue'],
};

const OTHER = '__other';
const EVENT_TYPES = { PersonEvent: PERSON_EVENT_TYPES, FamilyEvent: FAMILY_EVENT_TYPES };
/** Links to another record: they are there or not, their text is an id. */
const REFERENCES = new Set(['man', 'woman', 'assignedPlace', 'coordinate', 'thumbnailFileIdentifier']);
/** Stored with ids around the value, so only "contains" can meet it. */
const TYPES = new Set(['conclusionType']);
const FLAGS = new Set(['isBookmarked', 'isPrivate']);
const GENDERS = [Gender.Male, Gender.Female, Gender.Intersex, Gender.UnknownGender];

export const newRule = () => ({ field: '', operator: 'contains', value: '' });

function operatorsFor(field) {
  if (REFERENCES.has(field)) return ['exists', 'missing'];
  if (TYPES.has(field)) return ['contains'];
  if (FLAGS.has(field)) return ['equals'];
  if (field === 'gender') return ['equals', 'notEquals'];
  return ['contains', 'equals', 'notEquals', 'exists', 'missing', 'gt', 'lt'];
}

/** The kind of record a rule looks at once it has followed its path. */
function kindAt(entityType, path) {
  const last = path[path.length - 1];
  if (!last) return entityType;
  return last === 'birthPlace' || last === 'deathPlace' ? 'Place' : 'Person';
}

export function RuleList({ rules, entityType, onChange, nested = false }) {
  const { t } = useTranslation();
  const change = (index, next) => onChange(rules.map((rule, at) => (at === index ? next : rule)));
  const remove = (index) => onChange(rules.filter((_rule, at) => at !== index));
  return (
    <div className="flex flex-col gap-4">
      {rules.map((rule, index) => (
        Array.isArray(rule.rules) ? (
          <div key={index}>
            <div className="mb-3 flex items-center gap-2">
              <span className="text-sm">{t('smartFilters.group')}</span>
              <MatchSwitch value={rule.match} onChange={(match) => change(index, { ...rule, match })} />
              <RemoveButton label={t('smartFilters.removeGroup')} onClick={() => remove(index)} />
            </div>
            <div className="ps-4 md:ps-6">
              <RuleList nested rules={rule.rules} entityType={entityType} onChange={(next) => change(index, { ...rule, rules: next })} />
            </div>
          </div>
        ) : <RuleRow key={index} rule={rule} entityType={entityType} onChange={(next) => change(index, next)} onRemove={() => remove(index)} />
      ))}
      <div className="flex flex-wrap gap-2">
        <Button size="md" className="max-md:min-h-11" onClick={() => onChange([...rules, newRule()])}>
          <Plus size={16} aria-hidden="true" />{t('smartFilters.addRule')}
        </Button>
        <Button variant="ghost" size="md" className="max-md:min-h-11" onClick={() => onChange([...rules, { match: nested ? 'all' : 'any', rules: [newRule()] }])}>
          {t('smartFilters.addGroup')}
        </Button>
      </div>
    </div>
  );
}

export function MatchSwitch({ value, onChange }) {
  const { t } = useTranslation();
  return (
    <SegmentedButtons
      className="shrink-0 max-md:h-11 [&>button]:whitespace-nowrap"
      ariaLabel={t('search.match')}
      value={value === 'any' ? 'any' : 'all'}
      onChange={onChange}
      options={[{ value: 'all', label: t('search.allCriteria') }, { value: 'any', label: t('search.anyCriteria') }]}
    />
  );
}

function RemoveButton({ label, onClick }) {
  return (
    <Button variant="ghost" size="icon" className="ms-auto h-10 w-10 shrink-0 text-muted-foreground" aria-label={label} title={label} onClick={onClick}>
      <X size={17} aria-hidden="true" />
    </Button>
  );
}

function RuleRow({ rule, entityType, onChange, onRemove }) {
  const { t } = useTranslation();
  const path = Array.isArray(rule.path) ? rule.path : [];
  const kind = kindAt(entityType, path);
  const fields = SMART_FILTER_FIELDS[kind] || [];
  const known = fields.includes(rule.field);
  const [other, setOther] = React.useState(Boolean(rule.field) && !known);
  const isOther = other || (Boolean(rule.field) && !known);
  const operators = isOther ? FILTER_OPERATORS.map(({ id }) => id) : operatorsFor(rule.field);
  // A rule written elsewhere may compare in a way this detail is not offered.
  const shownOperators = operators.includes(rule.operator) ? operators : [rule.operator, ...operators];
  const takesValue = FILTER_OPERATORS.find((operator) => operator.id === rule.operator)?.takesValue;

  const setPath = (next) => {
    const { path: _path, ...rest } = rule;
    const nextKind = kindAt(entityType, next);
    const keep = nextKind === kind ? rest : { ...rest, field: '', operator: 'contains', value: '' };
    onChange(next.length ? { ...keep, path: next } : keep);
  };
  const setField = (field) => {
    if (field === OTHER) { setOther(true); onChange({ ...rule, field: '', operator: 'contains', value: '' }); return; }
    setOther(false);
    const allowed = operatorsFor(field);
    const value = FLAGS.has(field) ? 'true' : '';
    onChange({ ...rule, field, operator: allowed.includes(rule.operator) ? rule.operator : allowed[0], value });
  };

  // One menu per step: Father, then Mother… is the father's mother. The steps
  // to a birth or death place are kept in old rules but no longer offered,
  // because places are recorded on events and not on people.
  const steps = [...path, ''].map((step, index) => {
    const available = availablePathSteps(kindAt(entityType, path.slice(0, index))).filter((id) => id === step || !id.endsWith('Place'));
    return { step, index, available };
  }).filter(({ available }) => available.length);

  return (
    <div className="flex items-start gap-1">
      <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 lg:grid-cols-3">
        {steps.length ? (
          <div className="col-span-2 flex flex-wrap gap-2 lg:col-span-3">
            {steps.map(({ step, index, available }) => (
              <Select
                key={index}
                className="min-w-0 flex-[0_1_calc(50%-0.25rem)] lg:flex-[0_1_calc(33.333%-0.34rem)]"
                ariaLabel={t('smartFilters.whose')}
                value={step}
                onChange={(next) => setPath(next ? [...path.slice(0, index), next] : path.slice(0, index))}
                options={[
                  { value: '', label: t(index ? 'smartFilters.noFurther' : `smartFilters.self.${entityType}`) },
                  ...available.map((id) => ({ value: id, label: t(`smartFilters.step.${id}`) })),
                ]}
              />
            ))}
          </div>
        ) : null}
        <Select
          className="w-full"
          ariaLabel={t('search.detail')}
          value={isOther ? OTHER : rule.field}
          onChange={setField}
          options={[
            { value: '', label: t('smartFilters.chooseDetail') },
            ...fields.map((id) => ({ value: id, label: t(`search.fields.${id}`, { defaultValue: fieldName(t, id) }) })),
            { value: OTHER, label: t('smartFilters.otherDetail') },
          ]}
        />
        <Select
          className="w-full"
          ariaLabel={t('search.comparison')}
          value={rule.operator}
          onChange={(operator) => onChange({ ...rule, operator })}
          options={shownOperators.map((id) => ({ value: id, label: t(`smartFilters.operator.${TYPES.has(rule.field) && id === 'contains' ? 'equals' : id}`) }))}
        />
        {isOther ? (
          <Input className="max-lg:col-span-2" dir="ltr" value={rule.field} onChange={(event) => onChange({ ...rule, field: event.target.value })} placeholder={t('smartFilters.otherName')} aria-label={t('smartFilters.otherName')} />
        ) : null}
        {takesValue ? <RuleValue rule={rule} kind={kind} onChange={(value) => onChange({ ...rule, value })} /> : null}
      </div>
      <RemoveButton label={t('search.removeCondition')} onClick={onRemove} />
    </div>
  );
}

function RuleValue({ rule, kind, onChange }) {
  const { t } = useTranslation();
  const label = t('common.value');
  const value = String(rule.value ?? '');
  const choose = (options) => {
    const listed = options.some((option) => option.value === value);
    return (
      <Select
        className="max-lg:col-span-2 w-full"
        ariaLabel={label}
        value={value}
        onChange={onChange}
        options={[{ value: listed ? '' : value, label: listed || !value ? t('templatesPage.notChosen') : value }, ...options]}
      />
    );
  };
  if (rule.field === 'gender') return choose(GENDERS.map((gender) => ({ value: String(gender), label: fieldValueText(t, 'gender', gender) })));
  if (FLAGS.has(rule.field)) return choose(['true', 'false'].map((flag) => ({ value: flag, label: t(flag === 'true' ? 'common.yes' : 'common.no') })));
  if (TYPES.has(rule.field) && EVENT_TYPES[kind]) return choose(localizeTypeOptions(EVENT_TYPES[kind]).map((type) => ({ value: type.id, label: type.label })));
  return <Input className="max-lg:col-span-2" dir={value ? 'auto' : undefined} value={value} onChange={(event) => onChange(event.target.value)} placeholder={label} aria-label={label} />;
}
