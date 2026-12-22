import { describe, expect, it } from 'vitest';
import { formToRule, newRuleForm, ruleIssue, ruleToForm } from './customRuleText.js';

describe('custom data rules', () => {
  it('gives back a stored rule unchanged, whatever it holds', () => {
    const rule = {
      name: 'Census',
      enabled: false,
      severity: 'high',
      scopeType: 'field',
      scopeValue: 'gender=1',
      requiredFields: ['lastName', 'customField'],
      properties: { height: { type: 'number', min: 1 } },
      constraints: [
        { type: 'after', field: 'cached_deathDate', afterField: 'cached_birthDate' },
        { type: 'before', field: 'a', beforeField: 'b' },
      ],
    };
    const form = ruleToForm(rule);
    expect(form).toMatchObject({ required: ['lastName'], otherRequired: 'customField', deathAfterBirth: true });
    expect(form.constraintsText).not.toContain('cached_deathDate');
    expect(formToRule(form)).toEqual(rule);
  });

  it('refuses conditions it cannot read', () => {
    expect(() => formToRule({ ...newRuleForm('x'), constraintsText: '{ oops' })).toThrow();
    expect(() => formToRule({ ...newRuleForm('x'), constraintsText: '{}' })).toThrow();
    expect(() => formToRule({ ...newRuleForm('x'), propertiesText: '[]' })).toThrow();
  });

  it('says what a result is about without its English message', () => {
    expect(ruleIssue({ rule: 'required:lastName', message: 'Ann "Annie" Example: missing required field "lastName"' })).toEqual({ key: 'missing', fields: ['lastName'] });
    expect(ruleIssue({ rule: 'property:cached_birthDate:date', message: '' })).toEqual({ key: 'noYear', fields: ['cached_birthDate'] });
    expect(ruleIssue({
      rule: 'constraint:after',
      message: 'Ann "Annie" Example: "cached_deathDate" must be after "cached_birthDate"',
    })).toEqual({ key: 'after', fields: ['cached_deathDate', 'cached_birthDate'] });
  });
});
