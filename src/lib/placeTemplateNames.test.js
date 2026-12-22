import { describe, expect, it } from 'vitest';
import { placeTemplateName } from './placeTemplateNames.js';
import { translate } from './translate.js';

const layout = (name, code) => ({ recordName: 'layout-1', fields: { name: { value: name }, ...(code ? { countryIdentifier: { value: code } } : {}) } });
const inLanguage = (language) => ({ language, t: (key, params) => translate(key, params, { localization: { locale: language } }) });

describe('placeTemplateName', () => {
  it('names the country in the language of the reader', () => {
    expect(placeTemplateName(layout('Germany', 'DE'), inLanguage('en'))).toBe('Germany');
    expect(placeTemplateName(layout('Germany', 'DE'), inLanguage('ar'))).toBe('ألمانيا');
    expect(placeTemplateName(layout('Canada (Territory)', 'CA'), inLanguage('vi'))).toBe('Canada (lãnh thổ)');
  });

  it('explains the layouts that are for no country', () => {
    expect(placeTemplateName(layout('Generic'), inLanguage('en'))).toBe('Any country');
    expect(placeTemplateName(layout('Generic TwoComponents'), inLanguage('en'))).toBe('Any country, two parts');
  });

  it('leaves a layout someone made as they named it', () => {
    expect(placeTemplateName(layout('My villages'), inLanguage('ar'))).toBe('My villages');
  });
});
