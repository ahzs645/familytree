import { describe, expect, it } from 'vitest';
import {
  buildAggregateStatisticPoints, buildMapEvents, eventKind, GENDER_COLORS, mapEventMatches, nextSlideRange, pointBounds, pointCenter,
  STATISTIC_MAP_SOURCES, statisticColor,
} from './statisticMapData.js';
import { Gender } from '../models/index.js';

const field = (value) => ({ value });
const ref = (recordName) => ({ value: { recordName } });
const birth = (id, personId, year, placeId = 'place-1') => ({
  recordName: id,
  recordType: 'PersonEvent',
  conclusionType: 'Birth',
  subjectId: personId,
  year,
  placeId,
  placeName: placeId,
  lat: placeId === 'place-1' ? 10 : 20,
  lng: placeId === 'place-1' ? 30 : 40,
});

describe('statistic map data', () => {
  it('lists every CoreMapsController statistic source', () => {
    expect(STATISTIC_MAP_SOURCES.map((source) => source.id)).toEqual(expect.arrayContaining([
      'marriage-heat', 'divorce-heat', 'father-first-child-age', 'mother-first-child-age',
      'father-child-count', 'mother-child-count', 'man-marriage-age', 'woman-marriage-age',
    ]));
  });

  it('recognizes localized-style event labels by semantic kind', () => {
    expect(eventKind('Wedding ceremony')).toBe('marriage');
    expect(eventKind('Divorce')).toBe('divorce');
    expect(eventKind('Cremation')).toBe('death');
  });

  it('averages father age at first child at the father birth place', () => {
    const events = [
      birth('dad-birth', 'dad', 1970),
      birth('child-1-birth', 'child-1', 1995, 'place-2'),
      birth('child-2-birth', 'child-2', 2000, 'place-2'),
    ];
    const families = [{ recordName: 'fam', fields: { man: ref('dad') } }];
    const childRelations = [
      { fields: { family: ref('fam'), child: ref('child-1') } },
      { fields: { family: ref('fam'), child: ref('child-2') } },
    ];
    const points = buildAggregateStatisticPoints('father-first-child-age', { events, families, childRelations });
    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({ placeId: 'place-1', value: 25, sampleCount: 1, unit: 'years' });
  });

  it('averages marriage ages per marriage place and scales circles', () => {
    const events = [
      birth('man-a', 'man-a', 1980),
      birth('man-b', 'man-b', 1970),
      { recordName: 'm1', recordType: 'FamilyEvent', conclusionType: 'Marriage', subjectId: 'f1', year: 2010, placeId: 'wedding', placeName: 'Wedding', lat: 1, lng: 2 },
      { recordName: 'm2', recordType: 'FamilyEvent', conclusionType: 'Marriage', subjectId: 'f2', year: 2010, placeId: 'wedding', placeName: 'Wedding', lat: 1, lng: 2 },
    ];
    const families = [
      { recordName: 'f1', fields: { man: ref('man-a') } },
      { recordName: 'f2', fields: { man: ref('man-b') } },
    ];
    const points = buildAggregateStatisticPoints('man-marriage-age', { events, families });
    expect(points[0].value).toBe(35);
    expect(points[0].sampleCount).toBe(2);
    expect(points[0].size).toBeGreaterThanOrEqual(18);
  });
});

describe('events on the maps', () => {
  const person = (recordName, firstName, gender) => ({
    recordName, recordType: 'Person', fields: { firstName: field(firstName), cached_fullName: field(firstName), gender: field(gender) },
  });
  const event = (recordName, fields) => ({ recordName, recordType: fields.family ? 'FamilyEvent' : 'PersonEvent', fields });
  const records = {
    persons: [person('p1', 'Omar', Gender.Male), person('p2', 'Lina', Gender.Female)],
    families: [{ recordName: 'f1', fields: { man: ref('p1'), woman: ref('p2') } }],
    places: [{ recordName: 'here', fields: { coordinate: ref('c1') } }, { recordName: 'nowhere', fields: {} }],
    coordinates: [{ recordName: 'c1', fields: { latitude: field(10), longitude: field(30) } }],
    personEvents: [
      event('undated', { person: ref('p1'), place: ref('here') }),
      event('birth', { person: ref('p2'), place: ref('here'), date: field('1931') }),
      event('unplaced', { person: ref('p2'), place: ref('nowhere') }),
    ],
    familyEvents: [event('wedding', { family: ref('f1'), place: ref('here'), date: field('1950') })],
  };
  const events = buildMapEvents(records);

  it('finds a coordinate the place itself points to, and leaves out places without one', () => {
    expect(events.map((item) => item.recordName)).toEqual(['birth', 'wedding', 'undated']);
    expect(events[0]).toMatchObject({ lat: 10, lng: 30, year: 1931 });
  });

  it('names a family event after the couple', () => {
    const wedding = events.find((item) => item.recordName === 'wedding');
    expect(wedding.subjectName).toMatch(/Omar.*Lina/);
    expect(wedding.subjectName).not.toContain('f1');
  });

  it('colours by the gender that is stored', () => {
    const source = { colorBy: 'gender' };
    expect(statisticColor(events[0], source)).toBe(GENDER_COLORS[Gender.Female]);
    expect(statisticColor(events[1], source)).toBe(GENDER_COLORS[Gender.Male]);
  });

  it('keeps undated events until years are chosen', () => {
    const undated = events[2];
    expect(mapEventMatches(undated, {}, null)).toBe(true);
    expect(mapEventMatches(undated, {}, [1900, 2000])).toBe(false);
    expect(mapEventMatches(events[0], {}, [1931, 1931])).toBe(true);
  });
});

describe('where a map opens', () => {
  it('is around the points, centred where most of them are', () => {
    const points = [{ lat: 33, lng: 44 }, { lat: 34, lng: 45 }, { lat: 50, lng: -120 }];
    expect(pointBounds(points)).toEqual([[-120, 33], [45, 50]]);
    expect(pointCenter(points)).toEqual([44, 34]);
    expect(pointBounds([])).toBeNull();
  });
});

describe('slideshow years', () => {
  const bounds = [1900, 1930];
  it('starts at the first years when everything is shown, moves on, then starts again', () => {
    expect(nextSlideRange(bounds, bounds, { step: 10 })).toEqual([1900, 1910]);
    expect(nextSlideRange([1900, 1910], bounds, { step: 10 })).toEqual([1910, 1920]);
    expect(nextSlideRange([1920, 1930], bounds, { step: 10 })).toEqual([1900, 1910]);
  });
  it('steps over empty years and can keep the earlier ones', () => {
    expect(nextSlideRange([1900, 1910], bounds, { step: 10, hasEvents: ([from]) => from >= 1920 })).toEqual([1920, 1930]);
    expect(nextSlideRange([1900, 1910], bounds, { step: 10, expand: true })).toEqual([1900, 1920]);
  });
});
