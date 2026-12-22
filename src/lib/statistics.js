import { familyLabel } from './familyLabel.js';
import { computeRichStatistics, loadGenealogyMetricRecords, parseMetricYear } from './genealogyMetrics.js';
import { personSummary, placeSummary } from '../models/index.js';
import { readField } from './schema.js';

/** The plain numbers at the top of the Statistics page. The graphs are in lib/graphs. */
export async function computeStatistics(inputRecords = null) {
  const records = inputRecords || await loadGenealogyMetricRecords();
  const rich = computeRichStatistics(records);
  return {
    counts: {
      Person: rich.totals.persons,
      Family: rich.totals.families,
      Place: rich.totals.places,
    },
    persons: rich.totals.persons,
    avgLifespan: rich.lifespan.averageYears == null ? null : Math.round(rich.lifespan.averageYears),
    probablyLiving: rich.totals.probablyLiving,
    // Numerator/denominator for every derived figure. Each entry is a
    // `sampleCoverage` record; see genealogyMetrics.js for why a figure is
    // marked provisional.
    coverage: rich.coverage,
  };
}

/**
 * The records behind a number, as rows of a list.
 *
 * @param {{ kind: 'count', recordType: string } | { kind: 'allPersons'|'probablyLiving' } | { kind: 'ids', ids: string[] }} criterion
 *   `ids` is what a graph counted, whatever kind of record that was
 */
export function statisticsDrilldown(records, criterion) {
  if (!records || !criterion) return [];
  const { persons = [], families = [], places = [] } = records;
  let source = [];
  if (criterion.kind === 'count') source = { Person: persons, Family: families, Place: places }[criterion.recordType] || [];
  else if (criterion.kind === 'allPersons') source = persons;
  else if (criterion.kind === 'probablyLiving') source = persons.filter(isProbablyLiving);
  else if (criterion.kind === 'ids') {
    const ids = new Set(criterion.ids);
    source = [...persons, ...families, ...places].filter((record) => ids.has(record.recordName));
  }
  return source.map((record) => ({
    id: record.recordName,
    recordType: record.recordType,
    label: record.recordType === 'Person'
      ? personSummary(record)?.fullName || record.recordName
      : record.recordType === 'Family'
        ? familyLabel(record, peopleOf(records)) || record.recordName
        : placeSummary(record)?.displayName || placeSummary(record)?.name || record.recordName,
  })).sort((a, b) => a.label.localeCompare(b.label));
}

/** People by id, made once per set of records. */
const peopleByRecords = new WeakMap();
function peopleOf(records) {
  if (!peopleByRecords.has(records)) {
    peopleByRecords.set(records, new Map((records.persons || []).map((person) => [person.recordName, personSummary(person)])));
  }
  return peopleByRecords.get(records);
}

function isProbablyLiving(person) {
  const birthYear = parseMetricYear(readField(person, ['cached_birthDate', 'birthDate']));
  const deathYear = parseMetricYear(readField(person, ['cached_deathDate', 'deathDate']));
  return deathYear == null && birthYear != null && new Date().getFullYear() - birthYear < 110;
}
