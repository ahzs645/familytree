/**
 * Names for the built-in source templates and their fields. An imported tree
 * stores only identifiers ("SourceTemplate_Census_Microfilm",
 * "SourceTemplate_KeyName_FilmNumber"); templates people made have real names.
 */
import { humanizeType } from '../utils/humanizeType.js';

const TEMPLATE_ID = /^SourceTemplate_([A-Za-z]+)(?:_([A-Za-z]+))?$/;
const FIELD_ID = /^SourceTemplate_KeyName_([A-Za-z]+)$/;

export function sourceTemplateName(t, record) {
  const fields = record?.fields || {};
  const text = fields.name?.value || fields.title?.value || fields.uniqueID?.value || record?.recordName || '';
  const [, kind, form] = TEMPLATE_ID.exec(text) || [];
  if (!kind) return text;
  return [
    t(`sourceTemplate.kind.${kind}`, { defaultValue: humanizeType(kind) }),
    form && t(`sourceTemplate.form.${form}`, { defaultValue: humanizeType(form) }),
  ].filter(Boolean).join(', ');
}

export function sourceTemplateFieldName(t, record) {
  const text = record?.fields?.name?.value || record?.fields?.localizeableNameKey?.value || record?.recordName || '';
  const [, id] = FIELD_ID.exec(text) || [];
  return id ? t(`sourceTemplate.field.${id}`, { defaultValue: humanizeType(id) }) : text;
}
