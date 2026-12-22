import { Gender, personSummary, placeSummary } from '../models/index.js';
import { gregorianDateText } from './genealogyDate.js';
import { formatList } from './i18n.js';
import { refToRecordName } from './recordRef.js';
import { readConclusionType, readField } from './schema.js';
import { MAP_ACCENT } from './visualViewOptions.js';

/** MacFamilyTree-compatible statistic-map data source definitions. */
export const STATISTIC_MAP_SOURCES = Object.freeze([
  source('events-heat', 'eventsHeat', { mode: 'heat' }),
  source('events', 'events'),
  source('birth-heat', 'birthHeat', { mode: 'heat', eventKind: 'birth' }),
  source('birth', 'birth', { eventKind: 'birth' }),
  source('birth-living', 'birthLiving', { eventKind: 'birth', livingOnly: true }),
  source('burial-heat', 'burialHeat', { mode: 'heat', eventKind: 'burial' }),
  source('burial', 'burial', { eventKind: 'burial' }),
  source('death-heat', 'deathHeat', { mode: 'heat', eventKind: 'death' }),
  source('death', 'death', { eventKind: 'death' }),
  source('marriage-heat', 'marriageHeat', { mode: 'heat', eventKind: 'marriage' }),
  source('divorce-heat', 'divorceHeat', { mode: 'heat', eventKind: 'divorce' }),
  source('living-heat', 'livingHeat', { mode: 'heat', livingOnly: true }),
  source('name-distribution', 'nameDistribution', { colorBy: 'name', eventKind: 'birth' }),
  source('gender-distribution', 'genderDistribution', { colorBy: 'gender', eventKind: 'birth' }),
  source('average-age', 'averageAge', { aggregate: 'average-age', unit: 'years' }),
  source('average-age-at-death', 'averageAgeAtDeath', { aggregate: 'average-age-at-death', unit: 'years' }),
  source('father-first-child-age', 'fatherFirstChildAge', { aggregate: 'father-first-child-age', unit: 'years' }),
  source('mother-first-child-age', 'motherFirstChildAge', { aggregate: 'mother-first-child-age', unit: 'years' }),
  source('father-child-count', 'fatherChildCount', { aggregate: 'father-child-count', unit: 'children' }),
  source('mother-child-count', 'motherChildCount', { aggregate: 'mother-child-count', unit: 'children' }),
  source('man-marriage-age', 'manMarriageAge', { aggregate: 'man-marriage-age', unit: 'years' }),
  source('woman-marriage-age', 'womanMarriageAge', { aggregate: 'woman-marriage-age', unit: 'years' }),
]);

function source(id, labelKey, options = {}) {
  return { id, labelKey, ...options };
}

export function statisticEventMatches(event, sourceDefinition) {
  if (!event || !sourceDefinition) return false;
  if (sourceDefinition.livingOnly && Number.isFinite(event.subjectDeathYear)) return false;
  if (!sourceDefinition.eventKind) return true;
  return eventKind(event.conclusionType) === sourceDefinition.eventKind;
}

export function eventKind(value) {
  const text = String(value || '').toLowerCase();
  if (/birth|christen|bapti/.test(text)) return 'birth';
  if (/burial|buri|interment/.test(text)) return 'burial';
  if (/death|decease|crem/.test(text)) return 'death';
  if (/divorc|annul/.test(text)) return 'divorce';
  if (/marriage|married|wedding|matrimony/.test(text)) return 'marriage';
  return 'other';
}

function yearOf(value) {
  const match = gregorianDateText(value).match(/\d{4}/);
  return match ? Number(match[0]) : null;
}

function coordinateOf(value) {
  if (value == null || value === '') return null;
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? number : null;
}

/**
 * Every event whose place has coordinates, oldest first and undated last, with what the maps
 * filter and colour by. A family's event stands for the couple: `subjectId` is
 * the family, `personId` the person whose gender, group and dates count.
 */
export function buildMapEvents({
  personEvents = [], familyEvents = [], places = [], coordinates = [],
  persons = [], families = [], childRelations = [], groupRelations = [],
} = {}) {
  const byId = (records) => new Map(records.map((record) => [record.recordName, record]));
  const ref = (record, field) => refToRecordName(record?.fields?.[field]?.value) || '';
  const personById = byId(persons);
  const familyById = byId(families);
  const placeById = byId(places);
  const coordinateById = byId(coordinates);
  const coordinateByPlace = new Map(coordinates.map((record) => [ref(record, 'place'), record]));

  const nameOf = (personId) => personSummary(personById.get(personId))?.fullName || '';

  const groupByPerson = new Map();
  for (const relation of groupRelations) {
    const personId = ref(relation, 'person');
    if (personId && !groupByPerson.has(personId)) groupByPerson.set(personId, ref(relation, 'personGroup') || null);
  }

  const startFamily = new Set();
  const startPerson = persons.find((person) => person.fields?.isStartPerson?.value);
  if (startPerson) {
    startFamily.add(startPerson.recordName);
    const childrenOf = new Map();
    for (const relation of childRelations) {
      const familyId = ref(relation, 'family');
      if (!childrenOf.has(familyId)) childrenOf.set(familyId, []);
      childrenOf.get(familyId).push(ref(relation, 'child'));
    }
    for (const family of families) {
      const members = [ref(family, 'man'), ref(family, 'woman'), ...(childrenOf.get(family.recordName) || [])].filter(Boolean);
      if (!members.includes(startPerson.recordName)) continue;
      for (const id of [family.recordName, ...members]) startFamily.add(id);
    }
  }

  const events = [];
  for (const event of [...personEvents, ...familyEvents]) {
    const placeId = ref(event, 'place') || ref(event, 'assignedPlace');
    const place = placeById.get(placeId);
    const coordinate = coordinateByPlace.get(placeId) || coordinateById.get(ref(place, 'coordinate'));
    const lat = coordinateOf(readField(coordinate, 'latitude') ?? readField(place, 'latitude'));
    const lng = coordinateOf(readField(coordinate, 'longitude') ?? readField(place, 'longitude'));
    if (!placeId || lat == null || lng == null) continue;
    const family = familyById.get(ref(event, 'family'));
    const personId = ref(event, 'person') || ref(family, 'man') || ref(family, 'woman');
    const person = personById.get(personId);
    const subjectId = ref(event, 'person') || ref(event, 'family');
    const summary = placeSummary(place);
    const date = readField(event, 'date') || '';
    events.push({
      recordName: event.recordName,
      recordType: event.recordType,
      conclusionType: readConclusionType(event) || 'Event',
      date,
      year: yearOf(date),
      description: readField(event, ['description', 'userDescription']) || '',
      placeId,
      placeName: summary?.displayName || summary?.name || '',
      subjectId,
      subjectName: ref(event, 'person') ? nameOf(personId) : formatList([ref(family, 'man'), ref(family, 'woman')].map(nameOf).filter(Boolean)),
      personId,
      subjectGender: personSummary(person)?.gender ?? Gender.UnknownGender,
      subjectBirthYear: yearOf(readField(person, ['birthDate', 'cached_birthDate'])),
      subjectDeathYear: yearOf(readField(person, ['deathDate', 'cached_deathDate'])),
      subjectBookmarked: Boolean(person?.fields?.isBookmarked?.value),
      inStartFamily: startFamily.has(subjectId),
      personGroupId: groupByPerson.get(personId) || null,
      lat,
      lng,
    });
  }
  return events.sort((a, b) => (a.year ?? 1e6) - (b.year ?? 1e6) || a.conclusionType.localeCompare(b.conclusionType));
}

/** Whether the map's own filters keep an event; `range` null means all years. */
export function mapEventMatches(event, options, range) {
  if (options.smartFilterMode === 'with-places' && !event.placeId) return false;
  if (options.smartFilterMode === 'missing-date' && event.year) return false;
  if (options.smartFilterMode === 'living' && event.subjectDeathYear) return false;
  if (options.personGroupMode === 'bookmarked' && !event.subjectBookmarked) return false;
  if (options.personGroupMode === 'start-family' && !event.inStartFamily) return false;
  // Events without a year stay unless years were chosen.
  return !range || (event.year != null && event.year >= range[0] && event.year <= range[1]);
}

/** `[[west, south], [east, north]]` around the points, or null without any. */
export function pointBounds(points) {
  if (!points?.length) return null;
  const lats = points.map((point) => point.lat);
  const lngs = points.map((point) => point.lng);
  return [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]];
}

/** Where most of the points are: the middle one each way, not the midpoint, which can be open sea. */
export function pointCenter(points) {
  if (!points?.length) return [0, 20];
  const middle = (key) => points.map((point) => point[key]).sort((a, b) => a - b)[Math.floor(points.length / 2)];
  return [middle('lng'), middle('lat')];
}

export function yearBoundsOf(events) {
  const years = events.map((event) => event.year).filter(Number.isFinite);
  return years.length ? [Math.min(...years), Math.max(...years)] : null;
}

/**
 * The years a slideshow shows next, from [from, to] within `bounds`; starts
 * again from the first years once it has passed the last. `hasEvents(range)`
 * lets it step over empty years.
 */
export function nextSlideRange([from, to], bounds, { step, expand = false, hasEvents = () => true }) {
  const first = [bounds[0], Math.min(bounds[1], bounds[0] + step)];
  let range = [from, to];
  while (range[1] < bounds[1]) {
    range = [expand ? range[0] : range[0] + step, Math.min(bounds[1], range[1] + step)];
    if (hasEvents(range)) return range;
  }
  return first;
}

/**
 * Convert a place-level Mac statistic into one averaged point per place.
 * Input events are the already-scoped, coordinate-bearing route view models.
 */
export function buildAggregateStatisticPoints(sourceId, {
  events = [],
  families = [],
  childRelations = [],
  nowYear = new Date().getFullYear(),
} = {}) {
  const sourceDefinition = STATISTIC_MAP_SOURCES.find((item) => item.id === sourceId);
  if (!sourceDefinition?.aggregate) return [];

  const familyById = new Map(families.map((family) => [family.recordName, family]));
  const birthByPerson = new Map();
  const deathByPerson = new Map();
  for (const event of events) {
    if (!event.subjectId || event.recordType !== 'PersonEvent') continue;
    const kind = eventKind(event.conclusionType);
    if (kind === 'birth' && !birthByPerson.has(event.subjectId)) birthByPerson.set(event.subjectId, event);
    if (kind === 'death' && !deathByPerson.has(event.subjectId)) deathByPerson.set(event.subjectId, event);
  }

  const childrenByFamily = new Map();
  for (const relation of childRelations) {
    const familyId = refName(relation?.fields?.family?.value);
    const childId = refName(relation?.fields?.child?.value);
    if (!familyId || !childId) continue;
    if (!childrenByFamily.has(familyId)) childrenByFamily.set(familyId, []);
    childrenByFamily.get(familyId).push(childId);
  }

  const measurements = [];
  const add = (placeEvent, value) => {
    if (!placeEvent || !Number.isFinite(value) || value < 0 || value > 130) return;
    measurements.push({ ...placeEvent, value });
  };

  if (sourceDefinition.aggregate === 'average-age') {
    for (const birth of birthByPerson.values()) {
      const death = deathByPerson.get(birth.subjectId);
      const end = finite(death?.year) ?? finite(birth.subjectDeathYear) ?? nowYear;
      const start = finite(birth.year) ?? finite(birth.subjectBirthYear);
      if (start != null) add(birth, end - start);
    }
  } else if (sourceDefinition.aggregate === 'average-age-at-death') {
    for (const death of deathByPerson.values()) {
      const birth = birthByPerson.get(death.subjectId);
      const start = finite(birth?.year) ?? finite(death.subjectBirthYear);
      if (start != null && finite(death.year) != null) add(death, death.year - start);
    }
  } else if (sourceDefinition.aggregate === 'man-marriage-age' || sourceDefinition.aggregate === 'woman-marriage-age') {
    const field = sourceDefinition.aggregate.startsWith('man-') ? 'man' : 'woman';
    for (const event of events) {
      if (eventKind(event.conclusionType) !== 'marriage' || event.recordType !== 'FamilyEvent') continue;
      const family = familyById.get(event.subjectId);
      const personId = refName(family?.fields?.[field]?.value);
      const birth = birthByPerson.get(personId);
      const start = finite(birth?.year);
      if (start != null && finite(event.year) != null) add(event, event.year - start);
    }
  } else {
    const role = sourceDefinition.aggregate.startsWith('father-') ? 'man' : 'woman';
    const isCount = sourceDefinition.aggregate.endsWith('child-count');
    for (const family of families) {
      const parentId = refName(family?.fields?.[role]?.value);
      const parentBirth = birthByPerson.get(parentId);
      const childIds = childrenByFamily.get(family.recordName) || [];
      if (!parentBirth || childIds.length === 0) continue;
      if (isCount) {
        add(parentBirth, childIds.length);
        continue;
      }
      const childYears = childIds.map((id) => finite(birthByPerson.get(id)?.year)).filter((year) => year != null);
      const firstChildYear = childYears.length ? Math.min(...childYears) : null;
      const parentYear = finite(parentBirth.year);
      if (firstChildYear != null && parentYear != null) add(parentBirth, firstChildYear - parentYear);
    }
  }

  return aggregateMeasurements(measurements, sourceDefinition.unit);
}

function aggregateMeasurements(measurements, unit) {
  const byPlace = new Map();
  for (const measurement of measurements) {
    const key = measurement.placeId;
    if (!key) continue;
    if (!byPlace.has(key)) byPlace.set(key, { ...measurement, values: [] });
    byPlace.get(key).values.push(measurement.value);
  }
  const raw = [...byPlace.values()].map((point) => ({
    id: `aggregate:${point.placeId}`,
    recordName: `aggregate:${point.placeId}`,
    recordType: 'PlaceAggregate',
    placeId: point.placeId,
    placeName: point.placeName,
    lat: point.lat,
    lng: point.lng,
    value: point.values.reduce((sum, value) => sum + value, 0) / point.values.length,
    sampleCount: point.values.length,
    unit,
  }));
  const values = raw.map((point) => point.value);
  const min = values.length ? Math.min(...values) : 0;
  const max = values.length ? Math.max(...values) : min;
  return raw.map((point) => {
    const ratio = max === min ? 0.5 : (point.value - min) / (max - min);
    return {
      ...point,
      size: Math.round(18 + ratio * 28),
      color: valueColor(ratio),
    };
  }).sort((a, b) => b.value - a.value || a.placeName.localeCompare(b.placeName));
}

export function aggregateLegend(points) {
  if (!points?.length) return null;
  const values = points.map((point) => point.value);
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    unit: points[0].unit,
  };
}

const NAME_COLORS = Object.freeze(['#3d78c2', MAP_ACCENT, '#c9862b', '#7c5cc4', '#b8486f']);
export const GENDER_COLORS = Object.freeze({ [Gender.Male]: '#4177c5', [Gender.Female]: '#c0547d' });
const NO_COLOR = '#7a8488';

/** The colour a statistic gives an event, or null where the map's own colouring applies. */
export function statisticColor(event, sourceDefinition) {
  if (sourceDefinition?.colorBy === 'gender') return GENDER_COLORS[event.subjectGender] || NO_COLOR;
  if (sourceDefinition?.colorBy === 'name') {
    return NAME_COLORS[(String(event.subjectName || '').trim().codePointAt(0) || 0) % NAME_COLORS.length];
  }
  return null;
}

/** Low to high. The circles also grow with the value. */
export const VALUE_COLORS = Object.freeze(['#7db7a3', '#3f8f76', MAP_ACCENT, '#0e3d30']);

function valueColor(ratio) {
  return VALUE_COLORS[Math.min(VALUE_COLORS.length - 1, Math.floor(ratio * VALUE_COLORS.length))];
}

function finite(value) {
  return Number.isFinite(value) ? value : null;
}

function refName(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value.recordName || value.id || value.identifier || '';
}
