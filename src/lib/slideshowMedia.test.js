import { describe, expect, it } from 'vitest';
import { mediaOfEventType, playOrder } from './slideshowMedia.js';

const ref = (id, type) => ({ value: `${id}---${type}`, type: 'REFERENCE' });
const media = [{ recordName: 'm1', fields: {} }, { recordName: 'm2', fields: {} }];
const events = [
  { recordName: 'e1', recordType: 'PersonEvent', fields: { conclusionType: ref('UniqueID_PersonEvent_Birth', 'ConclusionPersonEventType') } },
  { recordName: 'e2', recordType: 'FamilyEvent', fields: { conclusionType: ref('UniqueID_FamilyEvent_Marriage', 'ConclusionFamilyEventType') } },
];
const relations = [
  { recordName: 'r1', fields: { media: ref('m1', 'MediaPicture'), target: ref('e1', 'PersonEvent') } },
  { recordName: 'r2', fields: { media: ref('m2', 'MediaPicture'), target: ref('p1', 'Person') } },
];

describe('mediaOfEventType', () => {
  it('finds media through the events they are linked to', () => {
    expect(mediaOfEventType(media, relations, events, 'birth').map((record) => record.recordName)).toEqual(['m1']);
    expect(mediaOfEventType(media, relations, events, 'marriage')).toEqual([]);
    expect(mediaOfEventType(media, relations, events, 'all')).toBe(media);
  });
});

describe('playOrder', () => {
  it('shows everything once, shuffled or not', () => {
    expect(playOrder(4)).toEqual([0, 1, 2, 3]);
    expect(playOrder(4, true, () => 0).sort()).toEqual([0, 1, 2, 3]);
  });
});
