import { afterEach, describe, expect, it } from 'vitest';
import {
  ADDITIONAL_NAME_TYPES, CHILD_RELATION_TYPES, FAMILY_EVENT_TYPES,
  INFLUENTIAL_PERSON_TYPES_FAMILY, INFLUENTIAL_PERSON_TYPES_PERSON,
  PERSON_EVENT_TYPES, PERSON_FACT_TYPES,
  eventTypeLabel, localizeTypeOptions, setCatalogLabelPreferences,
} from './catalogs.js';

const ALL = [
  ADDITIONAL_NAME_TYPES, CHILD_RELATION_TYPES, FAMILY_EVENT_TYPES, INFLUENTIAL_PERSON_TYPES_FAMILY,
  INFLUENTIAL_PERSON_TYPES_PERSON, PERSON_EVENT_TYPES, PERSON_FACT_TYPES,
].flat();

afterEach(() => setCatalogLabelPreferences({ locale: 'en' }));

describe('type names follow the interface language', () => {
  it.each(['ar', 'vi'])('names every catalog entry in %s', (locale) => {
    setCatalogLabelPreferences({ locale });
    const same = localizeTypeOptions(ALL).filter((type, index) => type.label === ALL[index].label);
    // Words that really are the same in Vietnamese.
    expect(same.map((type) => type.id)).toEqual(locale === 'vi' ? ['Kunya', 'BarMitzvah', 'Email'] : []);
  });

  it('names an imported event id', () => {
    const raw = 'UniqueID_PersonEvent_Birth---ConclusionPersonEventType';
    expect(eventTypeLabel(raw)).toBe('Birth');
    setCatalogLabelPreferences({ locale: 'vi-VN' });
    expect(eventTypeLabel(raw)).toBe('Sinh');
  });
});
