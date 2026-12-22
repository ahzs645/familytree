import { describe, expect, it } from 'vitest';
import { applyMediaValues, mediaValues } from './mediaValues.js';

const media = (fields, recordType = 'MediaPicture') => ({
  recordName: 'm1',
  recordType,
  fields: Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, { value, type: 'STRING' }])),
});

describe('media values', () => {
  it('clears a description that was imported under the other field name', () => {
    const record = media({ caption: 'Harbour', userDescription: 'Taken from the pier' });
    expect(mediaValues(record).description).toBe('Taken from the pier');
    const cleared = applyMediaValues(record, { ...mediaValues(record), description: '' });
    expect(mediaValues(cleared).description).toBe('');
  });

  it('writes an edited description back where it was', () => {
    const record = media({ userDescription: 'Old' });
    const next = applyMediaValues(record, { ...mediaValues(record), description: 'New' });
    expect(next.fields.userDescription.value).toBe('New');
    expect(next.fields.description).toBeUndefined();
  });

  it('never empties the address of a web link', () => {
    const record = media({ url: 'https://example.org/a' }, 'MediaURL');
    expect(applyMediaValues(record, { ...mediaValues(record), url: '' }).fields.url.value).toBe('https://example.org/a');
  });
});
