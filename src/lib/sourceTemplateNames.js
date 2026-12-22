/**
 * Names for the built-in source templates and their fields. An imported tree
 * stores only identifiers ("SourceTemplate_Census_Microfilm",
 * "SourceTemplate_KeyName_FilmNumber"); templates people made have real names.
 */
import { humanizeType } from '../utils/humanizeType.js';

const TEMPLATE_ID = /^SourceTemplate_([A-Za-z]+)(?:_([A-Za-z]+))?$/;
const FIELD_ID = /^SourceTemplate_KeyName_([A-Za-z]+)$/;

const letters = (value) => String(value || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The built-in identifier behind a record, or null when it has a name of its
 * own. Imports also store a name made out of the identifier ("Census,
 * microfilm"), which says nothing the identifier does not.
 */
function builtIn(record, pattern) {
  const fields = record?.fields || {};
  const name = fields.name?.value || fields.title?.value || '';
  for (const id of [name, fields.uniqueID?.value, fields.localizeableNameKey?.value, record?.recordName]) {
    const match = pattern.exec(id || '');
    if (match) return id === name || !name || letters(name) === letters(match.slice(1).join('')) ? match : null;
  }
  return null;
}

const ownName = (record) => record?.fields?.name?.value || record?.fields?.title?.value
  || record?.fields?.uniqueID?.value || record?.fields?.localizeableNameKey?.value || record?.recordName || '';

export function sourceTemplateName(t, record) {
  const [, kind, form] = builtIn(record, TEMPLATE_ID) || [];
  if (!kind) return ownName(record);
  return [
    t(`sourceTemplate.kind.${kind}`, { defaultValue: humanizeType(kind) }),
    form && t(`sourceTemplate.form.${form}`, { defaultValue: humanizeType(form) }),
  ].filter(Boolean).join(', ');
}

export function sourceTemplateFieldName(t, record) {
  const [, id] = builtIn(record, FIELD_ID) || [];
  return id ? t(`sourceTemplate.field.${id}`, { defaultValue: humanizeType(id) }) : ownName(record);
}
