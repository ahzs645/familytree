/**
 * Between a custom data rule as it is stored and as someone fills it in.
 *
 * Most rules say which details everyone must have, and that people cannot die
 * before they are born. Those have controls of their own; anything else a rule
 * holds stays as the text it is written in.
 */
export const REQUIRED_CHOICES = ['firstName', 'lastName', 'gender', 'cached_birthDate', 'cached_deathDate'];

const DEATH_AFTER_BIRTH = { type: 'after', field: 'cached_deathDate', afterField: 'cached_birthDate' };

const isDeathAfterBirth = (constraint) => constraint?.type === 'after'
  && constraint.field === DEATH_AFTER_BIRTH.field
  && constraint.afterField === DEATH_AFTER_BIRTH.afterField;

export function newRuleForm(name) {
  return ruleToForm({ name, requiredFields: ['firstName', 'lastName'], constraints: [DEATH_AFTER_BIRTH] });
}

export function ruleToForm(rule) {
  const required = rule.requiredFields || [];
  const constraints = rule.constraints || [];
  return {
    name: rule.name || '',
    enabled: rule.enabled !== false,
    severity: rule.severity || 'medium',
    scopeType: rule.scopeType || 'all',
    scopeValue: rule.scopeValue || '',
    required: REQUIRED_CHOICES.filter((field) => required.includes(field)),
    otherRequired: required.filter((field) => !REQUIRED_CHOICES.includes(field)).join(', '),
    deathAfterBirth: constraints.some(isDeathAfterBirth),
    propertiesText: asText(rule.properties || {}),
    constraintsText: asText(constraints.filter((constraint) => !isDeathAfterBirth(constraint))),
  };
}

/** Throws when the two texts are not what a rule can hold. */
export function formToRule(form) {
  const properties = JSON.parse(form.propertiesText.trim() || '{}');
  const constraints = JSON.parse(form.constraintsText.trim() || '[]');
  if (!Array.isArray(constraints) || !properties || typeof properties !== 'object' || Array.isArray(properties)) {
    throw new Error('A rule needs an object of fields and a list of conditions.');
  }
  return {
    name: form.name.trim(),
    enabled: form.enabled,
    severity: form.severity,
    scopeType: form.scopeType,
    scopeValue: form.scopeType === 'all' ? '' : form.scopeValue.trim(),
    requiredFields: [
      ...REQUIRED_CHOICES.filter((field) => form.required.includes(field)),
      ...form.otherRequired.split(',').map((field) => field.trim()).filter(Boolean),
    ],
    properties,
    constraints: form.deathAfterBirth ? [DEATH_AFTER_BIRTH, ...constraints] : constraints,
  };
}

function asText(value) {
  const empty = Array.isArray(value) ? value.length === 0 : Object.keys(value).length === 0;
  return empty ? '' : JSON.stringify(value, null, 2);
}

/**
 * What one result says, as `{ key, fields }`: which sentence, and which stored
 * fields it names. The validator writes English and quotes its field names.
 */
export function ruleIssue(issue) {
  const [group, field, kind] = String(issue.rule || '').split(':');
  if (group === 'required' || kind === 'required') return { key: 'missing', fields: [field] };
  if (group === 'property') return { key: kind === 'date' ? 'noYear' : 'notAllowed', fields: [field] };
  const fields = [...String(issue.message).matchAll(/"([^"]+)"/g)].map((match) => match[1]).slice(-2);
  return { key: { after: 'after', before: 'before', requiresWhenPresent: 'needsAlso' }[field] || 'notAllowed', fields };
}
