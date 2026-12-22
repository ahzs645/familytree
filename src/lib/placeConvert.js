/**
 * Turning a place into a spot (a PlaceDetail) within another one.
 *
 * What happened at the place is pointed at its new parent. What describes the
 * place itself goes with it: the parts of its name, and its position unless
 * the parent has none of its own.
 */
import { refToRecordName, refValue } from './recordRef.js';

function pointsAt(record, placeId) {
  return Object.values(record.fields || {}).some((field) => refToRecordName(field?.value) === placeId);
}

function repoint(record, fromId, toId) {
  return {
    ...record,
    fields: Object.fromEntries(Object.entries(record.fields || {}).map(([name, field]) => (
      refToRecordName(field?.value) === fromId ? [name, { ...field, value: refValue(toId, 'Place') }] : [name, field]
    ))),
  };
}

function hasPosition(records, placeId) {
  const place = records.find((record) => record.recordName === placeId);
  return Boolean(refToRecordName(place?.fields?.coordinate?.value))
    || records.some((record) => record.recordType === 'Coordinate' && pointsAt(record, placeId));
}

/** { move: records that change place, drop: ids that go with the old one } */
export function planPlaceConversion(records, placeId, parentId = '') {
  const parentHasPosition = Boolean(parentId) && hasPosition(records, parentId);
  const move = [];
  const drop = [];
  for (const record of records) {
    if (record.recordName === placeId || !pointsAt(record, placeId)) continue;
    const goesWithPlace = record.recordType === 'PlaceKeyValue' || (record.recordType === 'Coordinate' && parentHasPosition);
    if (goesWithPlace) drop.push(record.recordName);
    else move.push(record);
  }
  return { move, drop };
}

export function placeConversion({ records, placeId, parentId, detailId, detailName }) {
  const { move, drop } = planPlaceConversion(records, placeId, parentId);
  return {
    saveRecords: [
      ...move.map((record) => repoint(record, placeId, parentId)),
      {
        recordName: detailId,
        recordType: 'PlaceDetail',
        fields: {
          place: { value: refValue(parentId, 'Place'), type: 'REFERENCE' },
          name: { value: detailName, type: 'STRING' },
          convertedFromPlace: { value: placeId, type: 'STRING' },
        },
      },
    ],
    deleteRecordNames: [placeId, ...drop],
  };
}
