/** The reports, grouped by what somebody wants to find out. */
import { REPORT_BUILDERS } from '../../lib/reports/config.js';

export const REPORT_GROUPS = [
  { id: 'person', reports: ['person-summary', 'narrative', 'person-events', 'family-group-sheet'] },
  { id: 'line', reports: ['ancestor-narrative', 'ahnentafel', 'descendant-narrative', 'descendancy', 'register', 'gia-pha-lineage'] },
  { id: 'related', reports: ['kinship-report', 'kinship-roster', 'related-couples'] },
  { id: 'dates', reports: ['timeline-report', 'anniversary-list', 'today-report'] },
  { id: 'lists', reports: ['persons-list', 'marriage-list', 'events-list', 'facts-list', 'places-list', 'map-report', 'sources-list'] },
  { id: 'stories', reports: ['story-report', 'media-gallery-report', 'dna-report'] },
  { id: 'check', reports: ['statistics-report', 'status-report', 'person-analysis', 'plausibility-list', 'source-citation-audit', 'changes-list', 'todo-list'] },
];

/** Groups with their builders; one that is in no group yet is still offered, under "other". */
export function reportCatalogue(builders = REPORT_BUILDERS) {
  const byId = new Map(builders.map((builder) => [builder.id, builder]));
  const groups = REPORT_GROUPS.map((group) => ({ id: group.id, builders: group.reports.map((id) => byId.get(id)).filter(Boolean) }));
  const grouped = new Set(REPORT_GROUPS.flatMap((group) => group.reports));
  groups.push({ id: 'other', builders: builders.filter((builder) => !grouped.has(builder.id)) });
  return groups.filter((group) => group.builders.length);
}
