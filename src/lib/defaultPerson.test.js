import { describe, expect, it } from 'vitest';
import { defaultPersonId } from './defaultPerson.js';

const persons = [{ recordName: 'aaron' }, { recordName: 'mona' }, { recordName: 'zoe' }];

describe('defaultPersonId', () => {
  it('opens on the active person, not on the first in the alphabet', () => {
    expect(defaultPersonId(persons, 'zoe', 'mona')).toBe('zoe');
  });

  it('falls back to the start person, then to the first', () => {
    expect(defaultPersonId(persons, null, 'mona')).toBe('mona');
    // An active person of another tree does not exist here.
    expect(defaultPersonId(persons, 'gone', 'mona')).toBe('mona');
    expect(defaultPersonId(persons, null, undefined)).toBe('aaron');
    expect(defaultPersonId([], 'zoe', 'mona')).toBe('');
  });
});
