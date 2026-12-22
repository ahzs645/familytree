import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { getAppDataClient } from './data/index.js';
import { plausibilityText, runPlausibilityChecks } from './plausibility.js';

const ref = (id, type) => ({ value: `${id}---${type}`, type: 'REFERENCE' });
const person = (id, name, birth, death) => ({
  recordName: id,
  recordType: 'Person',
  fields: { cached_fullName: { value: name }, cached_birthDate: { value: birth }, cached_deathDate: { value: death } },
});

describe('plausibility checks', () => {
  beforeEach(async () => {
    const db = getAppDataClient().records;
    await db.clearAll();
    await db.saveMany([
      person('ada', 'Ada Oak', '1900', '1890'),
      person('ben', 'Ben Elm', '1905', ''),
      { recordName: 'fam', recordType: 'Family', fields: { woman: ref('ada', 'Person') } },
      { recordName: 'link', recordType: 'ChildRelation', fields: { child: ref('ben', 'Person'), family: ref('fam', 'Family') } },
    ]);
  });

  it('explains each finding in the language asked for', async () => {
    const issues = await runPlausibilityChecks({ enabled: { 'child-after-parent-death': false } });
    const death = issues.find((issue) => issue.rule === 'death-before-birth');
    expect(death.details.name).toBe('Ada Oak');
    expect(plausibilityText(death, { locale: 'en' })).toBe('Died in 1890, before being born in 1900.');
    expect(plausibilityText(death, { locale: 'ar' })).toMatch(/[\u0600-\u06FF]/);
    const young = issues.find((issue) => issue.rule === 'parent-too-young');
    expect(plausibilityText(young, { locale: 'en' })).toBe('Was 5 when Ben Elm was born.');
  });

  it('has words for every rule and message in every language', async () => {
    const locales = await Promise.all(['en', 'ar', 'vi'].map((id) => import(`../locales/${id}.json`)));
    for (const { default: messages } of locales) {
      expect(Object.keys(messages.plausibility.message)).toHaveLength(11);
      expect(Object.keys(messages.plausibility.rule)).toHaveLength(9);
    }
  });
});
