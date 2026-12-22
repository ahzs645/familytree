/**
 * The numbers behind every statistics graph, worked out from the records. No
 * text and no colours here: a category is a value ({ type: 'month', value: 3 })
 * that statisticGraphs.js puts into words.
 *
 * Every number keeps the ids of the records it counts, so a graph can list the
 * people behind a bar and the two can never disagree. What could not be used
 * is counted too: `total - used` lacks the dates, `impossible` has dates that
 * cannot be right (death before birth, an age over 120).
 */
import { Gender } from '../../models/index.js';
import { ageInYears, gregorianDateText, parseGenealogyDate } from '../genealogyDate.js';
import { buildGenealogyIndexes, parseMetricYear } from '../genealogyMetrics.js';
import { compareStrings, getCurrentLocalization, normalizeSearchText } from '../i18n.js';
import { placeCountry } from '../placeCountry.js';
import { refToRecordName } from '../recordRef.js';
import { readField } from '../schema.js';

export const MAX_AGE = 120;
const MARRIAGE_AGE = [12, 100];
const TOP = 12;
const SEXES = ['male', 'female', 'intersex', 'unknown'];
const SEX_OF = { [Gender.Male]: 'male', [Gender.Female]: 'female', [Gender.Intersex]: 'intersex' };
/** Steps for a time axis, so that a long tree still fits on a phone. */
const PERIODS = [10, 20, 25, 50, 100];

/** The year and, for a single day or month, the month of a recorded date. */
function readDate(raw) {
  const year = parseMetricYear(raw);
  if (year == null) return null;
  const parsed = parseGenealogyDate(gregorianDateText(raw));
  const single = parsed.precision === 'exact' || parsed.precision === 'about';
  return { raw: gregorianDateText(raw), year, month: (single && parsed.start?.comparable?.month) || null };
}

const readyFacts = new WeakMap();

/** One reading of the records, shared by all statistics. */
function readFacts(records) {
  if (readyFacts.has(records)) return readyFacts.get(records);
  const { childrenByFamily, parentFamiliesByChild } = records.childrenByFamily && records.parentFamiliesByChild ? records : buildGenealogyIndexes(records);
  const latest = new Date().getFullYear() + 1;
  const date = (record, fields) => {
    const read = readDate(readField(record, fields));
    return read && read.year <= latest ? read : null;
  };
  const people = (records.persons || []).map((person) => {
    const birth = date(person, ['cached_birthDate', 'birthDate']);
    const death = date(person, ['cached_deathDate', 'deathDate']);
    // Whole years where both days are known, otherwise the difference in years.
    const age = birth && death ? (death.year < birth.year ? -1 : ageInYears(birth.raw, death.raw) ?? death.year - birth.year) : null;
    return {
      id: person.recordName,
      birth,
      death,
      age: age != null && age >= 0 && age <= MAX_AGE ? age : null,
      impossibleAge: age != null && (age < 0 || age > MAX_AGE),
      sex: SEX_OF[person.fields?.gender?.value] || 'unknown',
      given: tidy(readField(person, ['firstName', 'cached_firstName'])),
      surname: tidy(readField(person, ['lastName', 'surname'])),
      photo: Boolean(person.fields?.thumbnailFileIdentifier?.value),
      parents: Boolean(parentFamiliesByChild.get(person.recordName)?.length),
    };
  });
  const byId = new Map(people.map((person) => [person.id, person]));

  const eventDates = new Map();
  for (const event of records.familyEvents || []) {
    const type = String(readField(event, ['conclusionType', 'eventType', 'type'], '')).toLowerCase();
    const family = refToRecordName(event.fields?.family?.value);
    if (!type.includes('marriage') || !family || eventDates.has(family)) continue;
    const read = date(event, ['date', 'cached_date']);
    if (read) eventDates.set(family, read);
  }
  const families = (records.families || []).map((family) => ({
    id: family.recordName,
    marriage: date(family, ['cached_marriageDate', 'marriageDate']) || eventDates.get(family.recordName) || null,
    spouses: [refToRecordName(family.fields?.man?.value), refToRecordName(family.fields?.woman?.value)].filter(Boolean).map((id) => byId.get(id)).filter(Boolean),
    children: (childrenByFamily.get(family.recordName) || []).length,
  }));
  const facts = { people, families, records };
  readyFacts.set(records, facts);
  return facts;
}

const tidy = (value) => String(value || '').trim().replace(/\s+/g, ' ');

const series = (key, cells, color = key) => ({ key, color, values: cells.map((ids) => ids.length), ids: cells });
const emptyCells = (count) => Array.from({ length: count }, () => []);
const sum = (values) => values.reduce((total, value) => total + value, 0);

/** Put `items` into cells by index; an index outside the cells is ignored. */
function sortInto(count, items, indexOf) {
  const cells = emptyCells(count);
  for (const item of items) cells[indexOf(item)]?.push(item.id);
  return cells;
}

/** Equal periods over the years, at most `limit` of them. */
function periodsOf(years, limit) {
  if (!years.length) return null;
  const low = Math.min(...years);
  const high = Math.max(...years);
  const step = PERIODS.find((size) => Math.floor(high / size) - Math.floor(low / size) < limit) || Math.ceil((high - low + 1) / limit / 100) * 100;
  const from = Math.floor(low / step) * step;
  const count = Math.floor(high / step) - Math.floor(low / step) + 1;
  return {
    step,
    categories: Array.from({ length: count }, (_, index) => ({ type: 'period', from: from + index * step, to: from + (index + 1) * step - 1 })),
    indexOf: (year) => Math.floor((year - from) / step),
  };
}

/** The most frequent names, each under its most common spelling. */
function topNames(people, read, limit = TOP) {
  const groups = new Map();
  for (const person of people) {
    const name = read(person);
    if (!name) continue;
    const key = normalizeSearchText(name, undefined, { stripHonorifics: false }) || name;
    if (!groups.has(key)) groups.set(key, { spellings: new Map(), people: [] });
    const group = groups.get(key);
    group.spellings.set(name, (group.spellings.get(name) || 0) + 1);
    group.people.push(person);
  }
  return [...groups.values()]
    .map((group) => ({ name: [...group.spellings].sort((a, b) => b[1] - a[1] || compareStrings(a[0], b[0]))[0][0], people: group.people }))
    .sort((a, b) => b.people.length - a.people.length || compareStrings(a.name, b.name))
    .slice(0, limit);
}

function bySex(people, count, indexOf) {
  return SEXES
    .map((sex) => series(sex, sortInto(count, people.filter((person) => person.sex === sex), indexOf)))
    .filter((row) => sum(row.values));
}

const months = Array.from({ length: 12 }, (_, index) => ({ type: 'month', value: index + 1 }));

function byCentury(field, key) {
  return ({ people }) => {
    const known = people.filter((person) => person[field]);
    const centuryOf = (person) => Math.floor(person[field].year / 100) + 1;
    const centuries = [...new Set(known.map(centuryOf))].sort((a, b) => a - b);
    return {
      kind: 'bars', horizontal: true, unit: 'people', used: known.length, total: people.length,
      categories: centuries.map((value) => ({ type: 'century', value })),
      series: [series(key, sortInto(centuries.length, known, (person) => centuries.indexOf(centuryOf(person))), 'accent')],
    };
  };
}

/** Lower and upper quarter, middle and extremes of sorted numbers. */
export function fiveNumbers(sorted) {
  const at = (share) => {
    const position = (sorted.length - 1) * share;
    const low = Math.floor(position);
    return sorted[low] + (sorted[Math.ceil(position)] - sorted[low]) * (position - low);
  };
  return { min: sorted[0], q1: at(0.25), median: at(0.5), q3: at(0.75), max: sorted.at(-1), n: sorted.length };
}

function namesByCount(read) {
  return ({ people }) => {
    const named = people.filter(read);
    const top = topNames(named, read);
    return { kind: 'bars', horizontal: true, unit: 'people', used: named.length, total: people.length, top };
  };
}

const BUILDERS = {
  eventsOverTime({ people, families }) {
    const births = people.filter((person) => person.birth);
    const deaths = people.filter((person) => person.death);
    const marriages = families.filter((family) => family.marriage);
    const years = [...births.map((p) => p.birth.year), ...deaths.map((p) => p.death.year), ...marriages.map((f) => f.marriage.year)];
    const periods = periodsOf(years, 40);
    if (!periods) return null;
    const { categories, indexOf } = periods;
    return {
      kind: 'lines', unit: 'events', used: years.length, total: years.length, categories,
      series: [
        series('birth', sortInto(categories.length, births, (p) => indexOf(p.birth.year))),
        series('marriage', sortInto(categories.length, marriages, (f) => indexOf(f.marriage.year))),
        series('death', sortInto(categories.length, deaths, (p) => indexOf(p.death.year))),
      ].filter((row) => sum(row.values)),
    };
  },
  birthsByCentury: byCentury('birth', 'birth'),
  deathsByCentury: byCentury('death', 'death'),
  ageAtDeath({ people }) {
    const known = people.filter((person) => person.age != null);
    const bands = Math.floor(Math.max(0, ...known.map((person) => person.age)) / 10) + 1;
    return {
      kind: 'bars', unit: 'people', used: known.length, total: people.length, impossible: people.filter((person) => person.impossibleAge).length,
      categories: Array.from({ length: bands }, (_, index) => ({ type: 'ages', from: index * 10, to: index * 10 + 9 })),
      series: bySex(known, bands, (person) => Math.floor(person.age / 10)),
    };
  },
  lifespanByCentury({ people }) {
    const known = people.filter((person) => person.age != null);
    const groups = new Map();
    for (const person of known) {
      const century = Math.floor(person.birth.year / 100) + 1;
      if (!groups.has(century)) groups.set(century, []);
      groups.get(century).push(person);
    }
    const centuries = [...groups.keys()].sort((a, b) => a - b);
    return {
      kind: 'box', unit: 'people', used: known.length, total: people.length, impossible: people.filter((person) => person.impossibleAge).length,
      categories: centuries.map((value) => ({ type: 'century', value })),
      boxes: centuries.map((century) => fiveNumbers(groups.get(century).map((person) => person.age).sort((a, b) => a - b))),
      series: [series('lifespan', centuries.map((century) => groups.get(century).map((person) => person.id)), 'accent')],
    };
  },
  ageAtMarriage({ families }) {
    const spouses = families.flatMap((family) => family.spouses.map((person) => ({
      id: person.id,
      age: family.marriage && person.birth ? family.marriage.year - person.birth.year : null,
    })));
    const known = spouses.filter(({ age }) => age != null);
    const possible = known.filter(({ age }) => age >= MARRIAGE_AGE[0] && age <= MARRIAGE_AGE[1]);
    const ages = possible.map(({ age }) => age).sort((a, b) => a - b);
    const from = Math.floor((ages[0] ?? 0) / 5) * 5;
    const count = ages.length ? Math.floor((ages.at(-1) - from) / 5) + 1 : 0;
    return {
      kind: 'histogram', unit: 'spouses', used: possible.length, total: spouses.length, impossible: known.length - possible.length,
      median: ages.length ? fiveNumbers(ages).median : null,
      categories: Array.from({ length: count }, (_, index) => ({ type: 'ages', from: from + index * 5, to: from + index * 5 + 4 })),
      series: [series('people', sortInto(count, possible, ({ age }) => Math.floor((age - from) / 5)), 'accent')],
    };
  },
  childrenPerFamily({ families }) {
    const most = Math.max(0, ...families.map((family) => family.children));
    return {
      kind: 'bars', unit: 'families', used: families.length, total: families.length,
      categories: Array.from({ length: most + 1 }, (_, value) => ({ type: 'children', value })),
      series: [series('families', sortInto(most + 1, families, (family) => family.children), 'accent')],
    };
  },
  birthMonths({ people }) {
    const known = people.filter((person) => person.birth?.month);
    return {
      kind: 'bars', unit: 'people', used: known.length, total: people.length, categories: months,
      series: [series('birth', sortInto(12, known, (person) => person.birth.month - 1), 'accent')],
    };
  },
  marriageMonths({ families }) {
    const known = families.filter((family) => family.marriage?.month);
    return {
      kind: 'bars', unit: 'families', used: known.length, total: families.length, categories: months,
      series: [series('marriage', sortInto(12, known, (family) => family.marriage.month - 1), 'accent')],
    };
  },
  birthMonthsOverTime({ people }) {
    const known = people.filter((person) => person.birth?.month);
    const periods = periodsOf(known.map((person) => person.birth.year), 12);
    if (!periods) return null;
    return {
      kind: 'matrix', unit: 'people', used: known.length, total: people.length, categories: months,
      series: periods.categories.map((row, index) => ({
        ...series(`from${row.from}`, sortInto(12, known.filter((person) => periods.indexOf(person.birth.year) === index), (person) => person.birth.month - 1)),
        label: row,
      })),
    };
  },
  givenNames(facts) {
    const { top, ...model } = namesByCount((person) => person.given)(facts);
    const place = new Map(top.flatMap((group, index) => group.people.map((person) => [person.id, index])));
    return {
      ...model, stacked: true,
      categories: top.map(({ name }) => ({ type: 'name', value: name })),
      series: bySex(top.flatMap((group) => group.people), top.length, (person) => place.get(person.id)),
    };
  },
  surnames(facts) {
    const { top, ...model } = namesByCount((person) => person.surname)(facts);
    return { ...model, categories: top.map(({ name }) => ({ type: 'name', value: name })), series: [series('people', top.map((group) => group.people.map((p) => p.id)), 'accent')] };
  },
  namesOverTime({ people }) {
    const known = people.filter((person) => person.given && person.birth);
    const periods = periodsOf(known.map((person) => person.birth.year), 10);
    if (!periods) return null;
    // A name borne once says nothing about a fashion.
    const top = topNames(known, (person) => person.given, 10).filter((group) => group.people.length > 1);
    return {
      kind: 'matrix', unit: 'people', used: known.length, total: people.length, categories: periods.categories,
      series: top.map((group, index) => ({
        ...series(`name${index}`, sortInto(periods.categories.length, group.people, (person) => periods.indexOf(person.birth.year))),
        label: { type: 'name', value: group.name },
      })),
    };
  },
  gender({ people }) {
    const kinds = SEXES.filter((sex) => people.some((person) => person.sex === sex));
    return {
      kind: 'bars', horizontal: true, unit: 'people', used: people.length, total: people.length,
      categories: kinds.map((value) => ({ type: 'sex', value })),
      series: [{ ...series('people', sortInto(kinds.length, people, (person) => kinds.indexOf(person.sex)), 'accent'), colors: kinds }],
    };
  },
  /** What is filled in. The ids are the people who still lack it. */
  completeness({ people }) {
    const fields = { surname: 'surname', given: 'given', birthDate: 'birth', deathDate: 'death', parents: 'parents', photo: 'photo' };
    const lacking = Object.values(fields).map((field) => people.filter((person) => !person[field]).map((person) => person.id));
    return {
      kind: 'bars', horizontal: true, percent: true, unit: 'people', used: people.length, total: people.length,
      categories: Object.keys(fields).map((value) => ({ type: 'field', value })),
      series: [{ key: 'filled', color: 'accent', values: lacking.map((ids) => (people.length ? (1 - ids.length / people.length) * 100 : 0)), ids: lacking }],
    };
  },
  countries({ records }, localization) {
    const places = (records.places || []).map((place) => ({ id: place.recordName, country: placeCountry(place, localization) }));
    const known = places.filter((place) => place.country);
    const counts = new Map();
    for (const { country } of known) counts.set(country, (counts.get(country) || 0) + 1);
    const top = [...counts].sort((a, b) => b[1] - a[1] || compareStrings(a[0], b[0])).slice(0, TOP).map(([name]) => name);
    return {
      kind: 'bars', horizontal: true, unit: 'places', used: known.length, total: places.length,
      categories: top.map((value) => ({ type: 'name', value })),
      series: [series('places', sortInto(top.length, known, (place) => top.indexOf(place.country)), 'accent')],
    };
  },
  occupations({ people, records }) {
    const known = new Set(people.map((person) => person.id));
    const jobs = new Map();
    for (const record of [...(records.facts || []), ...(records.personEvents || [])]) {
      const type = String(readField(record, ['factType', 'conclusionType', 'eventType', 'type'], '')).toLowerCase();
      const id = refToRecordName(record.fields?.person?.value);
      const name = tidy(readField(record, ['value', 'description', 'title']));
      if (!type.includes('occupation') || !name || !known.has(id)) continue;
      const key = normalizeSearchText(name) || name;
      if (!jobs.has(key)) jobs.set(key, { name, ids: new Set() });
      jobs.get(key).ids.add(id);
    }
    const top = [...jobs.values()].sort((a, b) => b.ids.size - a.ids.size || compareStrings(a.name, b.name)).slice(0, TOP);
    return {
      kind: 'bars', horizontal: true, unit: 'people', used: new Set([...jobs.values()].flatMap((job) => [...job.ids])).size, total: people.length,
      categories: top.map(({ name }) => ({ type: 'name', value: name })),
      series: [series('people', top.map(({ ids }) => [...ids]), 'accent')],
    };
  },
};

/** Every statistic, in the order they are offered. */
export const STATISTICS = Object.keys(BUILDERS);

const ready = new WeakMap();

/**
 * One statistic, or null when the records hold nothing to draw.
 *
 * @param {string} id one of STATISTICS
 * @param {object} records what loadGenealogyMetricRecords() returns
 * @param {object} [localization] for the names of countries
 */
export function familyStatistic(id, records, localization = getCurrentLocalization()) {
  if (!BUILDERS[id]) throw new Error(`Unknown statistic: ${id}`);
  if (!ready.has(records)) ready.set(records, new Map());
  const done = ready.get(records);
  const key = `${id}|${localization.locale}`;
  if (!done.has(key)) {
    const model = BUILDERS[id](readFacts(records), localization);
    const drawn = model && model.categories.length && model.series.length && (model.percent ? model.total : model.series.some((row) => sum(row.values)));
    done.set(key, drawn ? { id, impossible: 0, ...model } : null);
  }
  return done.get(key);
}
