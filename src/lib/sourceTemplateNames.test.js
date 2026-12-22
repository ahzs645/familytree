import { describe, expect, it } from 'vitest';
import { sourceTemplateFieldName, sourceTemplateName } from './sourceTemplateNames.js';

const t = (key, { defaultValue } = {}) => ({
  'sourceTemplate.kind.Census': 'Census',
  'sourceTemplate.form.PhysicalCopy': 'Paper copy',
  'sourceTemplate.field.FilmNumber': 'Film number',
}[key] ?? defaultValue ?? key);
const record = (fields, recordName = 'sourcetemplate-7') => ({
  recordName, fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { value }])),
});

describe('source template names', () => {
  it('names a built-in template from its identifier, not its record id', () => {
    expect(sourceTemplateName(t, record({ uniqueID: 'SourceTemplate_Census_PhysicalCopy' }))).toBe('Census, Paper copy');
  });

  it('keeps the name someone gave a template of their own', () => {
    expect(sourceTemplateName(t, record({ name: 'Village register', uniqueID: 'x' }))).toBe('Village register');
  });

  it('names built-in fields and leaves other field names alone', () => {
    expect(sourceTemplateFieldName(t, record({ name: 'SourceTemplate_KeyName_FilmNumber' }))).toBe('Film number');
    expect(sourceTemplateFieldName(t, record({ name: 'Shelf' }))).toBe('Shelf');
  });
});
