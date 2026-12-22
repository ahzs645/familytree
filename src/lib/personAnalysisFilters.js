/**
 * The queues of the Person analysis page, over the rows of
 * `loadResearchCompleteness`.
 *
 * `attention` is for records that contradict themselves: impossible dates, a
 * link to someone who is not there, a probable duplicate. A missing date or
 * source is work still to do and has its own queue; counting it here flagged
 * every single person in a tree without sources.
 */
export const ANALYSIS_FILTERS = {
  attention: (row) => row.impossibleAgeIssues.length > 0 || row.orphanedRelationships > 0 || row.duplicateRisk === 'High',
  impossible: (row) => row.impossibleAgeIssues.length > 0,
  orphaned: (row) => row.orphanedRelationships > 0,
  duplicates: (row) => row.duplicateRisk !== 'Low',
  'missing-dates': (row) => row.missingDates.length > 0,
  unsourced: (row) => row.sourceState !== 'Supported',
  unplaced: (row) => row.unplacedEvents > 0,
  parents: (row) => row.parentCount === 0,
  all: () => true,
};

export function analysisCounts(rows) {
  return Object.fromEntries(Object.entries(ANALYSIS_FILTERS).map(([id, test]) => [id, rows.filter(test).length]));
}
