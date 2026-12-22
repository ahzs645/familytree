import { describe, expect, it } from 'vitest';
import { placeConversion, planPlaceConversion } from './placeConvert.js';
import { refToRecordName, refValue } from './recordRef.js';

const at = (recordName, recordType, field, placeId) => ({ recordName, recordType, fields: { [field]: { value: refValue(placeId, 'Place'), type: 'REFERENCE' } } });
const records = [
  { recordName: 'chapel', recordType: 'Place', fields: {} },
  { recordName: 'town', recordType: 'Place', fields: {} },
  at('wedding', 'FamilyEvent', 'assignedPlace', 'chapel'),
  at('birth', 'PersonEvent', 'assignedPlace', 'town'),
  at('chapel-part', 'PlaceKeyValue', 'place', 'chapel'),
  at('chapel-position', 'Coordinate', 'place', 'chapel'),
];
const convert = (all) => placeConversion({ records: all, placeId: 'chapel', parentId: 'town', detailId: 'spot', detailName: 'Chapel' });

describe('moving a place inside another', () => {
  it('points what happened there at the new parent and keeps the name as a spot', () => {
    const { saveRecords, deleteRecordNames } = convert(records);
    const saved = new Map(saveRecords.map((record) => [record.recordName, record]));
    expect(refToRecordName(saved.get('wedding').fields.assignedPlace.value)).toBe('town');
    expect(saved.has('birth')).toBe(false);
    expect(saved.get('spot').fields.name.value).toBe('Chapel');
    expect(deleteRecordNames).toContain('chapel');
  });

  it('does not give the parent the name parts of the old place', () => {
    const { saveRecords, deleteRecordNames } = convert(records);
    expect(saveRecords.map((record) => record.recordName)).not.toContain('chapel-part');
    expect(deleteRecordNames).toContain('chapel-part');
  });

  it('hands over the position only when the parent has none', () => {
    expect(planPlaceConversion(records, 'chapel', 'town').move.map((record) => record.recordName)).toContain('chapel-position');
    const positioned = [...records, at('town-position', 'Coordinate', 'place', 'town')];
    expect(planPlaceConversion(positioned, 'chapel', 'town').drop).toContain('chapel-position');
  });
});
