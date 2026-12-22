import { afterEach, describe, it, expect } from 'vitest';
import {
  comparePersonNames,
  DEFAULT_DISPLAY_FORMAT, DEFAULT_SORT_FORMAT, NAME_FORMAT, formatName, namePartsFromRecord, setActiveNameFormats, sortNameOf,
} from './nameFormat.js';
import { personSummary } from '../models/index.js';

const FULL = { title: 'Dr.', first: 'Ada', middle: 'King', last: 'Lovelace', suffix: 'III' };

describe('formatName', () => {
  it('First Last', () => {
    expect(formatName(FULL, NAME_FORMAT.FIRST_LAST)).toBe('Ada Lovelace');
  });
  it('Last First', () => {
    expect(formatName(FULL, NAME_FORMAT.LAST_FIRST)).toBe('Lovelace Ada');
  });
  it('Last, First Middle', () => {
    expect(formatName(FULL, NAME_FORMAT.LAST_COMMA_FIRST_MIDDLE)).toBe('Lovelace, Ada King');
  });
  it('Title First Middle Last Suffix', () => {
    expect(formatName(FULL, NAME_FORMAT.TITLE_FIRST_MIDDLE_LAST_SUFFIX)).toBe('Dr. Ada King Lovelace III');
  });
  it('Title Last First Suffix', () => {
    expect(formatName(FULL, NAME_FORMAT.TITLE_LAST_FIRST_SUFFIX)).toBe('Dr. Lovelace Ada III');
  });
  it('skips missing parts', () => {
    expect(formatName({ first: 'Ada', last: '' }, NAME_FORMAT.LAST_COMMA_FIRST_MIDDLE)).toBe('Ada');
    expect(formatName({ first: '', last: 'Lovelace' }, NAME_FORMAT.LAST_COMMA_FIRST_MIDDLE)).toBe('Lovelace');
  });
  it('falls back to First Middle Last', () => {
    expect(formatName(FULL, 'unknown-preset')).toBe('Ada King Lovelace');
  });
});

describe('namePartsFromRecord', () => {
  it('reads from canonical field names', () => {
    const record = {
      fields: {
        namePrefix: { value: 'Dr.' },
        firstName: { value: 'Ada' },
        nameMiddle: { value: 'King' },
        lastName: { value: 'Lovelace' },
        nameSuffix: { value: 'III' },
      },
    };
    expect(namePartsFromRecord(record)).toEqual(FULL);
  });
});

describe('the chosen formats', () => {
  const person = (firstName, lastName) => ({
    recordName: firstName,
    recordType: 'Person',
    fields: { firstName: { value: firstName }, lastName: { value: lastName }, cached_fullName: { value: `${firstName} ${lastName}` } },
  });
  const order = () => [person('Bea', 'Abel'), person('Ada', 'Zane')].map(personSummary)
    .sort((a, b) => sortNameOf(a).localeCompare(sortNameOf(b))).map((summary) => summary.firstName);

  afterEach(() => setActiveNameFormats({ display: DEFAULT_DISPLAY_FORMAT, sort: DEFAULT_SORT_FORMAT, surnameCase: 'as-entered' }));

  it('files people by the sort format, which used to change nothing', () => {
    setActiveNameFormats({ sort: NAME_FORMAT.LAST_COMMA_FIRST_MIDDLE });
    expect(order()).toEqual(['Bea', 'Ada']);
    setActiveNameFormats({ sort: NAME_FORMAT.FIRST_MIDDLE_LAST });
    expect(order()).toEqual(['Ada', 'Bea']);
  });

  it('files someone without a name under what they are shown as', () => {
    expect(sortNameOf({ fullNameForSorting: '', fullName: 'No name recorded' })).toBe('No name recorded');
  });

  it('writes surnames in capitals without touching the record', () => {
    setActiveNameFormats({ surnameCase: 'upper' });
    const record = person('Ada', 'de la Zane');
    expect(personSummary(record).fullName).toBe('Ada DE LA ZANE');
    expect(record.fields.lastName.value).toBe('de la Zane');
    setActiveNameFormats({ surnameCase: 'title' });
    expect(personSummary(person('Ada', 'ZANE-ORR')).fullName).toBe('Ada Zane-Orr');
  });
});

describe('comparePersonNames', () => {
  it('files people with no recorded name last, in every language', () => {
    const people = ['No name recorded', 'Zed', '', 'أحمد', 'Ann'].map((fullName) => ({ fullName }));
    const order = [...people].sort((a, b) => comparePersonNames(a, b, { locale: 'en' })).map((person) => person.fullName);
    expect(order.slice(0, 3)).toEqual(['Ann', 'Zed', 'أحمد']);
  });
});
