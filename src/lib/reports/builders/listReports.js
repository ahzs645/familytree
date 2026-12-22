/**
 * "List" reports — global queries that produce a sortable table of every
 * record of a given kind: persons, places, sources, events, anniversaries,
 * facts, marriages, change-log entries, and the to-do queue.
 */
import { lifePlaceFinder } from '../../lifePlaces.js';
import { compareStrings, formatInteger } from '../../i18n.js';
import { block, emptyReport } from '../ast.js';
import { authorOf, changeKindOf, entityTypeOf, targetIdOf, targetLabelOf, timestampMillis } from '../../changeLogQuery.js';
import { isLiving } from '../../privacy.js';
import {
  addAnniversary,
  compareReportDates,
  eventOwnerLabel,
  genderLabel,
  getAppDataClient,
  isRecordVisibleInReport,
  lifeSpanLabel,
  loadVisiblePersonIds,
  placeLabel,
  placeSummary,
  personSummary,
  readConclusionType,
  readField,
  readRef,
  reportPrivacyPolicy,
  sourceSummary,
  trimText,
  visibleReportRecords,
} from './_helpers.js';
import { gregorianDateText } from '../../genealogyDate.js';

export async function buildPersonsList(options = {}) {
  const db = getAppDataClient().records;
  const { records } = await db.query('Person', { limit: 100000 });
  const policy = await reportPrivacyPolicy();
  const visibleRecords = visibleReportRecords(records, {
    ...policy,
    hideMarkedPrivate: options.includePrivate ? false : policy.hideMarkedPrivate,
  });
  const scopedIds = options.personIds ? new Set(options.personIds) : null;
  const filteredRecords = visibleRecords.filter((record) => {
    if (scopedIds && !scopedIds.has(record.recordName)) return false;
    if (options.personFilter === 'living') return isLiving(record);
    if (options.personFilter === 'deceased') return !isLiving(record);
    return true;
  });
  let people = filteredRecords.map(personSummary).filter(Boolean);

  // Resolve birth/death place display names only when those columns are on,
  // so the common path stays a single Person query (matches descendancy).
  if (options.showBirthPlace || options.showDeathPlace) {
    const [{ records: placeRecords }, { records: events }] = await Promise.all([
      db.query('Place', { limit: 100000 }),
      db.query('PersonEvent', { limit: 100000 }),
    ]);
    const lifePlace = lifePlaceFinder(events);
    const placeName = new Map(placeRecords.map((place) => [place.recordName, placeSummary(place)?.displayName || placeSummary(place)?.name || '']));
    const byId = new Map(filteredRecords.map((record) => [record.recordName, record]));
    for (const person of people) {
      const record = byId.get(person.recordName);
      if (!record) continue;
      if (options.showBirthPlace) person.birthPlace = placeName.get(lifePlace(record, 'birthPlace')) || '';
      if (options.showDeathPlace) person.deathPlace = placeName.get(lifePlace(record, 'deathPlace')) || '';
    }
  }

  if (options.onlyWithDates) people = people.filter((p) => p.birthDate || p.deathDate);
  // Per-list search: free-text narrowing on the person's name (#74).
  const search = (options.search || '').trim().toLowerCase();
  if (search) people = people.filter((p) => `${p.fullName} ${p.lastName || ''}`.toLowerCase().includes(search));
  const sortBy = options.sortBy || 'name';
  people.sort((a, b) => (
    sortBy === 'birth' ? compareStrings(a.birthDate || '', b.birthDate || '') || compareStrings(a.fullName, b.fullName)
      : sortBy === 'death' ? compareStrings(a.deathDate || '', b.deathDate || '') || compareStrings(a.fullName, b.fullName)
        : compareStrings(a.fullName, b.fullName)
  ));
  if (options.sortDescending) people.reverse();
  // Per-column info chooser (mirrors the Lists workbench INFO_COLUMN_DEFS).
  // Name is always present; the rest are toggled. Defaults preserve the prior
  // Gender / Born / Died layout.
  const includeGender = options.includeGender !== false;
  const columnDefs = [
    { key: 'gender', label: 'Gender', enabled: includeGender, value: (p) => genderLabel(p.gender) },
    { key: 'birth', label: 'Born', enabled: options.showBirthDate !== false, value: (p) => p.birthDate || '' },
    { key: 'birthPlace', label: 'Birth Place', enabled: !!options.showBirthPlace, value: (p) => p.birthPlace || '' },
    { key: 'death', label: 'Died', enabled: options.showDeathDate !== false, value: (p) => p.deathDate || '' },
    { key: 'deathPlace', label: 'Death Place', enabled: !!options.showDeathPlace, value: (p) => p.deathPlace || '' },
    { key: 'lifespan', label: 'Life Span', enabled: !!options.showLifespan, value: (p) => lifeSpanLabel(p) || '' },
    { key: 'id', label: 'Record ID', enabled: !!options.showRecordId, value: (p) => p.recordName || '' },
  ].filter((column) => column.enabled);
  const columns = ['Name', ...columnDefs.map((column) => column.label)];
  const toRow = (p) => [p.fullName, ...columnDefs.map((column) => column.value(p))];
  const report = emptyReport('Persons List');
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.paragraph(`${formatInteger(people.length)} persons`));

  // Sectioned output: split into titled groups by surname initial, birth decade,
  // or gender (#37). 'none' keeps the original single-table layout.
  const groupBy = options.groupBy || 'none';
  if (groupBy === 'none') {
    report.blocks.push(block.table(columns, people.map(toRow)));
    return report;
  }
  const groups = new Map();
  for (const person of people) {
    const key = personGroupLabel(person, groupBy);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(person);
  }
  const sortedKeys = [...groups.keys()].sort(compareStrings);
  for (const key of sortedKeys) {
    const groupPeople = groups.get(key);
    report.blocks.push(block.title(`${key} (${formatInteger(groupPeople.length)})`, 2));
    report.blocks.push(block.table(columns, groupPeople.map(toRow)));
  }
  return report;
}

function personGroupLabel(person, groupBy) {
  if (groupBy === 'gender') return genderLabel(person.gender) || 'Unknown';
  if (groupBy === 'birthDecade') {
    const year = parseInt(gregorianDateText(person.birthDate).match(/(\d{4})/)?.[1] || '', 10);
    return Number.isFinite(year) ? `${Math.floor(year / 10) * 10}s` : 'No birth date';
  }
  // surname initial
  const initial = (person.lastName || '').trim().charAt(0).toUpperCase();
  return initial || '—';
}

export async function buildPlacesList(options = {}) {
  const db = getAppDataClient().records;
  const { records } = await db.query('Place', { limit: 100000 });
  let places = visibleReportRecords(records, await reportPrivacyPolicy()).map(placeSummary).filter(Boolean);
  if (options.onlyMissingGeoname) places = places.filter((p) => !p.geonameID);
  const sortBy = options.sortBy || 'name';
  places.sort((a, b) => (sortBy === 'geoname'
    ? compareStrings(a.geonameID || '', b.geonameID || '') || compareStrings(a.displayName || a.name || '', b.displayName || b.name || '')
    : compareStrings(a.displayName || a.name || '', b.displayName || b.name || '')));
  const rows = places.map((p) => [p.displayName || p.name || '', p.shortName || '', p.geonameID || '']);
  const report = emptyReport('Places List');
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.paragraph(`${formatInteger(rows.length)} places`));
  report.blocks.push(block.table(['Place', 'Short Name', 'GeoName ID'], rows));
  return report;
}

export async function buildSourcesList(options = {}) {
  const db = getAppDataClient().records;
  const { records } = await db.query('Source', { limit: 100000 });
  const sources = visibleReportRecords(records, await reportPrivacyPolicy()).map(sourceSummary).filter(Boolean);
  const sortBy = options.sortBy || 'title';
  sources.sort((a, b) => (sortBy === 'date'
    ? compareStrings(a.date || '', b.date || '') || compareStrings(a.title || '', b.title || '')
    : compareStrings(a.title || '', b.title || '')));
  const includeText = options.includeText !== false;
  const columns = includeText ? ['Title', 'Date', 'Text'] : ['Title', 'Date'];
  const rows = sources.map((s) => (includeText
    ? [s.title || '', s.date || '', trimText(s.text || '', 90)]
    : [s.title || '', s.date || '']));
  const report = emptyReport('Sources List');
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.paragraph(`${formatInteger(rows.length)} sources`));
  report.blocks.push(block.table(columns, rows));
  return report;
}

export async function buildSourceCitationAuditReport() {
  const db = getAppDataClient().records;
  const { records } = await db.query('SourceRelation', { limit: 100000 });
  const rows = [];
  for (const rel of records) {
    const sourceId = readRef(rel.fields?.source);
    const targetId = readRef(rel.fields?.target);
    const [source, target] = await Promise.all([
      sourceId ? db.get(sourceId) : null,
      targetId ? db.get(targetId) : null,
    ]);
    rows.push([
      sourceSummary(source)?.title || sourceId || '',
      target?.fields?.cached_fullName?.value || target?.fields?.cached_familyName?.value || readField(target, ['title', 'name', 'description']) || targetId || '',
      rel.fields?.targetType?.value || target?.recordType || '',
      readField(rel, ['page'], ''),
      readField(rel, ['citation', 'text'], ''),
      readField(rel, ['lineageOperation'], 'Legacy / unknown origin'),
      readRef(rel.fields?.lineageBatch) || '',
    ]);
  }
  rows.sort((a, b) => compareStrings(a[0], b[0]) || compareStrings(a[1], b[1]));
  const report = emptyReport('Source Citation Audit');
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.paragraph(`${formatInteger(rows.length)} source citations`));
  report.blocks.push(block.table(['Source', 'Referenced Entry', 'Type', 'Page', 'Citation', 'Lineage', 'Batch'], rows));
  return report;
}

function hasFullDate(value) {
  return /\d{3,4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[-./]\d{1,2}[-./]\d{3,4}/.test(gregorianDateText(value));
}

function yearOfDate(value) {
  const match = gregorianDateText(value).match(/\b(\d{3,4})\b/);
  return match ? parseInt(match[1], 10) : null;
}

function timeOfDate(value) {
  const match = String(value || '').match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
  return match ? match[1] : '';
}

export async function buildEventsList(options = {}) {
  const db = getAppDataClient().records;
  const policy = await reportPrivacyPolicy();
  // Per-column info chooser for the Events list. The Age column needs the
  // subject's birth date, so only load the Person index when it is requested.
  const showAge = !!options.showAge;
  const [personEvents, familyEvents, families, visiblePersonIds, personIndex] = await Promise.all([
    db.query('PersonEvent', { limit: 100000 }),
    db.query('FamilyEvent', { limit: 100000 }),
    db.query('Family', { limit: 100000 }),
    loadVisiblePersonIds(db, policy),
    showAge ? db.query('Person', { limit: 100000 }) : Promise.resolve({ records: [] }),
  ]);
  const familyById = new Map(families.records.map((f) => [f.recordName, f]));
  const personBirthYear = new Map();
  if (showAge) {
    for (const person of personIndex.records) {
      personBirthYear.set(person.recordName, yearOfDate(personSummary(person)?.birthDate));
    }
  }
  const eventOwnerVisible = (ev) => {
    const personId = readRef(ev.fields?.person);
    if (personId) return visiblePersonIds.has(personId);
    const familyId = readRef(ev.fields?.family);
    if (familyId) {
      const fam = familyById.get(familyId);
      if (fam && !isRecordVisibleInReport(fam, policy)) return false;
      const man = readRef(fam?.fields?.man);
      const woman = readRef(fam?.fields?.woman);
      if (man && !visiblePersonIds.has(man)) return false;
      if (woman && !visiblePersonIds.has(woman)) return false;
    }
    return true;
  };
  // Fixed leading columns (used for sorting), then optional info columns. The
  // optional set surfaces the Age / Time / Place detail / Authority / Cause /
  // Notes data that the builder previously dropped.
  const optionalColumns = [
    { key: 'age', label: 'Age', enabled: showAge, value: (ev) => {
      const personId = readRef(ev.fields?.person);
      const birthYear = personId ? personBirthYear.get(personId) : null;
      const eventYear = yearOfDate(readField(ev, ['date']));
      return birthYear != null && eventYear != null ? String(Math.max(0, eventYear - birthYear)) : '';
    } },
    { key: 'time', label: 'Time', enabled: !!options.showTime, value: (ev) => readField(ev, ['time']) || timeOfDate(readField(ev, ['date'])) },
    { key: 'address', label: 'Address', enabled: !!options.showAddress, value: (ev) => readField(ev, ['address']) || '' },
    { key: 'placeDetail', label: 'Place Detail', enabled: !!options.showPlaceDetail, async: true, value: async (ev) => placeLabel(db, readRef(ev.fields?.placeDetail)) },
    { key: 'authority', label: 'Authority', enabled: !!options.showAuthority, value: (ev) => readField(ev, ['authority', 'agency', 'value']) || '' },
    { key: 'cause', label: 'Cause', enabled: !!options.showCause, value: (ev) => readField(ev, ['cause', 'causeOfDeath']) || '' },
    { key: 'notes', label: 'Notes', enabled: !!options.showNotes, value: (ev) => readField(ev, ['note', 'notes', 'userDescription', 'comment']) || '' },
  ].filter((column) => column.enabled);

  const showDescription = options.showDescription !== false;
  const rows = [];
  for (const ev of [...personEvents.records, ...familyEvents.records]) {
    if (!eventOwnerVisible(ev)) continue;
    const date = readField(ev, ['date']) || '';
    if (options.onlyFullDate && !hasFullDate(date)) continue;
    const owner = await eventOwnerLabel(db, ev);
    const place = await placeLabel(db, readRef(ev.fields?.place) || readRef(ev.fields?.assignedPlace));
    const row = [
      readConclusionType(ev) || readField(ev, ['eventType', 'type']) || 'Event',
      date,
      owner,
      place,
    ];
    if (showDescription) row.push(readField(ev, ['description', 'userDescription', 'text']) || '');
    for (const column of optionalColumns) {
      row.push(column.async ? await column.value(ev) : column.value(ev));
    }
    rows.push(row);
  }
  const sortBy = options.sortBy || 'date';
  const sortIndex = sortBy === 'type' ? 0 : sortBy === 'owner' ? 2 : 1;
  rows.sort((a, b) => (sortIndex === 1 ? 0 : compareStrings(a[sortIndex], b[sortIndex])) || compareReportDates(a[1], b[1]));
  const columns = ['Type', 'Date', 'Owner', 'Place'];
  if (showDescription) columns.push('Description');
  for (const column of optionalColumns) columns.push(column.label);
  const report = emptyReport('Events List');
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.paragraph(`${formatInteger(rows.length)} events`));
  report.blocks.push(block.table(columns, rows));
  return report;
}

export async function buildAnniversaryList(options = {}) {
  const db = getAppDataClient().records;
  const { records } = await db.query('Person', { limit: 100000 });
  const typeFilter = options.type && options.type !== 'all' ? options.type : null;
  const rows = [];
  for (const record of visibleReportRecords(records, await reportPrivacyPolicy())) {
    const p = personSummary(record);
    if (!typeFilter || typeFilter === 'Birth') addAnniversary(rows, p, 'Birth', p?.birthDate);
    if (!typeFilter || typeFilter === 'Death') addAnniversary(rows, p, 'Death', p?.deathDate);
  }
  const sortBy = options.sortBy || 'monthDay';
  const idx = sortBy === 'person' ? 2 : sortBy === 'year' ? 3 : 0;
  rows.sort((a, b) => compareStrings(a[idx], b[idx]) || compareStrings(a[0], b[0]) || compareStrings(a[2], b[2]));
  const report = emptyReport('Anniversary List');
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.table(['Month/Day', 'Type', 'Person', 'Year'], rows));
  return report;
}

export async function buildToDoListReport(options = {}) {
  const db = getAppDataClient().records;
  const { records } = await db.query('ToDo', { limit: 100000 });
  const includeCompleted = options.includeCompleted !== false;
  const showText = options.showText !== false;
  const items = includeCompleted
    ? records
    : records.filter((todo) => !/done|complete|closed/i.test(readField(todo, ['status'], '')));
  const rows = items.map((todo) => {
    const base = [
      readField(todo, ['title', 'name']) || todo.recordName,
      readField(todo, ['status']) || '',
      readField(todo, ['priority']) || '',
      readField(todo, ['dueDate', 'cached_dueDateAsDate']) || '',
    ];
    if (showText) base.push(trimText(readField(todo, ['description', 'text'], ''), 120));
    return base;
  });
  const sortBy = options.sortBy || 'due';
  const idx = sortBy === 'priority' ? 2 : sortBy === 'status' ? 1 : sortBy === 'title' ? 0 : 3;
  rows.sort((a, b) => compareStrings(a[idx], b[idx]) || compareStrings(a[0], b[0]));
  const columns = showText ? ['Title', 'Status', 'Priority', 'Due', 'Description'] : ['Title', 'Status', 'Priority', 'Due'];
  const report = emptyReport('ToDo List');
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.table(columns, rows));
  return report;
}

export async function buildChangesListReport(options = {}) {
  const db = getAppDataClient().records;
  const { records } = await db.query('ChangeLogEntry', { limit: 100000 });
  const entries = records.filter((entry) => includeChangeObjectType(entityTypeOf(entry), options));
  const rows = await Promise.all(entries.map(async (entry) => {
    const targetId = targetIdOf(entry);
    const target = targetId ? await db.get(targetId) : null;
    const timestamp = changeTimestamp(entry, options.sortOrder === 'earliest' ? 'earliest' : 'latest');
    return {
      timestamp,
      timestampMillis: Number.isFinite(Date.parse(timestamp)) ? Date.parse(timestamp) : timestampMillis(entry),
      kind: changeKindOf(entry),
      objectType: entityTypeOf(entry) || 'Record',
      target: targetLabelOf(entry) || targetId,
      summary: readField(entry, ['summary'], ''),
      author: authorOf(entry),
      stillExists: !!target,
    };
  }));
  const ascending = options.sortOrder === 'earliest';
  rows.sort((a, b) => (ascending ? 1 : -1) * (a.timestampMillis - b.timestampMillis) || compareStrings(a.target, b.target));
  const report = emptyReport('Changes List');
  report.blocks.push(block.title(report.title, 1));
  const columns = ['Date', 'Changes', 'Object Type', 'Changed Entry', 'Summary'];
  if (options.showAuthor !== false) columns.push('Author');
  if (options.showStillExists !== false) columns.push('Still in Database');
  const toTableRows = (items) => items.map((row) => {
    const values = [row.timestamp, row.kind, row.objectType, row.target, row.summary];
    if (options.showAuthor !== false) values.push(row.author);
    if (options.showStillExists !== false) values.push(row.stillExists ? 'Yes' : 'No');
    return values;
  });
  if (options.groupBy === 'objectType' || options.groupBy === 'author') {
    const key = options.groupBy === 'author' ? 'author' : 'objectType';
    for (const group of [...new Set(rows.map((row) => row[key] || 'Unknown'))].sort((a, b) => compareStrings(a, b))) {
      report.blocks.push(block.title(group, 2));
      report.blocks.push(block.table(columns, toTableRows(rows.filter((row) => (row[key] || 'Unknown') === group))));
    }
  } else {
    report.blocks.push(block.table(columns, toTableRows(rows)));
  }
  return report;
}

function includeChangeObjectType(type, options) {
  if (type === 'Person') return options.includePersons !== false;
  if (type === 'Family') return options.includeFamilies !== false;
  if (type === 'Source') return options.includeSources !== false;
  if (type === 'Place') return options.includePlaces !== false;
  if (String(type || '').startsWith('Media')) return options.includeMedia !== false;
  return options.includeOtherObjects !== false;
}

function changeTimestamp(entry, mode) {
  const fields = entry.fields || {};
  if (mode === 'earliest') return fields.earliestChangeDate?.value || fields.timestamp?.value || fields.changeDate?.value || '';
  return fields.latestChangeDate?.value || fields.timestamp?.value || fields.changeDate?.value || '';
}

export async function buildFactsListReport() {
  const db = getAppDataClient().records;
  const policy = await reportPrivacyPolicy();
  const [{ records }, visiblePersonIds] = await Promise.all([
    db.query('PersonFact', { limit: 100000 }),
    loadVisiblePersonIds(db, policy),
  ]);
  const rows = [];
  for (const fact of records) {
    const personId = readRef(fact.fields?.person);
    if (personId && !visiblePersonIds.has(personId)) continue;
    const person = personId ? await db.get(personId) : null;
    rows.push([
      personSummary(person)?.fullName || personId || '',
      readConclusionType(fact) || readField(fact, ['factType', 'type'], 'Fact'),
      readField(fact, ['value', 'description', 'text'], ''),
      readField(fact, ['date'], ''),
    ]);
  }
  const report = emptyReport('Facts List');
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.table(['Person', 'Fact', 'Value', 'Date'], rows.sort((a, b) => compareStrings(a[0], b[0]))));
  return report;
}

export async function buildMarriageListReport(options = {}) {
  const db = getAppDataClient().records;
  const policy = await reportPrivacyPolicy();
  const [{ records: families }, visiblePersonIds] = await Promise.all([
    db.query('Family', { limit: 100000 }),
    loadVisiblePersonIds(db, policy),
  ]);
  const rows = [];
  for (const family of families) {
    if (!isRecordVisibleInReport(family, policy)) continue;
    const manId = readRef(family.fields?.man);
    const womanId = readRef(family.fields?.woman);
    if (manId && !visiblePersonIds.has(manId)) continue;
    if (womanId && !visiblePersonIds.has(womanId)) continue;
    // A family can have one partner on record; get('') throws.
    const man = manId ? await db.get(manId) : null;
    const woman = womanId ? await db.get(womanId) : null;
    rows.push([
      personSummary(man)?.fullName || '',
      personSummary(woman)?.fullName || '',
      readField(family, ['cached_marriageDate', 'marriageDate'], ''),
    ]);
  }
  const sortBy = options.sortBy || 'date';
  const idx = sortBy === 'partner1' ? 0 : sortBy === 'partner2' ? 1 : 2;
  rows.sort((a, b) => (idx === 2 ? compareReportDates(a[2], b[2]) : compareStrings(a[idx], b[idx])) || compareStrings(a[0], b[0]));
  const report = emptyReport('Marriage List');
  report.blocks.push(block.title(report.title, 1));
  report.blocks.push(block.table(['Partner 1', 'Partner 2', 'Marriage Date'], rows));
  return report;
}
